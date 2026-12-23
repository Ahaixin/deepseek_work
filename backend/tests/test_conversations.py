"""会话管理测试：列表 / 新建 / 重命名 / 删除 / 越权隔离。"""

import pytest


def _auth_headers(client, username="alice"):
    client.post(
        "/api/auth/register", json={"username": username, "password": "secret123"}
    )
    r = client.post(
        "/api/auth/login", json={"username": username, "password": "secret123"}
    )
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


@pytest.fixture()
def auth_headers(client):
    return _auth_headers(client)


def test_create_list_rename_delete(client, auth_headers):
    # 新建
    r = client.post(
        "/api/conversations",
        json={"model": "deepseek-ai/DeepSeek-V4-Flash", "thinking": True, "search": False},
        headers=auth_headers,
    )
    assert r.status_code == 201
    conv = r.json()
    cid = conv["id"]
    assert conv["title"] == "新会话"  # 自动生成占位标题

    # 列表
    r = client.get("/api/conversations", headers=auth_headers)
    assert r.status_code == 200
    assert all(c["id"] != cid for c in r.json()) is False  # 至少包含新建的
    assert any(c["id"] == cid for c in r.json())

    # 重命名
    r = client.patch(
        f"/api/conversations/{cid}", json={"title": "我的问答"}, headers=auth_headers
    )
    assert r.status_code == 200
    assert r.json()["title"] == "我的问答"

    # 就地改设置
    r = client.patch(
        f"/api/conversations/{cid}", json={"search": True}, headers=auth_headers
    )
    assert r.status_code == 200
    assert r.json()["search"] is True
    assert r.json()["title"] == "我的问答"  # 未变

    # 删除
    r = client.delete(f"/api/conversations/{cid}", headers=auth_headers)
    assert r.status_code == 204
    assert client.get("/api/conversations", headers=auth_headers).json() == []


def test_conversation_isolation(client, auth_headers):
    """用户 B 不能访问用户 A 的会话。"""
    r = client.post(
        "/api/conversations",
        json={"model": "deepseek-ai/DeepSeek-V4-Flash"},
        headers=auth_headers,
    )
    cid = r.json()["id"]

    other = _auth_headers(client, username="bob")
    assert client.patch(
        f"/api/conversations/{cid}", json={"title": "hijack"}, headers=other
    ).status_code == 404
    assert client.delete(f"/api/conversations/{cid}", headers=other).status_code == 404


def test_conversations_require_auth(client):
    assert client.get("/api/conversations").status_code == 401
    assert client.post("/api/conversations", json={}).status_code == 401
