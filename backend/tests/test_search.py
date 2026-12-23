"""Task 8: Tavily 搜索客户端测试：正常返回整理文本、无 key 与失败降级空串。"""

import httpx
import pytest

import app.search as search_mod


class _FakeResponse:
    def __init__(self, payload=None, ok=True):
        self._payload = payload
        self._ok = ok

    def raise_for_status(self):
        if not self._ok:
            raise httpx.HTTPStatusError("429 Too Many Requests", request=None, response=self)

    def json(self):
        return self._payload


class _FakeAsyncClient:
    """伪 httpx.AsyncClient：记录调用并返回固定响应。"""

    def __init__(self, response):
        self._response = response
        self.calls = []

    async def post(self, url, json=None):
        self.calls.append((url, json))
        return self._response

    async def __aenter__(self):
        return self

    async def __aexit__(self, *exc):
        return False


class _SettingsStub:
    def __init__(self, tavily_api_key):
        self.tavily_api_key = tavily_api_key


def _patch_settings(monkeypatch, key):
    monkeypatch.setattr(search_mod, "get_settings", lambda: _SettingsStub(key))
    return _SettingsStub(key)


def _patch_client(monkeypatch, response):
    fake = _FakeAsyncClient(response)
    monkeypatch.setattr(search_mod.httpx, "AsyncClient", lambda *a, **k: fake)
    return fake


@pytest.mark.asyncio
async def test_search_web_returns_text(monkeypatch):
    payload = {
        "results": [
            {"title": "第一结果", "url": "https://a.example", "content": "内容甲"},
            {"title": "第二结果", "url": "https://b.example", "content": "内容乙"},
        ]
    }
    fake = _patch_client(monkeypatch, _FakeResponse(payload))
    _patch_settings(monkeypatch, "tvly-test")

    text = await search_mod.search_web("深度求索")

    # 整理后的文本包含标题与内容
    assert "第一结果" in text
    assert "内容甲" in text
    assert "第二结果" in text
    assert "内容乙" in text
    # 调用的是 Tavily 搜索地址，且上送 key 与 query
    assert fake.calls[0][0] == "https://api.tavily.com/search"
    assert fake.calls[0][1]["query"] == "深度求索"
    assert fake.calls[0][1]["api_key"] == "tvly-test"


@pytest.mark.asyncio
async def test_search_no_key_degrades_empty(monkeypatch):
    """无 TAVILY_API_KEY 时返回空串，且不发起 HTTP 调用。"""
    _patch_settings(monkeypatch, "")
    text = await search_mod.search_web("任意问题")
    assert text == ""


@pytest.mark.asyncio
async def test_search_upstream_error_degrades_empty(monkeypatch):
    """上游 HTTP 错误（如 429）也降级为空串，不阻断对话。"""
    fake = _patch_client(monkeypatch, _FakeResponse(payload=None, ok=False))
    _patch_settings(monkeypatch, "tvly-test")
    text = await search_mod.search_web("问题")
    assert text == ""


@pytest.mark.asyncio
async def test_search_network_error_degrades_empty(monkeypatch):
    """网络异常同样降级为空串。"""

    class _FaultyClient:
        async def post(self, url, json=None):
            raise httpx.ConnectError("connection refused", request=None)

        async def __aenter__(self):
            return self

        async def __aexit__(self, *exc):
            return False

    monkeypatch.setattr(search_mod.httpx, "AsyncClient", lambda *a, **k: _FaultyClient())
    _patch_settings(monkeypatch, "tvly-test")
    text = await search_mod.search_web("问题")
    assert text == ""
