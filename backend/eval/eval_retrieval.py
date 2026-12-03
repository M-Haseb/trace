"""Compare keyword, embedding and hybrid search, and sweep the weak-match cutoff.

A search "hits" at k when the known correct page is among the first k distinct
pages returned. Run from the backend folder:  python eval/eval_retrieval.py
"""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from app.search import METHODS, SearchIndex  # noqa: E402

KS = (1, 3, 5)
QUESTIONS = ROOT / "eval" / "questions.json"
OUT = ROOT / "eval" / "results_retrieval.json"


def ranked_pages(chunks):
    seen = []
    for chunk in chunks:
        if chunk["url"] not in seen:
            seen.append(chunk["url"])
    return seen


def main():
    questions = json.loads(QUESTIONS.read_text(encoding="utf-8"))
    index = SearchIndex.load()
    in_scope = [q for q in questions if q["kind"] == "in_scope"]
    out_scope = [q for q in questions if q["kind"] == "out_of_scope"]

    results = {"questions": len(in_scope), "methods": {}, "misses": {}}
    similarity = {}
    for method in METHODS:
        hits = {k: 0 for k in KS}
        reciprocal = 0.0
        misses = []
        for q in in_scope:
            chunks, best = index.search([q["question"]], method=method, top_k=20)
            similarity[q["id"]] = best
            pages = ranked_pages(chunks)
            rank = pages.index(q["gold_url"]) + 1 if q["gold_url"] in pages else None
            for k in KS:
                if rank is not None and rank <= k:
                    hits[k] += 1
            if rank:
                reciprocal += 1 / rank
            if rank is None or rank > 5:
                misses.append({"id": q["id"], "question": q["question"], "gold": q["gold_title"],
                               "top3": [c["title"] for c in chunks[:3]]})
        results["methods"][method] = {
            "hit": {str(k): hits[k] / len(in_scope) for k in KS},
            "mrr": reciprocal / len(in_scope),
        }
        results["misses"][method] = misses
        print(f"{method:10s}", "  ".join(f"hit@{k} {hits[k] / len(in_scope):.3f}" for k in KS),
              f" MRR {reciprocal / len(in_scope):.3f}")

    for q in out_scope:
        similarity[q["id"]] = index.search([q["question"]], method="embedding", top_k=1)[1]

    in_scores = sorted(similarity[q["id"]] for q in in_scope)
    out_scores = sorted(similarity[q["id"]] for q in out_scope)
    print(f"\nbest similarity, in scope : min {in_scores[0]:.3f}  median {in_scores[len(in_scores)//2]:.3f}")
    print(f"best similarity, off topic: median {out_scores[len(out_scores)//2]:.3f}  max {out_scores[-1]:.3f}")

    sweep = []
    print("\ncutoff  answered(in scope)  declined(off topic)")
    for step in range(50, 86, 1):
        t = step / 100
        answered = sum(s >= t for s in in_scores) / len(in_scores)
        declined = sum(s < t for s in out_scores) / len(out_scores)
        sweep.append({"cutoff": t, "in_scope_answered": answered, "off_topic_declined": declined})
        if step % 2 == 1 or step == 65:
            print(f"{t:.2f}    {answered:6.1%}              {declined:6.1%}")
    results["cutoff_sweep"] = sweep
    results["similarity"] = similarity
    OUT.write_text(json.dumps(results, indent=1), encoding="utf-8")
    print(f"\nsaved {OUT}")


if __name__ == "__main__":
    main()
