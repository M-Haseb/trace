"""Have a second model check whether each answer statement is backed by the passages it cites.

The judge is a different model from the one that wrote the answers. For each
statement it sees only that statement and the passages cited for it.

Answer label:  supported = every statement supported
               unsupported = no statement supported
               partial = anything in between

Run from the backend folder:  python eval/judge.py
"""
import json
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

import httpx  # noqa: E402

from app import config  # noqa: E402

JUDGE_MODEL = "qwen/qwen3.8-27b"  # a different model family from the answer writer
ANSWERS = ROOT / "eval" / "answers.json"
OUT = ROOT / "eval" / "judgements.json"

PROMPT = """You check whether a statement is backed by source passages.

Passages:
{passages}

Statement: {statement}

Is the statement fully supported by the passages above, using only what they say?
- "supported": every claim in the statement is stated in, or follows directly from, the passages.
- "partial": some claims are supported, but part of it goes beyond the passages or is overstated.
- "unsupported": the passages do not back it, or contradict it.
Reply with JSON only: {{"label": "supported" | "partial" | "unsupported", "reason": "one short sentence"}}"""


def judge(client, passages, statement):
    body = {
        "model": JUDGE_MODEL,
        "messages": [{"role": "user", "content": PROMPT.format(passages=passages, statement=statement)}],
        "temperature": 0,
        "max_completion_tokens": 300,
        "response_format": {"type": "json_object"},
    }
    for _ in range(10):
        response = client.post(
            config.GROQ_URL, headers={"Authorization": f"Bearer {config.GROQ_API_KEY}"}, json=body
        )
        if response.status_code == 429:
            time.sleep(min(float(response.headers.get("retry-after", 20)), 90) + 1)
            continue
        response.raise_for_status()
        value = json.loads(response.json()["choices"][0]["message"]["content"])
        if value.get("label") in ("supported", "partial", "unsupported"):
            return value
    raise RuntimeError("no usable judgement")


def answer_label(labels):
    if all(label == "supported" for label in labels):
        return "supported"
    if all(label == "unsupported" for label in labels):
        return "unsupported"
    return "partial"


def main():
    answers = json.loads(ANSWERS.read_text(encoding="utf-8"))
    done = json.loads(OUT.read_text(encoding="utf-8")) if OUT.exists() else {}
    with httpx.Client(timeout=60) as client:
        for qid, result in answers.items():
            if result["status"] != "answered" or qid in done:
                continue
            sources = {s["id"]: s for s in result["sources"]}
            statements = []
            for seg in result["segments"]:
                passages = "\n\n".join(f"[{i}] {sources[i]['title']}\n{sources[i]['passage']}" for i in seg["citations"])
                verdict = judge(client, passages, seg["text"])
                statements.append({"text": seg["text"], **verdict})
                time.sleep(1)
            done[qid] = {"label": answer_label([s["label"] for s in statements]), "statements": statements}
            OUT.write_text(json.dumps(done, indent=1, ensure_ascii=False), encoding="utf-8")
            print(qid, done[qid]["label"], flush=True)
    print(f"\njudged {len(done)} answers")


if __name__ == "__main__":
    main()
