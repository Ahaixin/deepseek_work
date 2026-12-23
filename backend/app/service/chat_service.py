"""对话服务：上下文组装、搜索注入与超窗口截断。"""

from ..models import Message

SYSTEM_PROMPT = "你是 DeepSeek 助手，请根据已有对话上下文与提供的搜索结果，准确、简洁地回答问题。"


def _role_and_content(item) -> tuple[str, str]:
    """从 ORM Message（对象）或请求体消息（dict）中取 role/content。"""
    if isinstance(item, dict):
        return item.get("role", ""), item.get("content", "")
    return item.role, item.content


def build_messages(history, search_results: str = "") -> list[dict]:
    """把历史消息组装成上游 messages：首条 system（含搜索注入段），随后 user/assistant 交替。

    - 不重放 reasoning_content（思考内容只展示给用户，不回灌给模型）。
    - search_results 非空时作为系统提示的一部分注入。
    """
    system = SYSTEM_PROMPT
    if search_results:
        system = f"{system}\n\n【联网搜索结果】\n{search_results}"

    messages: list[dict] = [{"role": "system", "content": system}]
    for item in history:
        role, content = _role_and_content(item)
        if role in ("user", "assistant"):
            messages.append({"role": role, "content": content})
    return messages


def truncate_context(messages: list[dict], max_chars: int) -> list[dict]:
    """把上下文裁剪到模型窗口内：超出上限时从最早裁起。

    - 永远保留首条 system（上下文/系统指令）。
    - 保留最新一条消息（当前用户问题，不能被裁掉）。
    - 从新到旧贪心保留能放下的中间消息，直到装不下为止。
    """
    if not messages:
        return messages

    total = sum(len(m.get("content", "")) for m in messages)
    if total <= max_chars:
        return messages

    first = messages[0]  # 首条 system
    last = messages[-1]  # 最新消息（当前问题）
    budget = max_chars - len(first.get("content", "")) - len(last.get("content", ""))

    kept_tail: list[dict] = []
    for m in reversed(messages[1:-1]):
        cost = len(m.get("content", ""))
        if cost <= budget:
            kept_tail.append(m)
            budget -= cost
        else:
            break
    kept_tail.reverse()
    return [first] + kept_tail + [last]
