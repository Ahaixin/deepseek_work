"""数据库连接与会话管理。"""

from sqlalchemy import create_engine
from sqlalchemy.orm import declarative_base, sessionmaker

from .config import get_settings

Base = declarative_base()

_engine = create_engine(
    get_settings().database_url,
    pool_pre_ping=True,
    echo=False,
)

SessionLocal = sessionmaker(bind=_engine, autoflush=False, autocommit=False)


def get_db():
    """FastAPI 依赖：按请求生命周期提供 Session 并确保释放。"""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
