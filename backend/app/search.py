"""Tavily 联网搜索客户端：后端内置调用，失败/无 key 时降级返回空串。"""

import httpx

from .config import get_settings

TAVILY_API_URL = "https://api.tavily.com/search"
_REQUEST_TIMEOUT = 10.0


async def search_web(query: str, max_results: int = 5) -> str:
    """调用 Tavily 搜索，返回整理后的上下文文本。

    - 无 TAVILY_API_KEY → 直接返回空串（不阻断对话）。
    - 上游失败 / 网络异常 / 非 2xx → 降级返回空串。
    """
    settings = get_settings()
    if not settings.tavily_api_key:
        return ""

    try:
        async with httpx.AsyncClient(timeout=_REQUEST_TIMEOUT) as client:
            resp = await client.post(
                TAVILY_API_URL,
                json={
                    "api_key": settings.tavily_api_key,
                    "query": query,
                    "max_results": max_results,
                },
            )
            resp.raise_for_status()
            data = resp.json()
    except Exception:
        return ""

    blocks = []
    for item in data.get("results", []):
        title = (item.get("title") or "").strip()
        url = (item.get("url") or "").strip()
        content = (item.get("content") or "").strip()
        if not title and not content:
            continue
        parts = []
        if title:
            parts.append(f"标题：{title}")
        if url:
            parts.append(url)
        if content:
            parts.append(content)
        blocks.append("\n".join(parts))
    return "\n\n".join(blocks)
