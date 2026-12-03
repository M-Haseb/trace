"""Run every evaluation question through the real pipeline and save the answers.

Resumable: questions already in eval/answers.json are skipped.
Run from the backend folder:  python eval/run_answers.py
"""
import asyncio
import json
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

import httpx  # noqa: E402

from app import llm  # noqa: E402
from app.search import SearchIndex  # noqa: E402
from app.service import answer_question  # noqa: E402

QUESTIONS = ROOT / "eval" / "questions.json"
OUT = ROOT / "eval" / "answers.json"


async def main():
    questions = json.loads(QUESTIONS.read_text(encoding="utf-8"))
    done = json.loads(OUT.read_text(encoding="utf-8")) if OUT.exists() else {}
    index = SearchIndex.load()

    async def search(queries):
        return index.search(queries)

    async with httpx.AsyncClient(timeout=60) as client:
        async def complete(messages):
            for _ in range(30):
                try:
                    return await llm.complete(client, messages)
                except llm.RateLimited as error:
                    if error.retry_after > 180:
                        # A long wait means the daily token limit. Stop rather than stall;
                        # running the script again later resumes where it left off.
                        sys.exit(f"daily limit reached ({len(done)} saved), retry after {error.retry_after}s")
                    print(f"  rate limited, waiting {error.retry_after}s", flush=True)
                    await asyncio.sleep(min(error.retry_after, 90) + 1)
                except llm.ModelError as error:
                    if "request failed" not in str(error):
                        raise
                    print("  network problem, waiting 15s", flush=True)
                    await asyncio.sleep(15)
            raise llm.ModelError("kept being rate limited")

        for q in questions:
            if q["id"] in done:
                continue
            started = time.perf_counter()
            try:
                result = await answer_question(q["question"], [], search, complete)
            except llm.ModelError as error:
                print(f"{q['id']} FAILED: {error}", flush=True)
                continue
            result["seconds"] = round(time.perf_counter() - started, 2)
            done[q["id"]] = result
            OUT.write_text(json.dumps(done, indent=1, ensure_ascii=False), encoding="utf-8")
            print(f"{q['id']} {result['status']:11s} {result['seconds']:5.1f}s  {q['question'][:60]}", flush=True)
            await asyncio.sleep(1.5)
    print(f"\n{len(done)} of {len(questions)} questions answered")


if __name__ == "__main__":
    asyncio.run(main())
