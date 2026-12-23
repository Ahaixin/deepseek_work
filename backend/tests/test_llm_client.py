"""LLM 客户端测试：stream_chat 逐片透传 delta.content / delta.reasoning_content。"""

import pytest

from app.service.llm_client import StreamChunk, stream_chat


class _FakeDelta:
    def __init__(self, content=None, reasoning_content=None):
        self.content = content
        self.reasoning_content = reasoning_content


class _FakeChoice:
    def __init__(self, **kw):
        self.delta = _FakeDelta(**kw)


class _FakeChunk:
    def __init__(self, choices):
        self.choices = choices


class _FakeStream:
    """可异步迭代的伪上游流。"""

    def __init__(self, chunks):
        self._chunks = list(chunks)

    def __aiter__(self):
        self._it = iter(self._chunks)
        return self

    async def __anext__(self):
        try:
            return next(self._it)
        except StopIteration:
            raise StopAsyncIteration


class _FakeCompletions:
    """模拟 client.chat.completions：create 是 async，返回伪流并记录调用参数。"""

    def __init__(self, stream):
        self._stream = stream
        self.calls = []

    async def create(self, **kwargs):
        self.calls.append(kwargs)
        return self._stream


class _FakeChat:
    def __init__(self, stream):
        self.completions = _FakeCompletions(stream)


class _FakeClient:
    def __init__(self, stream):
        self.chat = _FakeChat(stream)


@pytest.mark.asyncio
async def test_stream_chat_emits_chunks(monkeypatch):
    fake_stream = _FakeStream([
        _FakeChunk([_FakeChoice(reasoning_content="思考中…")]),
        _FakeChunk([_FakeChoice(content="正文第一句。")]),
        _FakeChunk([_FakeChoice(content="正文第二句。")]),
        _FakeChunk([_FakeChoice()]),  # 无内容的 chunk 应被跳过
    ])
    fake_client = _FakeClient(fake_stream)
    monkeypatch.setattr(
        "app.service.llm_client.openai.AsyncOpenAI", lambda **kw: fake_client
    )

    chunks = [c async for c in stream_chat(
        messages=[{"role": "user", "content": "你好"}],
        model="deepseek-ai/DeepSeek-V4-Flash",
        api_key="sk-test",
        thinking=True,
    )]

    assert all(c.content or c.reasoning_content for c in chunks)
    contents = "".join(c.content for c in chunks if c.content)
    reasoning = "".join(c.reasoning_content for c in chunks if c.reasoning_content)
    assert contents == "正文第一句。正文第二句。"
    assert reasoning == "思考中…"


@pytest.mark.asyncio
async def test_stream_chat_passes_thinking_flag(monkeypatch):
    fake_stream = _FakeStream([])
    fake_client = _FakeClient(fake_stream)
    monkeypatch.setattr(
        "app.service.llm_client.openai.AsyncOpenAI", lambda **kw: fake_client
    )

    _ = [c async for c in stream_chat(
        messages=[{"role": "user", "content": "hi"}],
        model="deepseek-ai/DeepSeek-V4-Flash",
        api_key="sk-test",
        thinking=True,
    )]

    assert fake_client.chat.completions.calls == [{
        "model": "deepseek-ai/DeepSeek-V4-Flash",
        "messages": [{"role": "user", "content": "hi"}],
        "stream": True,
        "extra_body": {"enable_thinking": True},
    }]


class _NoReasoningDelta:
    """thinking=false 时真实 SDK delta 无 reasoning_content 属性，访问会 AttributeError。"""

    def __init__(self, content=None):
        self.content = content
        self.delta = self  # choices[0].delta 指向自身，供 stream_chat 使用


@pytest.mark.asyncio
async def test_stream_chat_tolerates_missing_reasoning_attr(monkeypatch):
    """delta 对象没有 reasoning_content 属性时（thinking=false 真实情况）不抛 AttributeError。"""
    fake_stream = _FakeStream([
        _FakeChunk([_NoReasoningDelta(content="hello")]),
        _FakeChunk([_NoReasoningDelta()]),
    ])
    fake_client = _FakeClient(fake_stream)
    monkeypatch.setattr(
        "app.service.llm_client.openai.AsyncOpenAI", lambda **kw: fake_client
    )

    chunks = [c async for c in stream_chat(
        messages=[{"role": "user", "content": "hi"}],
        model="deepseek-ai/DeepSeek-V4-Flash",
        api_key="sk-test",
        thinking=False,
    )]

    assert [c.content for c in chunks] == ["hello"]
