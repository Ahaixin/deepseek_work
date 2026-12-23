"""共享的 pytest 夹具。后续任务会在此扩展 fixture。"""
import os
import sys

import pytest
from fastapi.testclient import TestClient

# 确保 backend 根目录在 sys.path，使 `import app` 可用
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from sqlalchemy import StaticPool, create_engine
from sqlalchemy.orm import sessionmaker

import app.models  # noqa: F401  —— 确保所有表注册到 Base.metadata
from app.database import Base, get_db


@pytest.fixture()
def db():
    """内存 SQLite 引擎 + 按测试隔离的 Session。

    用 StaticPool 让所有 Session 共享同一连接（内存 SQLite 每个连接
    是独立数据库，不加 StaticPool 会导致建表与查询落在不同库）。使
    模型/认证测试无需外部 MySQL。
    """
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    TestingSession = sessionmaker(bind=engine, autoflush=False, autocommit=False)
    Base.metadata.create_all(engine)
    try:
        session = TestingSession()
        yield session
    finally:
        session.close()
        Base.metadata.drop_all(engine)
        engine.dispose()


@pytest.fixture()
def client(db):
    """构建一个加载测试配置的 FastAPI TestClient。

    通过 dependency_overrides 把应用的 get_db 指向测试 SQLite，
    使端点在测试期间写测试库而非真实 MySQL。
    """
    from app.main import app

    def override_get_db():
        yield db

    app.dependency_overrides[get_db] = override_get_db
    try:
        with TestClient(app) as c:
            yield c
    finally:
        app.dependency_overrides.pop(get_db, None)
