"""Task 10: SSE 流式对话端点测试：内容/DONE、访客代理、搜索注入、429 透传。"""

import threading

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


def _captured_result(monkeypatch, chunks, error=None):
    """monkeypatch llm_client.stream_chat：返回固定 chunks，并把收到的参数记录进容器。"""
    calls = {"messages": None, "model": None, "api_key": None, "thinking": None}

    async def _fake_stream_chat(messages, model, api_key, thinking):
        calls["messages"] = messages
        calls["model"] = model
        calls["api_key"] = api_key
        calls["thinking"] = thinking
        if error is not None:
            raise error
        for c in chunks:
            yield c

    monkeypatch.setattr("app.service.llm_client.stream_chat", _fake_stream_chat)
    return calls


def _sse_lines(resp):
    return resp.text.splitlines()


def test_sse_emits_content_and_done_guest(client, monkeypatch):
    """访客：后端按请求体 messages 代理，逐片转发并 DONE 结束。"""
    _captured_result(
        monkeypatch,
        [StreamChunk(reasoning_content="思考中…"), StreamChunk(content="回答正文")],
    )
    resp = client.post(
        "/api/chat/completions",
        json={
            "messages": [{"role": "user", "content": "你好"}],
            "model": FLASH,
            "thinking": True,
            "search": False,
            "api_key": TEST_KEY,
        },
    )
    assert resp.status_code == 200
    lines = _sse_lines(resp)

    assert "event: message" in lines
    assert '"content": "回答正文"' in resp.text
    assert '"reasoning_content": "思考中…"' in resp.text
    assert "data: [DONE]" in resp.text


def test_sse_logged_in_rebuilds_history_and_persists(client, db, monkeypatch):
    """登录用户指定会话：后端先落库用户消息、重建历史，再边流边写 assistant。"""
    headers = _auth_headers(client)
    _bind_key(client, headers)
    conv = client.post(
        "/api/conversations",
        json={"model": FLASH, "thinking": True, "search": False},
        headers=headers,
    ).json()

    calls = _captured_result(
        monkeypatch,
        [StreamChunk(content="第一段"), StreamChunk(content="第二段")],
    )

    resp = client.post(
        "/api/chat/completions",
        json={
            "conversation_id": conv["id"],
            "messages": [{"role": "user", "content": "问题一"}],
            "model": FLASH,
            "thinking": True,
            "search": False,
        },
        headers=headers,
    )
    assert resp.status_code == 200
    assert "data: [DONE]" in resp.text
    assert calls["api_key"] == TEST_KEY  # 解密后的默认 key

    # 历史重建：组装里最后一条是刚落库的用户消息
    assert calls["messages"][-1] == {"role": "user", "content": "问题一"}
    assert calls["messages"][0]["role"] == "system"

    # 边流边写：库里应有 user + assistant 两条消息，assistant 内容为拼接结果
    msgs = (
        db.query(Message)
        .filter(Message.conversation_id == conv["id"])
        .order_by(Message.id.asc())
        .all()
    )
    assert [m.role for m in msgs] == ["user", "assistant"]
    assert msgs[0].content == "问题一"
    assert msgs[1].content == "第一段第二段"
    assert msgs[1].interrupted is False


def test_search_results_injected_to_context(client, db, monkeypatch):
    """开启搜索时：request 前先 search_web，结果注入首条 system。"""
    monkeypatch.setattr(
        "app.search.search_web",
        _make_fake_search("搜索到的片段A\n搜索到的片段B"),
    )
    calls = _captured_result(monkeypatch, [StreamChunk(content="基于搜索的回答")])

    resp = client.post(
        "/api/chat/completions",
        json={
            "messages": [{"role": "user", "content": "今天天气如何"}],
            "model": FLASH,
            "thinking": False,
            "search": True,
            "api_key": TEST_KEY,
        },
    )
    assert resp.status_code == 200
    assert calls["messages"][0]["role"] == "system"
    assert "搜索到的片段A" in calls["messages"][0]["content"]


def _make_fake_search(text):
    async def _fake_search_web(query):
        return text

    return _fake_search_web


def test_upstream_429_passthrough_no_key_switch(client, db, monkeypatch):
    """上游 429：透传 event: error（原样），且不切换 key（默认 key 不变）。"""
    headers = _auth_headers(client)
    _bind_key(client, headers, key=TEST_KEY)
    # 再绑定第二个 key 作为备选，验证 429 后不会偷偷切到它
    client.post(
        "/api/keys", json={"key": "sk-backup-9876543210", "label": "备选"}, headers=headers
    )
    conv = client.post(
        "/api/conversations",
        json={"model": FLASH, "thinking": False, "search": False},
        headers=headers,
    ).json()

    class _Upstream429(Exception):
        status_code = 429

    _captured_result(monkeypatch, chunks=[], error=_Upstream429("上游限流了"))

    resp = client.post(
        "/api/chat/completions",
        json={
            "conversation_id": conv["id"],
            "messages": [{"role": "user", "content": "触发限流"}],
            "model": FLASH,
            "thinking": False,
            "search": False,
        },
        headers=headers,
    )
    assert resp.status_code == 200
    assert "event: error" in resp.text
    assert "429" in resp.text
    assert "上游限流了" in resp.text
    # 不切 key：默认 key 仍是绑定的第一个
    keys = client.get("/api/keys", headers=headers).json()
    defaults = [k for k in keys if k["is_default"]]
    assert len(defaults) == 1
    assert defaults[0]["label"] == "主 key"


def test_conversation_requires_ownership(client, monkeypatch):
    """用户 B 不能用 A 的会话发起聊天。"""
    headers_a = _auth_headers(client, username="alice")
    _bind_key(client, headers_a, key=TEST_KEY)
    conv = client.post(
        "/api/conversations",
        json={"model": FLASH, "thinking": False, "search": False},
        headers=headers_a,
    ).json()

    headers_b = _auth_headers(client, username="bob")
    resp = client.post(
        "/api/chat/completions",
        json={
            "conversation_id": conv["id"],
            "messages": [{"role": "user", "content": "越权"}],
            "model": FLASH,
            "thinking": False,
            "search": False,
        },
        headers=headers_b,
    )
    assert resp.status_code == 404
