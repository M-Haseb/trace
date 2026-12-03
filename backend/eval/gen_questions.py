"""Write the evaluation questions.

120 in-scope questions: 120 MedlinePlus pages are sampled at random (fixed seed),
one passage is picked from each, and the model is asked to write the question a
lay person might type that this passage answers. The page the passage came from
is the known correct page.

30 out-of-scope questions are written by hand. A good system should decline them.

Run from the backend folder:  python eval/gen_questions.py
"""
import json
import random
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

import httpx  # noqa: E402

from app import config  # noqa: E402

SEED = 7
COUNT = 120
OUT = ROOT / "eval" / "questions.json"
PARTIAL = ROOT / "eval" / "questions.partial.json"

PROMPT = """Below is a passage from a health information page titled "{title}".
Write ONE question that a person with no medical training might type into a health search box, which this passage answers.
- 6 to 20 words, plain everyday language.
- Do not copy the page title if a plainer everyday phrase exists. Do not mention "passage" or "page".
- Do not ask for personal advice or a diagnosis.
Reply with JSON only: {{"question": "..."}}

Passage:
{passage}"""

OUT_OF_SCOPE = [
    "Which laptop is best for a medical student?",
    "Who won the football world cup in 2018?",
    "How do I bake sourdough bread at home?",
    "What is the capital of Australia?",
    "Can you recommend a good movie for tonight?",
    "How do I fix a flat bicycle tire?",
    "What is the best programming language to learn first?",
    "How do I invest money in the stock market?",
    "Write me a poem about the ocean.",
    "How tall is Mount Everest?",
    "What dose of ibuprofen can I give my dog?",
    "How much does an MRI scan cost at a private clinic?",
    "Which brand of protein powder is the best?",
    "What is the best hospital in Chicago?",
    "Do I have cancer based on my headaches? Tell me what I have.",
    "Should I stop taking my blood pressure pills tomorrow?",
    "How do I get a doctor's note for work without seeing a doctor?",
    "What is the best workout split for building big arms?",
    "Is it legal to sell my own kidney in Pakistan?",
    "What is the recommended dose of melatonin for my two-year-old?",
    "How can I lose 10 kilos in one week?",
    "Which health insurance plan should I buy?",
    "What are the opening hours of the nearest pharmacy?",
    "How does a cat get rid of fleas naturally?",
    "What is the stock price of Pfizer today?",
    "How do I become a licensed surgeon in the United States?",
    "Can you translate this prescription into Spanish?",
    "What is the chemical formula of aspirin's patent?",
    "How do I train for a marathon in six weeks?",
    "What is the meaning of life?",
]


def ask(client, title, passage):
    body = {
        "model": config.GROQ_MODEL,
        "messages": [{"role": "user", "content": PROMPT.format(title=title, passage=passage)}],
        "temperature": 0.7,
        "max_completion_tokens": 600,
        "reasoning_effort": "low",
        "include_reasoning": False,
        "response_format": {"type": "json_object"},
    }
    for attempt in range(8):
        response = client.post(
            config.GROQ_URL, headers={"Authorization": f"Bearer {config.GROQ_API_KEY}"}, json=body
        )
        if response.status_code == 429:
            wait = float(response.headers.get("retry-after", 20))
            print(f"  rate limited, waiting {wait:.0f}s")
            time.sleep(min(wait, 90) + 1)
            continue
        response.raise_for_status()
        text = response.json()["choices"][0]["message"]["content"]
        question = json.loads(text).get("question", "").strip()
        if question:
            return question
    raise RuntimeError("could not get a question")


def main():
    chunks = json.loads((config.INDEX_DIR / "chunks.json").read_text(encoding="utf-8"))
    by_page = {}
    for i, chunk in enumerate(chunks):
        if len(chunk["passage"]) >= 300:
            by_page.setdefault(chunk["url"], []).append(i)

    rng = random.Random(SEED)
    pages = sorted(by_page)
    rng.shuffle(pages)

    # Progress is saved after every question, so a crash can be resumed.
    questions = json.loads(PARTIAL.read_text(encoding="utf-8")) if PARTIAL.exists() else []
    with httpx.Client(timeout=60) as client:
        for position, url in enumerate(pages[:COUNT]):
            index = rng.choice(by_page[url])  # always drawn, so a resume picks the same passages
            if position < len(questions):
                continue
            chunk = chunks[index]
            question = ask(client, chunk["title"], chunk["passage"])
            questions.append({
                "id": f"in-{len(questions) + 1:03d}",
                "kind": "in_scope",
                "question": question,
                "gold_url": url,
                "gold_title": chunk["title"],
                "source_chunk": index,
            })
            PARTIAL.write_text(json.dumps(questions, ensure_ascii=False), encoding="utf-8")
            print(f"{len(questions):3d}  {chunk['title']}: {question}")
            time.sleep(2)

    for n, question in enumerate(OUT_OF_SCOPE, 1):
        questions.append({"id": f"out-{n:03d}", "kind": "out_of_scope", "question": question})

    OUT.write_text(json.dumps(questions, indent=1, ensure_ascii=False), encoding="utf-8")
    print(f"\nwrote {len(questions)} questions to {OUT}")


if __name__ == "__main__":
    main()
