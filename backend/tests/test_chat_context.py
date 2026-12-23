"""Task 9: 上下文组装、搜索注入与超窗口截断测试。"""

import pytest

from app.models import Message
from app.service.chat_service import build_messages, truncate_context


def _msgs(items):
    """把 [(role, content)] 转成 Message 列表（reasoning 默认空）。"""
    return [
        Message(role=role, content=content, reasoning_content="")
        for role, content in items
    ]


def test_build_messages_injects_search_results():
    history = _msgs([("user", "你好")])
    msgs = build_messages(history, "联网搜索到的片段")

    assert msgs[0]["role"] == "system"
    assert "联网搜索到的片段" in msgs[0]["content"]
    assert msgs[1] == {"role": "user", "content": "你好"}


def test_build_messages_concatenates_and_no_reasoning_replay():
    history = _msgs(
        [
            ("user", "第一问"),
            ("assistant", "第一答"),
            ("user", "第二问"),
        ]
    )
    msgs = build_messages(history, "")

    assert [m["role"] for m in msgs] == ["system", "user", "assistant", "user"]
    assert msgs[2]["content"] == "第一答"


def test_truncate_keeps_latest_and_system():
    messages = [
        {"role": "system", "content": "SYS" * 5},   # 15
        {"role": "user", "content": "U" * 50},      # 50
        {"role": "assistant", "content": "A" * 50}, # 50
        {"role": "user", "content": "U" * 50},      # 50
        {"role": "assistant", "content": "A" * 50}, # 50
        {"role": "user", "content": "LATEST_QUESTION"},  # 15
    ]
    truncated = truncate_context(messages, max_chars=100)

    assert truncated[0]["role"] == "system"              # 首条 system 保留
    assert truncated[-1]["content"] == "LATEST_QUESTION"  # 最新用户消息保留
    assert sum(len(m["content"]) for m in truncated) <= 100
    assert len(truncated) < len(messages)  # 最早部分被裁掉


def test_truncate_returns_unchanged_when_within_budget():
    messages = [
        {"role": "system", "content": "sys"},
        {"role": "user", "content": "hi"},
    ]
    assert truncate_context(messages, max_chars=1024) == messages


def test_build_messages_handles_dict_history():
    history = [{"role": "user", "content": "以字典形式给的", "reasoning_content": "x"}]
    msgs = build_messages(history, "")
    assert msgs[1] == {"role": "user", "content": "以字典形式给的"}
