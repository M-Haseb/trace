"""A small client for Groq's chat completions endpoint."""
import math

from . import config


class RateLimited(Exception):
    def __init__(self, retry_after):
        super().__init__("rate limited")
        self.retry_after = retry_after


class ModelError(Exception):
    pass


def retry_after_seconds(value, default=30):
    try:
        seconds = float(value)
    except (TypeError, ValueError):
        return default
    if not math.isfinite(seconds) or seconds <= 0:
        return default
    return min(math.ceil(seconds), 3600)


async def complete(client, messages):
    """Return the model's reply text. `client` is an httpx.AsyncClient."""
    import httpx

    if not config.GROQ_API_KEY:
        raise ModelError("GROQ_API_KEY is not set")
    try:
        response = await client.post(
            config.GROQ_URL,
            headers={"Authorization": f"Bearer {config.GROQ_API_KEY}"},
            json={
                "model": config.GROQ_MODEL,
                "messages": messages,
                "temperature": 0.2,
                "max_completion_tokens": 1500,
                "reasoning_effort": "low",
                "include_reasoning": False,
                "response_format": {"type": "json_object"},
            },
        )
    except httpx.HTTPError as error:
        raise ModelError(f"request failed: {type(error).__name__}") from error

    if response.status_code == 429:
        raise RateLimited(retry_after_seconds(response.headers.get("retry-after")))
    if response.status_code != 200:
        raise ModelError(f"Groq returned HTTP {response.status_code}: {response.text[:300]}")
    try:
        return response.json()["choices"][0]["message"]["content"]
    except (ValueError, KeyError, IndexError, TypeError) as error:
        raise ModelError("unexpected response shape") from error
