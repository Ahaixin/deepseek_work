"""FastAPI 应用入口。"""

from fastapi import FastAPI

app = FastAPI(title="DeepSeek Chat API")


@app.get("/api/health")
def health():
    return {"status": "ok"}
