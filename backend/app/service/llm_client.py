"""硅基流动 LLM 流式客户端封装（OpenAI 兼容接口）。"""

from dataclasses import dataclass

import openai

from ..config import get_settings


@dataclass
class StreamChunk:
    """上游流中的一个数据片；content 与 reasoning_content 至多一个非空。"""

    content: str | None = None
    reasoning_content: str | None = None


async def stream_chat(
    messages: list[dict],
    model: str,
    api_key: str,
    thinking: bool,
) -> "AsyncIterator[StreamChunk]":
    """调用硅基流动 chat/completions（stream），逐片透传。

    - model: 模型 ID，如 deepseek-ai/DeepSeek-V4-Flash
    - api_key: 上游 API key
    - thinking: 是否启用深度思考（extra_body.enable_thinking）
    """
    settings = get_settings()
    client = openai.AsyncOpenAI(
        api_key=api_key,
        base_url=settings.llm_base_url,
    )
    stream = await client.chat.completions.create(
        model=model,
        messages=messages,
        stream=True,
        extra_body={"enable_thinking": thinking},
    )
    async for chunk in stream:
        if not chunk.choices:
            continue
        delta = chunk.choices[0].delta
        # 真实 SDK 在 enable_thinking=false 时 delta 可能没有 reasoning_content 属性，
        # 直接访问会 AttributeError（冒烟发现的真实缺陷），用 getattr 安全读取。
        content = getattr(delta, "content", None)
        reasoning = getattr(delta, "reasoning_content", None)
        if content or reasoning:
            yield StreamChunk(
                content=content,
                reasoning_content=reasoning,
            )
