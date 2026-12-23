"""FastAPI 应用入口。"""

from fastapi import FastAPI

from .router import auth, conversations, keys

app = FastAPI(title="DeepSeek Chat API")

app.include_router(auth.router)
app.include_router(conversations.router)
app.include_router(keys.router)


@app.get("/api/health")
def health():
    return {"status": "ok"}
