# DeepSeek Chat 平台实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 构建一套面向公开使用的 DeepSeek 聊天 Web 应用（React+TS 前端 / FastAPI 后端 / MySQL），支持访客输入 key 即用、登录用户多 key 绑定、SSE 流式对话、深度思考、联网搜索、会话管理与模型切换，并以 Docker Compose 三容器部署。

**Architecture:** 前后端分离。前端用 fetch ReadableStream 消费 POST SSE，访客状态存 localStorage、登录状态走后端 JWT。后端统一代理硅基流动 LLM 调用，登录用户按 conversation_id 从 DB 重建历史、消息边流边写；访客后端无状态、前端上送全量历史。联网搜索由后端调 Tavily 注入上下文。

**Tech Stack:** React 18 + Vite + TypeScript + react-markdown/remark-gfm + react-router；FastAPI + SQLAlchemy 2.x + PyMySQL + PyJWT + bcrypt + openai SDK（base_url 指向硅基流动）+ Tavily 客户端；MySQL 8；Docker Compose。

**Spec:** `docs/superpowers/specs/2026-12-23-deepseek-chat-design.md`（本计划从该规格推演，执行者需同时阅读两者）

## Global Constraints

- 前端必须是 React + TypeScript（Vite 脚手架）。
- 所有 LLM 调用由后端统一代理；前端不直连硅基流动。
- 访客数据（key + 会话）只存 localStorage，后端不落库。
- 登录用户 key 加密入库（每用户一默认 key，`is_default` 唯一约束），无自动回退。
- 会话设置就地修改；消息边流边写；提供「停止生成」。
- 模型 ID 默认 flash=`deepseek-ai/DeepSeek-V4-Flash`、pro=`deepseek-ai/DeepSeek-V4-Pro`，可配置；每模型能力矩阵 `supports_thinking`。
- API key 不得出现在代码、日志、提交历史中；一律走环境变量。
- GitFlow：main/dev 不可直推，feature→dev→PR→main。
- 最终交付：docker-compose.yml 编排 frontend/backend/mysql 三容器。

## Review Focus

规格未明说、但使用者最可能踩到的五类输入/失败模式，各用一个测试钉在所属任务里：

1. **访客与登录用户混用会话**：访客本地会话在登录后不得自动合并进账号库，登录用户会话变更不得污染 localStorage。→ Task 14（会话状态边界）测试钉死。
2. **上游 429 / TPM 限流**：限流错误必须原样透传并展示，不得静默失败、不得自动切 key。→ Task 10（SSE 错误透传）测试钉死。
3. **深度思考在 Flash 模型上不可用**：能力矩阵为 false 时前端必须禁用深度思考开关并提示。→ Task 15（能力矩阵）测试钉死。
4. **超长历史超出上下文窗口**：后端必须把上下文截断到窗口内（保留最新），不能因历史过长导致上游调用失败。→ Task 10（截断）测试钉死。
5. **中途断开 / 手动停止**：流中断后已生成内容保留在库中；「停止生成」后消息以已写内容结束并标记。→ Task 11（中断保留）测试钉死。

---

## 文件结构

实施完成后将存在以下文件（每个文件单一职责）：

```
deepseek_work/
├── docker-compose.yml                  # 三容器编排
├── .env.example                        # 环境变量模板（无真实密钥）
│
├── backend/
│   ├── Dockerfile
│   ├── requirements.txt
│   ├── alembic.ini
│   ├── .env.example
│   ├── alembic/
│   │   └── versions/                   # 迁移脚本
│   ├── app/
│   │   ├── __init__.py
│   │   ├── main.py                     # FastAPI 入口、路由注册、CORS
│   │   ├── config.py                   # 环境配置（SECRET_KEY、DB、TAVILY、模型矩阵）
│   │   ├── database.py                 # SQLAlchemy engine/session
│   │   ├── models.py                   # User/APIKey/Conversation/Message ORM
│   │   ├── schemas.py                  # Pydantic 请求/响应模型
│   │   ├── security.py                 # bcrypt 哈希 + JWT 签发/校验 + key 加解密
│   │   ├── deps.py                     # 依赖注入：current_user 等
│   │   ├── router/
│   │   │   ├── __init__.py
│   │   │   ├── auth.py                 # 注册/登录/me
│   │   │   ├── conversations.py        # 会话 CRUD + 重命名
│   │   │   ├── keys.py                 # key 绑定/解绑/设默认/列表
│   │   │   └── chat.py                 # POST SSE 流式代理
│   │   ├── service/
│   │   │   ├── chat_service.py         # 组装历史、搜索注入、截断、调用迭代
│   │   │   └── llm_client.py           # openai SDK 封装（硅基流动）
│   │   └── search.py                   # Tavily 客户端
│   └── tests/
│       ├── conftest.py                 # 测试夹具：内存/test DB + 客户端
│       ├── test_auth.py
│       ├── test_conversations.py
│       ├── test_keys.py
│       ├── test_chat.py
│       └── …
│
├── frontend/
│   ├── Dockerfile
│   ├── nginx.conf                       # SPA 托管 + /api 反代 + SSE 关缓冲
│   ├── package.json
│   ├── vite.config.ts                   # dev proxy /api
│   ├── index.html
│   ├── src/
│   │   ├── main.tsx
│   │   ├── App.tsx                      # 路由 + AuthProvider
│   │   ├── api/
│   │   │   ├── http.ts                  # fetch 封装、JWT 注入
│   │   │   ├── convo.ts                 # 会话 API
│   │   │   ├── keys.ts                  # key API
│   │   │   └── sse.ts                   # ReadableStream SSE 解析
│   │   ├── store/
│   │   │   ├── auth.tsx                 # 登录态 context + localStorage key
│   │   │   ├── guest.ts                 # 访客 localStorage 会话模型
│   │   │   └── convo.tsx                # 会话列表 context
│   │   ├── components/
│   │   │   ├── Sidebar.tsx              # 会话列表 + 新建
│   │   │   ├── ChatWindow.tsx           # 消息流
│   │   │   ├── MessageBubble.tsx        # 一条消息渲染
│   │   │   ├── ThinkingBlock.tsx        # 折叠思考内容
│   │   │   ├── Markdown.tsx             # react-markdown 流式渲染
│   │   │   ├── ModelSelector.tsx        # flash/pro 切换 + 思考/搜索开关
│   │   │   ├── StopButton.tsx
│   │   │   └── KeyManager.tsx           # 绑定多 key / 设默认
│   │   ├── pages/
│   │   │   ├── Login.tsx
│   │   │   ├── Register.tsx
│   │   │   └── Chat.tsx
│   │   └── styles.css
│   └── …测试（Vitest + RTL）
│
└── docs/superpowers/
    ├── specs/2026-12-23-deepseek-chat-design.md
    └── plans/2026-12-23-deepseek-chat-implementation.md
```

---

### Task 1: 项目骨架与 GitFlow 基线

**Files:**
- Create: `.gitignore`
- Create: `README.md`（简要运行说明占位）
- Create: `docs/superpowers/plans/2026-12-23-deepseek-chat-implementation.md`（本文件，作为首提交）

**Interfaces:**
- Consumes: 无
- Produces: dev 分支上的干净基线（main 含占位）。后续所有任务基于此 dev。

- [ ] **Step 1: 建立分支基线**

```bash
git checkout -b dev          # 从 main 切 dev
git branch dev
git push -u origin dev       # 若远端存在
# main 保持只读，仅 PR 合入
```

- [ ] **Step 2: 创建 `.gitignore`**

内容至少覆盖：`node_modules/`、`dist/`、`__pycache__/`、`.venv/`、`*.pyc`、`.env`、`.env.local`、`.DS_Store`。

- [ ] **Step 3: 创建 README.md（占位运行说明）**

- [ ] **Step 4: 提交**

```bash
git add .gitignore README.md docs/superpowers/plans/2026-12-23-deepseek-chat-implementation.md
git commit -m "chore: 建立仓库基线、GitFlow dev 分支与计划文档"
```

---

### Task 2: 后端骨架与配置装载

**Files:**
- Create: `backend/requirements.txt`
- Create: `backend/.env.example`
- Create: `backend/app/__init__.py`
- Create: `backend/app/config.py`
- Create: `backend/app/main.py`（最小可启动 FastAPI，含 `/api/health`）
- Test: `backend/tests/test_health.py`
- Create: `backend/tests/conftest.py`

**Interfaces:**
- Consumes: 无
- Produces:
  - `get_settings()` → 返回 `app.config.Settings`（含 `secret_key`, `database_url`, `tavily_api_key`, `default_model_flash`, `default_model_pro`, `model_capabilities`）。
  - `app.main.app` → FastAPI 实例（`/api/health` 可用）。

- [ ] **Step 1: 写需求的 `requirements.txt`**

`fastapi`, `uvicorn[standard]`, `sqlalchemy>=2.0`, `pymysql`, `alembic`, `pydantic-settings`, `python-jose[cryptography]`（或 `pyjwt` — 遵循规格 4.6 的 PyJWT，这里用 `pyjwt`）, `bcrypt`, `openai`, `httpx`, `python-dotenv`。开发/测试：`pytest`, `pytest-asyncio`, `httpx`（用于 TestClient/AsyncClient）。

- [ ] **Step 2: 写 `config.py` 的 `Settings` 类**

使用 `pydantic-settings`，字段：`secret_key`、`database_url`（默认 `mysql+pymysql://...`）、`tavily_api_key`（可选空）、`default_model_flash="deepseek-ai/DeepSeek-V4-Flash"`、`default_model_pro="deepseek-ai/DeepSeek-V4-Pro"`、`model_capabilities`（dict，含 `supports_thinking` 能力矩阵）。

- [ ] **Step 3: 写健康检查测试**

```python
def test_health(client):
    resp = client.get("/api/health")
    assert resp.status_code == 200
    assert resp.json()["status"] == "ok"
```

- [ ] **Step 4: 写 `conftest.py`**

`client` fixture：用 `TestClient` 构造，加载测试配置（内存/SQLite 或独立 MySQL），后续任务复用。

- [ ] **Step 5: 写 `main.py` 最小入口并注册路由前缀**

- [ ] **Step 6: 运行测试验证**

Run: `cd backend && pytest -v`
Expected: PASS；且 `uvicorn app.main:app` 可启动、`/api/health` 返回 ok。

- [ ] **Step 7: 提交**

```bash
git add backend
git commit -m "feat: FastAPI 骨架与配置装载、健康检查"
```

---

### Task 3: 数据模型与迁移（users/api_keys/conversations/messages）

**Files:**
- Create: `backend/app/database.py`
- Create: `backend/app/models.py`
- Create: `backend/alembic.ini`
- Create: `backend/alembic/env.py`
- Create: `backend/alembic/versions/xxxx_initial.py`（迁移）
- Test: `backend/tests/test_models.py`

**Interfaces:**
- Consumes: Task 2 的 `config.Settings.database_url`
- Produces:
  - `Base`（declarative base）
  - `User(id, username, password_hash, created_at)`
  - `APIKey(id, user_id FK, key_encrypted, label, is_default, created_at)`；`UniqueConstraint(user_id, is_default)` 部分唯一（仅 default 行唯一）
  - `Conversation(id, user_id FK, title, model, thinking, search, created_at, updated_at)`
  - `Message(id, conversation_id FK, role, content, reasoning_content, created_at)`
  - `get_db()` 依赖（session 生命周期）

- [ ] **Step 1: 写 `models.py` 的四张表 ORM**

- [ ] **Step 2: 写模型测试**

```python
def test_user_has_no_duplicate_username(db):
    ...
def test_only_one_default_key_per_user(db):
    u = User(...); k1 = APIKey(..., is_default=True); k2 = APIKey(..., is_default=True)
    # 期望唯一约束抛错或由 service 层防止，测约束成立
```

- [ ] **Step 3: 配置 Alembic 并生成初始迁移**

`cd backend && alembic revision --autogenerate -m "initial tables"`，审查生成脚本，再 `alembic upgrade head`。

- [ ] **Step 4: 运行测试验证**

Run: `cd backend && pytest -v && alembic upgrade head`
Expected: PASS；迁移成功、建表正确。

- [ ] **Step 5: 提交**

```bash
git add backend/models.py backend/database.py backend/alembic
git commit -m "feat: 数据库模型与 Alembic 初始迁移"
```

---

### Task 4: 认证模块（注册 / 登录 / me）

**Files:**
- Create: `backend/app/schemas.py`（Auth 相关）
- Create: `backend/app/security.py`
- Create: `backend/app/deps.py`
- Create: `backend/app/router/auth.py`
- Test: `backend/tests/test_auth.py`

**Interfaces:**
- Consumes: Task 3 的 `User`, `get_db()`
- Produces:
  - `hash_password(pw: str) -> str`、`verify_password(pw, hashed) -> bool`
  - `create_access_token(user_id: int) -> str`、`get_current_user` 依赖
  - `POST /api/auth/register`、`POST /api/auth/login`、`GET /api/auth/me`

- [ ] **Step 1: 写认证测试**

```python
def test_register_and_login(client):
    r = client.post("/api/auth/register", json={"username":"alice","password":"secret123"})
    assert r.status_code == 201
    l = client.post("/api/auth/login", json={"username":"alice","password":"secret123"})
    assert l.status_code == 200 and "access_token" in l.json()
def test_me_requires_auth(client):
    assert client.get("/api/auth/me").status_code == 401
```

- [ ] **Step 2: 实现 `security.py`（bcrypt + JWT）**

- [ ] **Step 3: 实现 `router/auth.py`（三端点 + deps.current_user）**

注册即登录、密码强度（至少 6 位）校验在 schemas。

- [ ] **Step 4: 运行测试**

Run: `cd backend && pytest tests/test_auth.py -v`
Expected: PASS

- [ ] **Step 5: 提交**

```bash
git add backend/app/schemas.py backend/app/security.py backend/app/deps.py backend/app/router/auth.py backend/tests/test_auth.py
git commit -m "feat: JWT 认证（注册/登录/me）"
```

---

### Task 5: 会话管理 API

**Files:**
- Create: `backend/app/router/conversations.py`
- Modify: `backend/app/schemas.py`（Conversation 请求/响应）
- Test: `backend/tests/test_conversations.py`

**Interfaces:**
- Consumes: Task 3 的 `Conversation`, Task 4 的 `get_current_user`
- Produces:
  - `GET /api/conversations` → 当前用户会话列表
  - `POST /api/conversations`（body: `model, thinking, search, title?`）→ 新建，自动生成标题
  - `DELETE /api/conversations/{id}` → 级联删消息
  - `PATCH /api/conversations/{id}` → 重命名/就地改设置

- [ ] **Step 1: 写会话 CRUD 测试**

```python
def test_create_list_rename_delete(client, auth_headers):
    ...
```

- [ ] **Step 2: 实现 `router/conversations.py`**

所有端点校验会话属于当前用户（`user_id` 匹配）。

- [ ] **Step 3: 运行测试**

Run: `cd backend && pytest tests/test_conversations.py -v`
Expected: PASS

- [ ] **Step 4: 提交**

```bash
git add backend/app/router/conversations.py backend/app/schemas.py backend/tests/test_conversations.py
git commit -m "feat: 会话 CRUD 与重命名"
```

---

### Task 6: key 管理 API

**Files:**
- Create: `backend/app/router/keys.py`
- Modify: `backend/app/schemas.py`（APIKey 响应）
- Modify: `backend/app/security.py`（key 加解密）
- Test: `backend/tests/test_keys.py`

**Interfaces:**
- Consumes: Task 3 的 `APIKey`, Task 4 的 `get_current_user`
- Produces:
  - `encrypt_key(plain: str, secret: str) -> str`、`decrypt_key(...) -> str`（不落明文）
  - `GET /api/keys`、`POST /api/keys`（首个自动设为默认）、`DELETE /api/keys/{id}`（默认删除后顺延）、`PATCH /api/keys/{id}`（设默认/改标签）

- [ ] **Step 1: 写 key 管理测试**

```python
def test_first_key_becomes_default(client, auth_headers):
    ...
def test_delete_default_promotes_next(client, auth_headers):
    ...
def test_key_stored_encrypted(db):
    # 断言库中字段不是明文
```

- [ ] **Step 2: 实现 key 加解密与 `router/keys.py`**

- [ ] **Step 3: 运行测试**

Run: `cd backend && pytest tests/test_keys.py -v`
Expected: PASS

- [ ] **Step 4: 提交**

```bash
git add backend/app/router/keys.py backend/app/schemas.py backend/app/security.py backend/tests/test_keys.py
git commit -m "feat: API key 加密存储与管理"
```

---

### Task 7: LLM 客户端封装（硅基流动）

**Files:**
- Create: `backend/app/service/llm_client.py`
- Test: `backend/tests/test_llm_client.py`

**Interfaces:**
- Consumes: Task 2 的 `config.Settings`（models、base_url 默认 `https://api.siliconflow.cn/v1`）
- Produces:
  - `stream_chat(messages, model, api_key, thinking: bool) -> AsyncIterator[StreamChunk]`
  - `StreamChunk(content: str | None, reasoning_content: str | None)`
  - 调用 openai SDK `chat.completions.create(..., stream=True, extra_body={"enable_thinking": thinking})`

- [ ] **Step 1: 写客户端测试（mock openai SDK）**

```python
def test_stream_chat_emits_chunks(mocker):
    # mock client.chat.completions.create 返回伪迭代器
    async for chunk in stream_chat(...):
        assert isinstance(chunk.content, str) or isinstance(chunk.reasoning_content, str)
```

- [ ] **Step 2: 实现 `stream_chat`（async generator，透传 delta.content / delta.reasoning_content）**

- [ ] **Step 3: 运行测试**

Run: `cd backend && pytest tests/test_llm_client.py -v`
Expected: PASS

- [ ] **Step 4: 提交**

```bash
git add backend/app/service/llm_client.py backend/tests/test_llm_client.py
git commit -m "feat: 硅基流动 LLM 流式客户端封装"
```

---

### Task 8: Tavily 搜索客户端

**Files:**
- Create: `backend/app/search.py`
- Test: `backend/tests/test_search.py`

**Interfaces:**
- Consumes: Task 2 的 `config.Settings.tavily_api_key`
- Produces:
  - `search_web(query: str) -> str`（返回整理后的上下文文本）；无 key/失败时降级返回空串（不阻断对话）

- [ ] **Step 1: 写搜索测试（mock Tavily API）**

```python
def test_search_web_returns_text(mocker):
    ...
def test_search_no_key_degrades_empty(mocker):
    ...
```

- [ ] **Step 2: 实现 `search_web`（httpx 调 Tavily API，超时与降级处理）**

- [ ] **Step 3: 运行测试**

Run: `cd backend && pytest tests/test_search.py -v`
Expected: PASS

- [ ] **Step 4: 提交**

```bash
git add backend/app/search.py backend/tests/test_search.py
git commit -m "feat: Tavily 搜索客户端与降级策略"
```

---

### Task 9: 上下文组装、截断与搜索注入

**Files:**
- Create: `backend/app/service/chat_service.py`（准备阶段部分）
- Test: `backend/tests/test_chat_context.py`

**Interfaces:**
- Consumes: Task 3 `Conversation/Message`、Task 8 `search_web`
- Produces:
  - `build_messages(history, search_results) -> list[dict]`：拼接 user/assistant（含 reasoning 不重放）、注入搜索段
  - `truncate_context(messages, max_chars) -> list[dict]`：超过窗口则裁掉最早（保留首条 system）

- [ ] **Step 1: 写组装与截断测试**

```python
def test_search_results_injected(mocker):
    ...
def test_truncate_keeps_latest_and_system(messages):
    ...
```

- [ ] **Step 2: 实现 `build_messages` 与 `truncate_context`**

- [ ] **Step 3: 运行测试**

Run: `cd backend && pytest tests/test_chat_context.py -v`
Expected: PASS

- [ ] **Step 4: 提交**

```bash
git add backend/app/service/chat_service.py backend/tests/test_chat_context.py
git commit -m "feat: 上下文组装、历史截断与搜索注入"
```

---

### Task 10: SSE 流式对话端点（核心）

**Files:**
- Create: `backend/app/router/chat.py`
- Create: `backend/app/service/chat_service.py`（流式迭代部分：登录重建历史 + 边流边写 + 429 透传）
- Test: `backend/tests/test_chat_stream.py`

**Interfaces:**
- Consumes: Task 4 `current_user`、Task 6 默认 key 解密、Task 7 `stream_chat`、Task 9 `build_messages/truncate_context`
- Produces:
  - `POST /api/chat/completions`：请求体 `{conversation_id?, messages[], model, thinking, search}`；登录用户有 id 时后端重建历史；否则用请求体 messages；响应为 SSE 文本流
  - 事件格式：`event: message` / `data: {"content":..., "reasoning_content":...}`，错误 `event: error`，结束 `data: [DONE]`
  - 上游 429 → 透传 `event: error`（Review Focus 2 的测试钉这里）
  - 搜索开启时先 `search_web` 注入（Task 9）

- [ ] **Step 1: 写流式端点测试（mock stream_chat / search）**

```python
def test_sse_emits_content_and_done(client, auth_headers, mocker):
    ...
def test_upstream_429_passthrough(client, mocker):
    # 断言响应含 event: error 且不自动切换 key
    ...
```

- [ ] **Step 2: 实现 `router/chat.py` 的流式代理**

登录用户：先落库用户消息 → 重建历史 → 组装 → 逐片转发 → 边流边写 assistant 消息。

- [ ] **Step 3: 运行测试**

Run: `cd backend && pytest tests/test_chat_stream.py -v`
Expected: PASS

- [ ] **Step 4: 提交**

```bash
git add backend/app/router/chat.py backend/app/service/chat_service.py backend/tests/test_chat_stream.py
git commit -m "feat: SSE 流式对话端点（登录边流边写 + 429 透传）"
```

---

### Task 11: 断开保留与「停止生成」

**Files:**
- Modify: `backend/app/router/chat.py`
- Modify: `backend/app/service/chat_service.py`
- Test: `backend/tests/test_chat_interrupt.py`

**Interfaces:**
- Consumes: Task 10
- Produces:
  - 客户端断开时已写内容保留（DB 中该 assistant 消息以当前内容结束）
  - `POST /api/conversations/{id}/stop`：把进行中的 assistant 消息以当前内容结束并标 `interrupted=true`（Review Focus 5 的测试钉这里）

- [ ] **Step 1: 写中断测试**

```python
def test_stream_disconnect_keeps_partial(client, auth_headers, mocker):
    ...
def test_stop_marks_interrupted(client, auth_headers, mocker):
    ...
```

- [ ] **Step 2: 实现断开兜底与 stop 端点**

- [ ] **Step 3: 运行测试**

Run: `cd backend && pytest tests/test_chat_interrupt.py -v`
Expected: PASS

- [ ] **Step 4: 提交**

```bash
git add backend/app/router/chat.py backend/app/service/chat_service.py backend/tests/test_chat_interrupt.py
git commit -m "feat: 流中断保留与停止生成"
```

---

### Task 12: 前端骨架（Vite + TS + 路由 + 主题壳）

**Files:**
- Create: `frontend/package.json`
- Create: `frontend/vite.config.ts`
- Create: `frontend/tsconfig.json`
- Create: `frontend/index.html`
- Create: `frontend/src/main.tsx`
- Create: `frontend/src/App.tsx`
- Create: `frontend/src/styles.css`
- Test: `frontend/src/App.test.tsx`（Vitest + RTL 冒烟）

**Interfaces:**
- Consumes: 无
- Produces:
  - Vite dev 可启动，`/api` 代理到后端
  - 路由表：`/login`、`/register`、`/`（Chat）
  - AuthProvider 上下文占位

- [ ] **Step 1: 脚手架初始化**

`npm create vite@latest frontend -- --template react-ts`，装依赖：`react-router-dom`、`react-markdown`、`remark-gfm`、`vitest`、`@testing-library/react`。

- [ ] **Step 2: 配置 vite dev proxy（/api → localhost:8000）**

- [ ] **Step 3: 写冒烟测试**

```tsx
test("renders app shell", () => {
  render(<App />);
  expect(screen.getByText(/deepseek/i)).toBeInTheDocument();
});
```

- [ ] **Step 4: 运行测试与 dev 启动**

Run: `cd frontend && npx vitest run`（PASS），`npm run dev`（可打开页面）

- [ ] **Step 5: 提交**

```bash
git add frontend
git commit -m "feat: 前端 Vite+TS 骨架与路由"
```

---

### Task 13: 前端认证页 + auth store（localStorage guest key）

**Files:**
- Create: `frontend/src/pages/Login.tsx`
- Create: `frontend/src/pages/Register.tsx`
- Create: `frontend/src/store/auth.tsx`
- Create: `frontend/src/store/guest.ts`
- Modify: `frontend/src/App.tsx`（AuthProvider 接线）
- Test: `frontend/src/store/auth.test.ts`、`login.test.tsx`

**Interfaces:**
- Consumes: Task 12
- Produces:
  - `useAuth()`：`{ user, token, login, register, logout }`
  - 登录后 token 存 `localStorage: token`；访客 key 存 `localStorage: sf_api_key`（Review Focus 1 的边界在此体现）
  - 路由守卫：未登录也可访问 `/`（访客可用），登录后显示账号区

- [ ] **Step 1: 写 auth store / 访客 key 测试**

```tsx
test("guest key saved to localStorage", () => { ... });
test("login stores token, guest key untouched", () => { ... });
```

- [ ] **Step 2: 实现 auth store（context + hooks）**

- [ ] **Step 3: 实现 Login/Register 页**

- [ ] **Step 4: 运行测试**

Run: `cd frontend && npx vitest run`
Expected: PASS

- [ ] **Step 5: 提交**

```bash
git add frontend/src/store frontend/src/pages frontend/src/App.tsx
git commit -m "feat: 认证页与 auth/guest store"
```

---

### Task 14: 会话状态层（登录 DB + 访客 localStorage 边界）

**Files:**
- Create: `frontend/src/api/convo.ts`
- Create: `frontend/src/store/convo.tsx`
- Modify: `frontend/src/App.tsx`
- Test: `frontend/src/store/convo.test.tsx`

**Interfaces:**
- Consumes: Task 12、Task 13
- Produces:
  - `useConversations()`：登录态走 API；访客态走 localStorage 会话模型
  - 会话列表 / 新建 / 删除 / 重命名 / 就地改设置（两种模式统一接口）
  - 边界：登录后会话数据以账号为准，访客本地历史不合并（Review Focus 1 的测试钉在这里）

- [ ] **Step 1: 写会话状态边界测试**

```tsx
test("guest conversations stay local", () => { ... });
test("after login, lists come from API not localStorage", () => { ... });
```

- [ ] **Step 2: 实现访客本地会话模型（JSON 结构 + localStorage 读写）**

- [ ] **Step 3: 实现登录态 API 会话层并统一 `useConversations` 接口**

- [ ] **Step 4: 运行测试**

Run: `cd frontend && npx vitest run`
Expected: PASS

- [ ] **Step 5: 提交**

```bash
git add frontend/src/api/convo.ts frontend/src/store/convo.tsx frontend/src/App.tsx
git commit -m "feat: 会话状态层（登录/访客双模式）"
```

---

### Task 15: SSE 消费与流式渲染、模型切换

**Files:**
- Create: `frontend/src/api/sse.ts`
- Create: `frontend/src/components/ChatWindow.tsx`
- Create: `frontend/src/components/Markdown.tsx`
- Create: `frontend/src/components/ThinkingBlock.tsx`
- Create: `frontend/src/components/ModelSelector.tsx`
- Create: `frontend/src/components/StopButton.tsx`
- Create: `frontend/src/components/MessageBubble.tsx`
- Test: `frontend/src/components/chat.test.tsx`、`sse.test.ts`

**Interfaces:**
- Consumes: Task 14
- Produces:
  - `consumeSSE(body, onDelta)`：fetch ReadableStream 解析 `event:`/`data:`、直到 `[DONE]`（错误 event 回调）
  - `useChat(...)`：发送消息、渲染 user + assistant（内容与思考分开）、流式更新
  - `ModelSelector`：flash/pro 切换 + 深度思考/联网搜索开关；能力矩阵 `supports_thinking=false` 时禁用思考开关（Review Focus 3 的测试钉在这里）
  - `StopButton`：触发 `/stop`（Review Focus 5）
  - `useChat` 发送时传全量访客历史（无 conversation_id）

- [ ] **Step 1: 写 SSE 解析测试（mock Response ReadableStream）**

```ts
test("parses event/data until DONE", async () => { ... });
test("passes error events through", async () => { ... });
```

- [ ] **Step 2: 写能力矩阵/开关测试**

```tsx
test("thinking switch disabled when model lacks support", () => { ... });
```

- [ ] **Step 3: 实现 `api/sse.ts`（ReadableStream 解析）**

- [ ] **Step 4: 实现 `useChat` 与流式渲染组件**

- [ ] **Step 5: 运行测试**

Run: `cd frontend && npx vitest run`
Expected: PASS

- [ ] **Step 6: 提交**

```bash
git add frontend/src/components frontend/src/api/sse.ts
git commit -m "feat: SSE 消费、流式 Markdown 渲染与模型切换"
```

---

### Task 16: 侧边栏与会话管理 UI、key 管理 UI

**Files:**
- Create: `frontend/src/components/Sidebar.tsx`
- Create: `frontend/src/components/KeyManager.tsx`
- Create: `frontend/src/api/keys.ts`
- Test: `frontend/src/components/sidebar.test.tsx`、`keymanager.test.tsx`

**Interfaces:**
- Consumes: Task 13、14、15
- Produces:
  - `Sidebar`：会话列表、新建/删除/重命名（就地改）
  - `KeyManager`：绑定多 key、列表、设默认、解绑（登录态可见）
  - 访客态显示 API key 输入框（保存到 localStorage）

- [ ] **Step 1: 写 sidebar / keymanager 测试**

```tsx
test("create/rename/delete conversation", () => { ... });
test("bind and set default key", () => { ... });
```

- [ ] **Step 2: 实现 Sidebar 与 KeyManager**

- [ ] **Step 3: 运行测试**

Run: `cd frontend && npx vitest run`
Expected: PASS

- [ ] **Step 4: 提交**

```bash
git add frontend/src/components
git commit -m "feat: 会话侧边栏与 key 管理 UI"
```

---

### Task 17: Docker Compose 三容器编排

**Files:**
- Create: `backend/Dockerfile`
- Create: `frontend/Dockerfile`
- Create: `frontend/nginx.conf`
- Create: `docker-compose.yml`
- Create: `.env.example`（顶层，含 SECRET_KEY、DB、TAVILY、MODEL 变量占位）

**Interfaces:**
- Consumes: 所有前后端产物
- Produces: `docker compose up -d` 可一键启动三容器。

- [ ] **Step 1: 写 backend Dockerfile（uvicorn 启动，暴露 8000）**

- [ ] **Step 2: 写 frontend Dockerfile（构建 → nginx 托管）+ nginx.conf**

nginx.conf：SPA 路由回退到 index.html；`/api/` 反代到 backend:8000；`/api/chat/completions` 加 `proxy_buffering off` 与 `X-Accel-Buffering: no`（SSE）。

- [ ] **Step 3: 写 docker-compose.yml**

services：`mysql`(8, 挂卷, healthcheck)、`backend`(depends_on mysql, env)、`frontend`(depends_on backend, 暴露 80)。

- [ ] **Step 4: 本地验证**

Run: `docker compose config -q`（合法），有 Docker 时 `docker compose up -d` 并冒烟。

- [ ] **Step 5: 提交**

```bash
git add backend/Dockerfile frontend/Dockerfile frontend/nginx.conf docker-compose.yml .env.example
git commit -m "feat: Docker Compose 三容器编排"
```

---

### Task 18: 全仓验收与 PR 合并

**Files:**
- Modify: 视验收发现问题

**Interfaces:**
- Consumes: 所有任务
- Produces: main 分支上的可发布版本

- [ ] **Step 1: 前后端全量测试**

Run: `cd backend && pytest -v`；`cd frontend && npx vitest run`
Expected: 全 PASS

- [ ] **Step 2: 冒烟验证**

- [ ] **Step 3: 汇总 commit 后推送 dev、开 PR 合并到 main**

```bash
git push origin dev
# 在 GitHub/Gitea 等手动开 PR: dev → main
git checkout main && git pull && verify
```

- [ ] **Step 4: 打 tag 记录发布版本**

```bash
git tag v1.0.0 && git push origin v1.0.0
```

---

## 任务依赖关系

- Task 1 是基线（分支/GitFlow），唯一的前置。
- Task 2→3→4→5/6 顺序依赖（配置→模型→认证→会话/key）。
- Task 2→7→8→9→10→11 顺序依赖（LLM 代理链）。
- Task 12→13→14→15→16 顺序依赖（前端壳→auth→会话态→流式→UI）。
- Task 17、18 在所有前后端任务之后。
- 后端链（2-11）与前端链（12-16）可并行推进，最终汇合到 17/18。

依赖图（简）：

```
1 基线
 ├─ 2 配置 → 3 模型 → 4 认证 → 5 会话 / 6 key
 ├─ 2 配置 → 7 LLM → 8 搜索 → 9 上下文 → 10 SSE → 11 中断
 ├─ 12 前端 → 13 auth → 14 会话态 → 15 流式 → 16 UI
 └─ 17 Docker → 18 验收/PR
```
