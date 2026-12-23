"""认证测试：注册 / 登录 / me。"""

import pytest


def test_register_and_login(client):
    r = client.post(
        "/api/auth/register", json={"username": "alice", "password": "secret123"}
    )
    assert r.status_code == 201
    l = client.post("/api/auth/login", json={"username": "alice", "password": "secret123"})
    assert l.status_code == 200
    assert "access_token" in l.json()


def test_me_requires_auth(client):
    assert client.get("/api/auth/me").status_code == 401


def test_register_requires_min_password(client):
    r = client.post(
        "/api/auth/register", json={"username": "bob", "password": "123"}
    )
    assert r.status_code == 422  # 密码过短，Pydantic 校验失败


def test_login_wrong_password(client):
    client.post("/api/auth/register", json={"username": "carol", "password": "secret123"})
    r = client.post("/api/auth/login", json={"username": "carol", "password": "wrong"})
    assert r.status_code == 401


def test_me_returns_username(client):
    token = register_and_login(client, "dave")
    r = client.get("/api/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert r.status_code == 200
    assert r.json()["username"] == "dave"


def register_and_login(client, username, password="secret123"):
    client.post(
        "/api/auth/register", json={"username": username, "password": password}
    )
    l = client.post("/api/auth/login", json={"username": username, "password": password})
    return l.json()["access_token"]
