"""key 管理测试：绑定 / 设默认 / 解绑顺延 / 加密存储。"""

import pytest

from app.models import APIKey

TEST_KEY = "sk-test-1234567890abcdef"


def _auth_headers(client, username="alice"):
    client.post(
        "/api/auth/register", json={"username": username, "password": "secret123"}
    )
    r = client.post("/api/auth/login", json={"username": username, "password": "secret123"})
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


def _bind_key(client, headers, label, key=TEST_KEY):
    return client.post("/api/keys", json={"key": key, "label": label}, headers=headers)


@pytest.fixture()
def auth_headers(client):
    return _auth_headers(client)


def test_first_key_becomes_default(client, auth_headers):
    r = _bind_key(client, auth_headers, "主 key")
    assert r.status_code == 201
    body = r.json()
    assert body["is_default"] is True
    assert body["label"] == "主 key"
    assert "key" not in body  # 响应不含明文 key


def test_list_keys(client, auth_headers):
    _bind_key(client, auth_headers, "a")
    _bind_key(client, auth_headers, "b")
    r = client.get("/api/keys", headers=auth_headers)
    assert r.status_code == 200
    keys = r.json()
    assert len(keys) == 2
    assert keys[0]["is_default"] is True  # 第一个为默认
    assert keys[1]["is_default"] is None  # 非默认为 NULL


def test_set_default_via_patch(client, auth_headers):
    _bind_key(client, auth_headers, "a")
    second = _bind_key(client, auth_headers, "b").json()
    r = client.patch(f"/api/keys/{second['id']}", json={"is_default": True}, headers=auth_headers)
    assert r.status_code == 200
    assert r.json()["is_default"] is True
    keys = client.get("/api/keys", headers=auth_headers).json()
    defaults = [k for k in keys if k["is_default"]]
    assert len(defaults) == 1
    assert defaults[0]["id"] == second["id"]


def test_delete_default_promotes_next(client, auth_headers):
    first = _bind_key(client, auth_headers, "a").json()
    second = _bind_key(client, auth_headers, "b").json()
    assert client.delete(f"/api/keys/{first['id']}", headers=auth_headers).status_code == 204
    keys = client.get("/api/keys", headers=auth_headers).json()
    assert len(keys) == 1
    assert keys[0]["id"] == second["id"]
    assert keys[0]["is_default"] is True  # 顺延为默认


def test_delete_last_key_leaves_none(client, auth_headers):
    first = _bind_key(client, auth_headers, "a").json()
    client.delete(f"/api/keys/{first['id']}", headers=auth_headers)
    assert client.get("/api/keys", headers=auth_headers).json() == []


def test_key_stored_encrypted(client, db, auth_headers):
    _bind_key(client, auth_headers, "x", key=TEST_KEY)
    row = db.query(APIKey).first()
    assert row is not None
    # 库中存的是加密串，不是明文
    assert TEST_KEY not in row.key_encrypted
    assert row.key_encrypted != TEST_KEY


def test_key_error_on_wrong_user(client, auth_headers):
    """user B 不能操作 user A 的 key。"""
    mine = _bind_key(client, auth_headers, "a").json()
    other = _auth_headers(client, username="bob")
    assert (
        client.patch(f"/api/keys/{mine['id']}", json={"is_default": True}, headers=other).status_code
        == 404
    )
    assert client.delete(f"/api/keys/{mine['id']}", headers=other).status_code == 404


def test_keys_require_auth(client):
    assert client.get("/api/keys").status_code == 401
    assert client.post("/api/keys", json={"key": TEST_KEY, "label": "x"}).status_code == 401
