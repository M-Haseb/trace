"""The question pipeline, independent of the web framework."""
from . import config
from .answer import assemble, build_messages, not_covered, parse_json
from .llm import ModelError
from .safety import GENERAL_MESSAGE, check_emergency


def clean_history(history):
    cleaned = []
    for message in history[-config.MAX_HISTORY_MESSAGES :]:
        role, content = message.get("role"), message.get("content")
        if role in ("user", "assistant") and isinstance(content, str) and content.strip():
            cleaned.append({"role": role, "content": content.strip()[: config.MAX_HISTORY_CHARS]})
    return cleaned


def search_queries(question, history):
    """Search the question alone and, for follow-ups, with the previous question."""
    queries = [question]
    previous = [m["content"] for m in history if m["role"] == "user"]
    if previous:
        queries.append(f"{previous[-1]} {question}")
    return queries


def emergency(message):
    return {"status": "emergency", "segments": [], "sources": [], "message": message}


async def answer_question(question, history, search, complete):
    """Both callables are async.

    search: queries -> (chunks, best_similarity)
    complete: messages -> reply text
    """
    urgent = check_emergency(question)
    if urgent:
        return emergency(urgent)

    history = clean_history(history)
    chunks, similarity = await search(search_queries(question, history))
    if not chunks or similarity < config.MIN_SIMILARITY:
        # The model never read these passages, so none are shown as "checked".
        return not_covered()

    reply = parse_json(await complete(build_messages(question, history, chunks)))
    if reply is None:
        raise ModelError("the model did not return JSON")
    if reply.get("emergency") is True:
        return emergency(GENERAL_MESSAGE)
    return assemble(reply, chunks)
