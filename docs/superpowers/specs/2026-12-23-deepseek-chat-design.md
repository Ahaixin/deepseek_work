# DeepSeek Chat 平台设计文档

- 日期：2026-12-23
- 状态：待批准
- 关联计划文档：待输出

## 1. 意图与 Why

构建一套面向公开使用的 DeepSeek 聊天 Web 应用。用户无需注册即可输入自己的硅基流动 API key 使用完整功能；注册登录后，key 自动绑定到账号（一个账号可绑定多个 key），会话数据入库。

目标形态：类似 ChatGPT 的对话页面，支持流式输出、深度思考、联网搜索、会话管理、模型切换。

## 2. 目标 / 非目标 / 反目标

### 目标

- 用户可以未登录输入 API key 直接使用
- 登录用户可绑定多个 key，会话/历史持久化
- SSE 流式对话输出，Markdown 流式渲染
- 会话管理：列表、新建、删除、重命名
- 支持深度思考（enable_thinking）与联网搜索
- 用户可手动切换 flash 与 v4 Pro 两个模型
- Docker Compose 三容器编排（前端 / 后端 / MySQL）

### 非目标

- 不做消息编辑（编辑后重新生成）、不做多模态图片输入
- 不做用户间共享会话 / 团队空间
- 暂不做用量计费、限流配额（仅依赖上游 429/TPM 限流透传）
- 暂不做邮件验证、找回密码（注册仅需用户名 + 密码）

### 反目标

- 访客数据不落库（访客会话 / key 只在浏览器本地）
- API key 不得暴露在前端页面、日志、提交历史中
- main 分支不直接改、推（GitFlow 约束）

## 3. 约束

- 技术栈固定：前端 React + TypeScript（Vite）、后端 FastAPI（Python）、数据库 MySQL
- LLM 上游：硅基流动（SiliconFlow），OpenAI 兼容接口
- 联网搜索：Tavily，由后端内置调用（方案①）
- Git 流程：GitFlow（main / dev / feature），feature→dev→PR→main
- 文档优先：先规格设计文档，再计划文档
- 交付：Docker Compose 编排三个容器

## 4. 方案（Approaches）与取舍

### 4.1 访客数据归属 —— 已定：方案 A

- 方案 A（选定）：访客 key 与会话全在 localStorage，后端不落库。实现简单，无匿名孤儿数据。
- 方案 B：访客数据入库（visitor_id 关联）。可跨设备，但会产生大量匿名数据，需要清理策略。

取舍：选 A。对公开工具更干净、隐私就地解决。代价：访客换设备/清缓存即丢失数据。

### 4.2 LLM 接入方式 —— 已定：后端统一代理

- 前端不直连硅基流动。
- 所有 LLM 调用、SSE 转发由后端完成。key 不在浏览器暴露（登录用户）、消除 CORS 问题、访客 key 每次随请求上送、仅本次使用。

### 4.3 联网搜索实现 —— 已定：方案① 后端内置搜索工具

- 方案①（选定）：后端调 Tavily 搜索，把结果注入上下文再交给模型。稳定可控、实现轻。
- 方案②：模型 function calling 自主搜索，后端做工具执行回路。更"自主"但实现重、开销大。

取舍：选①。聊天页场景需要稳定可控的搜索结果。

### 4.4 深度思考 —— 已定：上游 enable_thinking

- 调用硅基流动时加 `enable_thinking: true`，流式返回 `reasoning_content`。
- 前端折叠展示思考内容，与正文分开渲染。

### 4.5 前端技术细节 —— React（Vite）

- 路由：react-router
- 状态：React 自带的 context + hooks（避免引入过重状态库）
- Markdown 流式渲染：react-markdown + remark-gfm
- SSE 消费：基于 fetch ReadableStream 手动解析（因为请求是 POST，不能用标准 EventSource）

### 4.6 后端技术细节 —— FastAPI

- ORM：SQLAlchemy（2.x）+ PyMySQL
- 认证：JWT（PyJWT），密码 bcrypt 哈希
- 上游 SDK：openai 库（base_url 指向硅基流动）
- key 存储：登录用户的 key 用对称加密后入库（每账号多 key）
- 流式：通过 `StreamingResponse` / async generator 将上游 chunk 逐片转发

## 5. 决定的具体设计

### 5.1 数据模型（MySQL）

```
users
  id, username(unique), password_hash, created_at

api_keys          -- 登录用户绑定的硅基流动 key（加密）
  id, user_id(FK), key_encrypted, label, is_default(bool), created_at
  -- 每用户仅一个 is_default=true；同用户下唯一约束

conversations
  id, user_id(FK), title, model, thinking(bool), search(bool),
  created_at, updated_at
  -- 设置可被就地修改（见 5.6）

messages
  id, conversation_id(FK), role(user/assistant), content,
  reasoning_content, created_at
  -- 边流边写：assistant 消息中途即落库并随流更新（见 5.7）
```

注：访客模式下以上均不读写，走 localStorage。

### 5.2 后端接口

```
POST /api/auth/register
POST /api/auth/login
GET  /api/auth/me

GET/POST/DELETE /api/conversations        -- 列表 / 新建 / 删除
PATCH /api/conversations/{id}             -- 重命名

GET    /api/keys                          -- 已绑定 key 列表
POST   /api/keys                          -- 绑定新 key（绑定首个自动设默认）
DELETE /api/keys/{id}                     -- 解绑
PATCH  /api/keys/{id}                     -- 设为默认 / 改标签

POST   /api/chat/completions              -- SSE 流式对话（核心）
```

SSE 事件设计：每片转发，字段区分 `content` / `reasoning_content`；错误与上游 429/5xx 以事件透传；`[DONE]` 结束。

### 5.3 多 key 使用语义 —— 已定：固定用默认 key

- 每次请求固定使用当前 `is_default=true` 的 key，**无自动回退**。
- 绑定第一个 key 即自动设为默认；解绑默认 key 后，自动把下一个 key 设为默认；无 key 时提示绑定。
- 上游 429/TPM 限流错误原样透传给前端展示，不自动切换 key（用户可手动换默认 key 后重发）。

### 5.4 SSE 契约与历史来源

- 登录用户：后端按 `conversation_id` 从 DB 重建历史组装给上游（服务端有状态）。
- 访客：后端无状态，前端在请求体里上送全量历史；后端仅做代理与搜索注入。
- 两种模式下 `/api/chat/completions` 请求体保持一致：`{conversation_id?, messages[], model, thinking, search}`。有 `conversation_id` 且已登录时以后端重建为准；否则用请求体里的 `messages`。
- 启用搜索时：后端先据用户问题调 Tavily，把结果作为上下文注入（拼进 system / 追加检索段），再走流式。

### 5.5 会话设置切换 —— 已定：就地改当前会话

- 切换模型 / 深度思考 / 联网搜索直接在当前会话上更新（`PATCH /api/conversations/{id}` 或等价前端本地状态）。
- 后续消息使用新设置，旧消息保持原样；切换不改会话标题、不新建会话。

### 5.6 消息持久化 —— 已定：边流边写

- 用户消息：发出前即落库。
- 助手回复：随流逐片写入（同一消息行持续 update），`reasoning_content` 与 `content` 分开存储。
- 流中断 / 刷新 / 断开：已生成部分保留在库中，可从会话列表继续。
- 提供「停止生成」按钮：触发后以当前已写内容结束该 assistant 消息（标 `interrupted` 标记）。

### 5.7 访客模式与会话的本地模型

- 访客 key 存 `localStorage: sf_api_key`（多个？访客模式下仅一个）。
- 访客会话、消息存 `localStorage`，前端本地 JSON 结构。
- 登录后：会话数据以登录用户为准；访客本地历史可提示"登录后可保存"，不做自动合并。

### 5.8 模型配置

- 默认：
  - flash：`deepseek-ai/DeepSeek-V4-Flash`
  - pro：`deepseek-ai/DeepSeek-V4-Pro`
- 做成环境变量 / 配置项，部署时可按硅基流动平台上实际展示的模型 ID 调整。
- 采用「每模型能力矩阵」而非固定 boolean：为每个模型声明 `supports_thinking` 等能力标识。Flash 是否支持 `enable_thinking` 以真实账号验证为准，若不支持则前端对该模型不可开启深度思考并提示。

### 5.9 工程结构（交付前定稿）

```
deepseek_work/
  frontend/   React (Vite)
  backend/    FastAPI
  docker-compose.yml
  docs/superpowers/  spec + plan
  CLAUDE.md
```

### 5.10 GitFlow 落地

- 基线：main + dev
- 每个 task 从 dev 切 feature 分支 → 完成后 merge 回 dev → 推送 dev → PR 合并到 main
- main 不开删、不直推、仅 PR 合入
- 开发过程中的规格/计划文档先入库

## 6. 部署形态

- Docker Compose：`frontend`(nginx 静态托管+反代)、`backend`(uvicorn)、`mysql`
- 三容器同网络；前端仅暴露对外端口
- 环境变量注入（SECRET_KEY、JWT、DB、TAVILY、DEFAULT_MODEL_*）

## 7. 已定的工程细节（builder check 后补充）

- 上层上下文截断：会话可无限增长，需把上下文裁剪到模型窗口内。策略：按消息从新到旧组装，超过窗口上限就截断最早部分（保留 system/首条上下文），截断规则交由 builder 细化。
- SSE 心跳：空闲时周期性发送 `: heartbeat` 注释，防止前端/nginx 超时掐断长连接。
- 迁移方式：SQLAlchemy + Alembic；表均带外键约束，删除会话级联删除消息。
- JWT：短期 access token + 可选的 refresh（时长由 builder 定）。
- 认证：注册即登录；密码强度校验；登录用户方可写会话，访客请求不经鉴权中间件。
- 前端统一用 fetch ReadableStream 解析 SSE（POST 请求无法用 EventSource）。
- key 加密：使用对称加密算法，密钥走环境变量（SECRET_KEY），不入库明文、不入日志。

## 8. 留给 builder 的决策（builder 可自行决定）

- 前端组件拆分与目录细节
- 后端 service/repository 分层命名
- SSE 心跳频率、超时、重试策略的具体数值
- nginx 反代 `/api/chat/completions` 时关闭缓冲（`X-Accel-Buffering: no`）
- Dockerfile 具体优化项、镜像基础选择
- 超长历史截断的上限与具体算法
