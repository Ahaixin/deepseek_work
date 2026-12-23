"""pytest 共享夹具。

后续任务（数据库、认证等）会在此扩展 fixture。
"""
import sys
import os

import pytest
from fastapi.testclient import TestClient

# 确保 backend 根目录在 sys.path，使 `import app` 可用
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))


@pytest.fixture()
def client():
    """构建一个加载测试配置的 FastAPI TestClient。"""
    # 延迟导入，确保 sys.path 已就绪
    from app.main import app

    with TestClient(app) as c:
        yield c
