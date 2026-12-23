"""数据模型测试：用户名唯一、默认 key 每用户唯一。"""

import pytest
from sqlalchemy.exc import IntegrityError

from app.models import APIKey, Conversation, Message, User


def test_user_has_no_duplicate_username(db):
    db.add(User(username="alice", password_hash="x"))
    db.commit()

    db.add(User(username="alice", password_hash="y"))
    with pytest.raises(IntegrityError):
        db.commit()
    db.rollback()


def test_only_one_default_key_per_user(db):
    """同一用户不能有两个 is_default=true 的 key。"""
    u = User(username="bob", password_hash="x")
    db.add(u)
    db.commit()

    db.add(APIKey(user_id=u.id, key_encrypted="a", label="k1", is_default=True))
    db.commit()
    db.add(APIKey(user_id=u.id, key_encrypted="b", label="k2", is_default=True))
    with pytest.raises(IntegrityError):
        db.commit()
    db.rollback()


def test_relationships_cascade(db):
    """删除会话应级联删消息。"""
    u = User(username="carol", password_hash="x")
    db.add(u)
    db.commit()
    c = Conversation(user_id=u.id, title="t", model="m", thinking=False, search=False)
    db.add(c)
    db.commit()
    db.add(Message(conversation_id=c.id, role="user", content="hi"))
    db.commit()

    db.delete(c)
    db.commit()
    assert db.query(Message).filter_by(conversation_id=c.id).count() == 0
