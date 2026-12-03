"""Keyword ranking (BM25) and rank fusion. Standard library only."""
import math
import re
from collections import Counter, defaultdict

STOPWORDS = frozenset(
    """a an and are as at be by can do does for from get has have how i if in is it its
    me my of on or should that the their there they this to was what when where which
    who why will with you your""".split()
)


def tokenize(text):
    tokens = []
    for word in re.findall(r"[a-z0-9]+", text.lower()):
        if word in STOPWORDS:
            continue
        # Very light plural handling: "symptoms" and "symptom" should match.
        if len(word) > 3 and word.endswith("s") and not word.endswith("ss"):
            word = word[:-1]
        tokens.append(word)
    return tokens


class BM25:
    def __init__(self, documents, k1=1.5, b=0.75):
        self.k1, self.b = k1, b
        self.postings = defaultdict(list)
        self.lengths = []
        for index, document in enumerate(documents):
            counts = Counter(tokenize(document))
            self.lengths.append(sum(counts.values()))
            for term, count in counts.items():
                self.postings[term].append((index, count))
        self.size = len(self.lengths)
        self.average = (sum(self.lengths) / self.size) if self.size else 0.0

    def search(self, query, limit=20):
        scores = defaultdict(float)
        for term in set(tokenize(query)):
            posting = self.postings.get(term)
            if not posting:
                continue
            idf = math.log(1 + (self.size - len(posting) + 0.5) / (len(posting) + 0.5))
            for index, count in posting:
                norm = 1 - self.b + self.b * self.lengths[index] / (self.average or 1)
                scores[index] += idf * count * (self.k1 + 1) / (count + self.k1 * norm)
        ranked = sorted(scores.items(), key=lambda item: (-item[1], item[0]))
        return [index for index, _ in ranked[:limit]]


def reciprocal_rank_fusion(rankings, k=60):
    """Combine several ranked lists of ids into one."""
    scores = defaultdict(float)
    for ranking in rankings:
        for position, item in enumerate(ranking):
            scores[item] += 1.0 / (k + position + 1)
    return [item for item, _ in sorted(scores.items(), key=lambda p: (-p[1], p[0]))]


def limit_per_page(ids, chunks, top_k, per_page):
    """Take the best ids while letting no single page crowd out the others."""
    seen = Counter()
    picked = []
    for index in ids:
        url = chunks[index]["url"]
        if seen[url] >= per_page:
            continue
        seen[url] += 1
        picked.append(index)
        if len(picked) == top_k:
            break
    return picked
