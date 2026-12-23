"""Task 11: 流中断保留与「停止生成」测试。"""

import asyncio
import threading
import time

import pytest

from app.models import Message
from app.service.llm_client import StreamChunk

FLASH = "deepseek-ai/DeepSeek-V4-Flash"
TEST_KEY = "sk-test-1234567890abcdef"


def _auth_headers(client, username="alice"):
    client.post(
        "/api/auth/register", json={"username": username, "password": "secret123"}
    )
    r = client.post("/api/auth/login", json={"username": username, "password": "secret123"})
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


def _bind_key(client, headers, key=TEST_KEY):
    client.post("/api/keys", json={"key": key, "label": "主 key"}, headers=headers)


def _create_conversation(client, headers):
    return client.post(
        "/api/conversations",
        json={"model": FLASH, "thinking": False, "search": False},
        headers=headers,
    ).json()


async def _fake_stream_chat(messages, model, api_key, thinking):
    """伪上游：产出「部分内容」后挂起（模拟仍在生成的流）。"""
    yield StreamChunk(content="部分内容")
    await asyncio.sleep(3600)


def test_stream_disconnect_keeps_partial(client, db, monkeypatch):
    """客户端中途断开：已生成的 assistant 内容保留在库，且不标 interrupted。"""
    import app.service.llm_client as llm_client_mod

    async def _fake(messages, model, api_key, thinking):
        yield StreamChunk(content="第一段")
        yield StreamChunk(content="第二段")
        await asyncio.sleep(3600)

    monkeypatch.setattr(llm_client_mod, "stream_chat", _fake)

    headers = _auth_headers(client)
    _bind_key(client, headers)
    conv = _create_conversation(client, headers)

    body = {
        "conversation_id": conv["id"],
        "messages": [{"role": "user", "content": "问题"}],
        "model": FLASH,
        "thinking": False,
        "search": False,
    }

    # 用流式读取：读到第一段就退出 with（模拟客户端断开）
    with client.stream(
        "POST", "/api/chat/completions", json=body, headers=headers
    ) as r:
        for line in r.iter_lines():
            if "第一段" in line:
                break
    # 给服务端留一点收尾时间
    time.sleep(0.5)

    msgs = (
        db.query(Message)
        .filter(Message.conversation_id == conv["id"])
        .order_by(Message.id.asc())
        .all()
    )
    assert [m.role for m in msgs] == ["user", "assistant"]
    assistant = msgs[1]
    # 已生成的部分内容被保留
    assert "第一段" in assistant.content
    # 未调用 stop，不应标 interrupted
    assert assistant.interrupted is False


def test_stop_marks_interrupted(client, db, monkeypatch):
    """停止生成：进行中的 assistant 消息以当前内容结束并标 interrupted=true。"""
    import app.service.llm_client as llm_client_mod

    monkeypatch.setattr(llm_client_mod, "stream_chat", _fake_stream_chat)

    headers = _auth_headers(client)
    _bind_key(client, headers)
    conv = _create_conversation(client, headers)

    body = {
        "conversation_id": conv["id"],
        "messages": [{"role": "user", "content": "问题"}],
        "model": FLASH,
        "thinking": False,
        "search": False,
    }

    seen: list[str] = []
    first_chunk_seen = threading.Event()

    def _consume():
        with client.stream(
            "POST", "/api/chat/completions", json=body, headers=headers
        ) as r:
            for line in r.iter_lines():
                if "部分内容" in line:
                    first_chunk_seen.set()
                seen.append(line)
                if line == "data: [DONE]":
                    break

    t = threading.Thread(target=_consume)
    t.start()

    # 等第一片流出（流已在进行中）再调 stop
    assert first_chunk_seen.wait(timeout=5)
    resp = client.post(f"/api/conversations/{conv['id']}/stop", headers=headers)
    assert resp.status_code == 200
    assert resp.json()["stopped"] is True
    assert resp.json()["interrupted"] is True

    t.join(timeout=5)
    assert "data: [DONE]" in seen  # 停止后正常收尾结束

    msgs = (
        db.query(Message)
        .filter(Message.conversation_id == conv["id"])
        .order_by(Message.id.asc())
        .all()
    )
    assert [m.role for m in msgs] == ["user", "assistant"]
    assistant = msgs[1]
    assert assistant.interrupted is True
    # 以「停止时」已生成的内容结束
    assert "部分内容" in assistant.content
