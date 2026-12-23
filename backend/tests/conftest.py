"""共享的 pytest 夹具。后续任务会在此扩展 fixture。"""
import os
import sys

import pytest
from fastapi.testclient import TestClient

# 确保 backend 根目录在 sys.path，使 `import app` 可用
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.database import Base


@pytest.fixture()
def client():
    """构建一个加载测试配置的 FastAPI TestClient。"""
    from app.main import app

    with TestClient(app) as c:
        yield c


@pytest.fixture()
def db():
    """内存 SQLite 引擎 + 按测试隔离的 Session。

    使模型测试无需外部 MySQL。
    """
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False})
    TestingSession = sessionmaker(bind=engine, autoflush=False, autocommit=False)
    Base.metadata.create_all(engine)
    try:
        session = TestingSession()
        yield session
    finally:
        session.close()
        Base.metadata.drop_all(engine)
        engine.dispose()
