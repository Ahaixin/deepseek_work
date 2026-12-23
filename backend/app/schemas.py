"""Pydantic 请求/响应模型。"""

from datetime import datetime

from pydantic import BaseModel, Field, field_validator


class RegisterRequest(BaseModel):
    username: str = Field(min_length=2, max_length=64)
    password: str = Field(min_length=6, max_length=128)

    @field_validator("username")
    @classmethod
    def username_must_not_be_blank(cls, v: str) -> str:
        if not v.strip():
            raise ValueError("用户名不能为空")
        return v.strip()


class LoginRequest(BaseModel):
    username: str
    password: str


class UserOut(BaseModel):
    id: int
    username: str
    created_at: datetime

    model_config = {"from_attributes": True}


class TokenOut(BaseModel):
    access_token: str
    token_type: str = "bearer"


class ConversationCreate(BaseModel):
    model: str = "deepseek-ai/DeepSeek-V4-Flash"
    thinking: bool = False
    search: bool = False
    title: str | None = None


class ConversationUpdate(BaseModel):
    title: str | None = None
    model: str | None = None
    thinking: bool | None = None
    search: bool | None = None


class ConversationOut(BaseModel):
    id: int
    title: str
    model: str
    thinking: bool
    search: bool
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class KeyCreate(BaseModel):
    key: str = Field(min_length=8)  # 明文硅基流动 key
    label: str = Field(default="", max_length=64)


class KeyUpdate(BaseModel):
    label: str | None = Field(default=None, max_length=64)
    is_default: bool | None = None


class KeyOut(BaseModel):
    id: int
    label: str
    is_default: bool | None
    created_at: datetime

    model_config = {"from_attributes": True}


class ChatMessage(BaseModel):
    role: str
    content: str


class ChatCompletionsRequest(BaseModel):
    conversation_id: int | None = None
    messages: list[ChatMessage] = []
    model: str = "deepseek-ai/DeepSeek-V4-Flash"
    thinking: bool = False
    search: bool = False
    # 仅访客模式使用：硅基流动 API key（登录用户走绑定默认 key）
    api_key: str | None = None
