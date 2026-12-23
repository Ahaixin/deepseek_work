"""SSE 流式对话端点：登录用户按会话重建历史、边流边写；访客无状态代理。

- POST /api/chat/completions — 流式对话（SSE）
- POST /api/conversations/{cid}/stop — 停止生成（标记 interrupted）
"""

import asyncio
import json
import threading

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session

from .. import search
from ..config import get_settings
from ..database import get_db
from ..deps import get_current_user, get_optional_user
from ..models import APIKey, Conversation, Message, User
from ..schemas import ChatCompletionsRequest
from ..security import decrypt_key
from ..service import chat_service
from ..service import llm_client

router = APIRouter(prefix="/api/chat", tags=["chat"])
stop_router = APIRouter(prefix="/api/conversations", tags=["chat"])

# 对话窗口字符上限（超长历史截断，builder 决策：给上游留余量）
MAX_CONTEXT_CHARS = 64000

# 进行中流的状态登记：conversation_id -> _ActiveStream（供 /stop 中断）
_ACTIVE_STREAMS: dict[int, "_ActiveStream"] = {}
_ACTIVE_STREAMS_LOCK = threading.Lock()


class _ActiveStream:
    """记录一个进行中的流：命中/停止事件与已生成的部分内容。"""

    def __init__(self, conversation_id: int, message_id: int):
        self.conversation_id = conversation_id
        self.message_id = message_id
        self.stop_event = threading.Event()
        self.partial_content = ""
        self.partial_reasoning = ""


def _sse_event(event: str, data) -> str:
    return f"event: {event}\ndata: {json.dumps(data, ensure_ascii=False)}\n\n"


def _safe_commit(db: Session) -> None:
    """尽力提交（边流边写）；失败回滚但不中断流。"""
    try:
        db.commit()
    except Exception:
        db.rollback()


async def _stoppable_iter(stream, stop_event: threading.Event):
    """迭代上游流，同时在等待下一片期间监听停止信号。

    停止信号一旦触发，就取消正在等待的下一片并结束迭代，
    使流式生成能够在「停止生成」/客户端断开时及时收尾。
    """
    iterator = stream.__aiter__()
    while True:
        next_task = asyncio.create_task(iterator.__anext__())
        stop_wait = asyncio.create_task(asyncio.to_thread(stop_event.wait))
        try:
            done, pending = await asyncio.wait(
                {next_task, stop_wait}, return_when=asyncio.FIRST_COMPLETED
            )
        except asyncio.CancelledError:
            next_task.cancel()
            stop_wait.cancel()
            raise
        if stop_wait in done:
            stopped = False
            try:
                stopped = stop_wait.result()
            except Exception:
                stopped = False
            if stopped:
                next_task.cancel()
                return
        if next_task in done:
            try:
                chunk = next_task.result()
            except StopAsyncIteration:
                return
            except Exception:
                for t in (next_task, stop_wait):
                    t.cancel()
                raise
            for t in pending:
                t.cancel()
            yield chunk


async def _stream_response(
    body: ChatCompletionsRequest,
    user: User | None,
    db: Session,
    conversation: Conversation | None,
    history,
    api_key: str,
    model: str,
    thinking: bool,
    search_text: str,
):
    """流式代理主生成器：组装请求上下文，逐片转发 SSE，边流边写 assistant 消息。"""
    assistant_msg = None
    active = None
    content = ""
    reasoning = ""
    interrupted = False

    if conversation is not None:
        assistant_msg = Message(
            conversation_id=conversation.id,
            role="assistant",
            content="",
            reasoning_content="",
            interrupted=False,
        )
        db.add(assistant_msg)
        db.commit()
        db.refresh(assistant_msg)
        active = _ActiveStream(conversation.id, assistant_msg.id)
        with _ACTIVE_STREAMS_LOCK:
            _ACTIVE_STREAMS[conversation.id] = active

    try:
        messages = chat_service.build_messages(history, search_text)
        messages = chat_service.truncate_context(messages, MAX_CONTEXT_CHARS)

        stream = llm_client.stream_chat(messages, model, api_key, thinking)
        source = (
            _stoppable_iter(stream, active.stop_event) if active is not None else stream
        )
        async for chunk in source:
            if chunk.reasoning_content:
                reasoning += chunk.reasoning_content
                if active is not None:
                    active.partial_reasoning = reasoning
                if assistant_msg is not None:
                    assistant_msg.content = content
                    assistant_msg.reasoning_content = reasoning
                    assistant_msg.interrupted = False
                    _safe_commit(db)
                yield _sse_event(
                    "message", {"reasoning_content": chunk.reasoning_content}
                )
            if chunk.content:
                content += chunk.content
                if active is not None:
                    active.partial_content = content
                if assistant_msg is not None:
                    assistant_msg.content = content
                    assistant_msg.reasoning_content = reasoning
                    assistant_msg.interrupted = False
                    _safe_commit(db)
                yield _sse_event("message", {"content": chunk.content})
        # 正常遍历完循环后：若停止信号被触发（stop 或断开），标记中断
        if active is not None and active.stop_event.is_set():
            interrupted = True
    except Exception as exc:
        # 上游 429/5xx 等错误原样透传（不静默、不自动切 key）
        status_code = getattr(exc, "status_code", None) or status.HTTP_500_INTERNAL_SERVER_ERROR
        yield _sse_event("error", {"error": str(exc) or "上游错误", "status": status_code})
    finally:
        if assistant_msg is not None:
            assistant_msg.content = content
            assistant_msg.reasoning_content = reasoning
            assistant_msg.interrupted = interrupted
            try:
                db.commit()
            except Exception:
                db.rollback()
        if active is not None:
            active.stop_event.set()  # 解除 _stoppable_iter 后台等待线程
            with _ACTIVE_STREAMS_LOCK:
                _ACTIVE_STREAMS.pop(conversation.id, None)
    yield "data: [DONE]\n\n"


@router.post("/completions")
async def chat_completions(
    body: ChatCompletionsRequest,
    user: User | None = Depends(get_optional_user),
    db: Session = Depends(get_db),
):
    """流式对话：登录用户指定会话时后端重建历史；否则按请求体 messages 代理。"""
    settings = get_settings()

    conversation = None
    history = None
    if user is not None and body.conversation_id is not None:
        conversation = db.get(Conversation, body.conversation_id)
        if conversation is None or conversation.user_id != user.id:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND, detail="会话不存在"
            )

        # 先落库用户最新一问，再重建历史（边流边写的前提）
        user_content = ""
        for m in body.messages:
            if m.role == "user":
                user_content = m.content
        db.add(
            Message(
                conversation_id=conversation.id,
                role="user",
                content=user_content,
            )
        )
        db.commit()
        history = (
            db.query(Message)
            .filter(Message.conversation_id == conversation.id)
            .order_by(Message.id.asc())
            .all()
        )
    else:
        history = [{"role": m.role, "content": m.content} for m in body.messages]

    model = body.model
    thinking = body.thinking
    search_on = body.search

    # 解析上游 key：登录用户用默认绑定 key（解密）；访客用请求体里的 key
    if user is not None:
        default_key = (
            db.query(APIKey)
            .filter(APIKey.user_id == user.id, APIKey.is_default.is_(True))
            .first()
        )
        if default_key is None:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="请先绑定默认 API key",
            )
        api_key = decrypt_key(default_key.key_encrypted, settings.secret_key)
    else:
        if not body.api_key:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="访客模式必须提供 api_key",
            )
        api_key = body.api_key

    # 联网搜索：先注入把结果组装进上下文，再进入流式
    search_text = ""
    if search_on:
        question = ""
        for m in reversed(history):
            role = m if isinstance(m, str) else (m.get("role") if isinstance(m, dict) else m.role)
            if role == "user":
                question = m if isinstance(m, str) else (m.get("content") if isinstance(m, dict) else m.content)
                break
        if not question and body.messages:
            question = body.messages[-1].content
        search_text = await search.search_web(question)

    return StreamingResponse(
        _stream_response(
            body,
            user,
            db,
            conversation,
            history,
            api_key,
            model,
            thinking,
            search_text,
        ),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
            "Connection": "keep-alive",
        },
    )


@stop_router.post("/{cid}/stop")
def stop_generation(
    cid: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """停止生成：把进行中的 assistant 消息以当前已生成内容结束并标 interrupted=true。"""
    conversation = db.get(Conversation, cid)
    if conversation is None or conversation.user_id != user.id:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="会话不存在"
        )

    with _ACTIVE_STREAMS_LOCK:
        active = _ACTIVE_STREAMS.get(cid)

    if active is None:
        # 无进行中的流：把会话最新一条 assistant 消息兜底标记为 interrupted
        latest = (
            db.query(Message)
            .filter(Message.conversation_id == cid, Message.role == "assistant")
            .order_by(Message.id.desc())
            .first()
        )
        if latest is not None:
            latest.interrupted = True
            db.commit()
            return {"stopped": False, "interrupted": True}
        return {"stopped": False, "interrupted": False}

    # 只发停止信号：让流式生成器收尾并以「当前已生成内容 + interrupted」落库，
    # 避免 stop 端点与流生成器并发写同一个 Session
    active.stop_event.set()
    return {"stopped": True, "interrupted": True}
