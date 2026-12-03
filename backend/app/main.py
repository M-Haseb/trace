"""FastAPI service: GET /api/health and POST /api/ask."""
import logging
import time
from contextlib import asynccontextmanager
from typing import List

import httpx
from fastapi import FastAPI, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field

from . import config, llm
from .limiter import RateLimiter
from .search import SearchIndex
from .safety import check_emergency
from .service import answer_question, emergency

log = logging.getLogger("trace")


class Message(BaseModel):
    role: str = Field(max_length=20)
    content: str = Field(max_length=5000)


class Question(BaseModel):
    question: str = Field(min_length=3, max_length=config.MAX_QUESTION_LENGTH)
    history: List[Message] = Field(default_factory=list, max_length=20)


@asynccontextmanager
async def lifespan(app):
    # Health only answers once the index is loaded, so "ready" really means ready.
    app.state.index = SearchIndex.load()
    app.state.limiter = RateLimiter(
        config.CLIENT_LIMIT_PER_MINUTE, config.GLOBAL_LIMIT_PER_MINUTE
    )
    async with httpx.AsyncClient(timeout=45) as client:
        app.state.http = client
        yield


app = FastAPI(title="Trace API", lifespan=lifespan, docs_url=None, redoc_url=None)
app.add_middleware(
    CORSMiddleware,
    allow_origins=config.ALLOWED_ORIGINS,
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type"],
)


@app.get("/api/health")
async def health():
    return {"status": "ok"}


def client_key(request):
    # The last entry is the one added by the hosting proxy. The overall limit
    # still protects the quota if a client forges this header.
    forwarded = request.headers.get("x-forwarded-for", "")
    if forwarded:
        return forwarded.split(",")[-1].strip()
    return request.client.host if request.client else "unknown"


def rate_limited(seconds):
    return JSONResponse(
        {"error": "rate_limited", "retry_after": seconds},
        status_code=429,
        headers={"Retry-After": str(seconds)},
    )


@app.post("/api/ask")
async def ask(body: Question, request: Request):
    started = time.perf_counter()
    question = " ".join(body.question.split())

    # An urgent message is never held back by the rate limit. It costs nothing to serve.
    urgent = check_emergency(question)
    if urgent:
        result = emergency(urgent)
        result["latency_ms"] = round((time.perf_counter() - started) * 1000)
        return result

    wait = request.app.state.limiter.check(client_key(request))
    if wait:
        return rate_limited(wait)
    history = [m.model_dump() for m in body.history]
    index = request.app.state.index

    async def search(queries):
        # Embedding is CPU-bound, so it runs off the event loop.
        return await run_in_threadpool(index.search, queries)

    async def complete(messages):
        return await llm.complete(request.app.state.http, messages)

    try:
        result = await answer_question(question, history, search, complete)
    except llm.RateLimited as error:
        return rate_limited(error.retry_after)
    except Exception:  # never leak details to the browser
        # The question itself is not logged: it may contain health details.
        log.exception("could not answer a question")
        return JSONResponse({"error": "server_error"}, status_code=500)

    result["latency_ms"] = round((time.perf_counter() - started) * 1000)
    return result
