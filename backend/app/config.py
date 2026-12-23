"""应用配置：环境变量装载（pydantic-settings）。"""

from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """全局配置。所有值可通过环境变量覆盖（见 .env.example）。"""

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    # 安全
    secret_key: str = "change-me-in-production-please-use-32+bytes"

    # 数据库（默认指向本地 MySQL，部署时用容器名覆盖）
    database_url: str = "mysql+pymysql://deepseek:deepseek@localhost:3306/deepseek_chat"

    # 上游
    tavily_api_key: str = ""

    # LLM 默认模型
    default_model_flash: str = "deepseek-ai/DeepSeek-V4-Flash"
    default_model_pro: str = "deepseek-ai/DeepSeek-V4-Pro"

    # 每模型能力矩阵（键：模型 ID；值：能力标识）
    model_capabilities: dict = {
        "deepseek-ai/DeepSeek-V4-Flash": {"supports_thinking": True},
        "deepseek-ai/DeepSeek-V4-Pro": {"supports_thinking": True},
    }

    # 硅基流动 OpenAI 兼容地址
    llm_base_url: str = "https://api.siliconflow.cn/v1"

    # JWT
    jwt_algorithm: str = "HS256"
    jwt_expire_minutes: int = 60 * 24 * 7  # 7 天


@lru_cache
def get_settings() -> Settings:
    """返回缓存的 Settings 单例。"""
    return Settings()
