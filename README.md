# DeepSeek Chat

面向公开使用的 DeepSeek 聊天 Web 应用：未登录输入硅基流动 API key 即可用，登录后可绑定多个 key、会话持久化；支持 SSE 流式对话、深度思考、联网搜索、Markdown 流式渲染与 flash / v4 Pro 模型切换。

## 技术栈

- 前端：React + TypeScript（Vite）
- 后端：FastAPI（Python）
- 数据库：MySQL
- 部署：Docker Compose（frontend / backend / mysql 三容器）

## 开发流程

遵循 GitFlow：功能开发在从 `dev` 切出的 `feature/*` 分支上进行，完成后合并回 `dev`，再通过 PR 合并到 `main`。`main` 不允许直接修改、提交、推送。

## 文档

- 规格设计文档：`docs/superpowers/specs/2026-12-23-deepseek-chat-design.md`
- 实施计划文档：`docs/superpowers/plans/2026-12-23-deepseek-chat-implementation.md`

> 占位说明：具体启动/构建/测试命令随各任务完成逐步补充。
