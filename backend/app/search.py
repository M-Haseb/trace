"""The search index: keyword, embedding and hybrid retrieval over the chunks."""
import json
import tempfile

from . import config
from .chunking import search_text
from .ranking import BM25, limit_per_page, reciprocal_rank_fusion

METHODS = ("keyword", "embedding", "hybrid")
CANDIDATES = 30
MODEL_FILE = "model_optimized.onnx"


def load_embedder():
    from fastembed import TextEmbedding

    if (config.MODEL_DIR / MODEL_FILE).exists():
        # A model packed into the project at build time. Nothing is downloaded and
        # nothing is written next to it, which suits hosts with a read-only disk.
        return TextEmbedding(
            model_name=config.EMBED_MODEL,
            cache_dir=tempfile.gettempdir(),
            specific_model_path=str(config.MODEL_DIR),
            threads=1,
        )
    return TextEmbedding(
        model_name=config.EMBED_MODEL, cache_dir=str(config.MODEL_CACHE), threads=1
    )


def normalise(vectors):
    import numpy as np

    matrix = np.asarray(list(vectors), dtype="float32")
    matrix /= np.clip(np.linalg.norm(matrix, axis=1, keepdims=True), 1e-12, None)
    return matrix


class SearchIndex:
    def __init__(self, chunks, vectors, embedder):
        self.chunks = chunks
        self.vectors = vectors  # a FAISS inner-product index over unit vectors
        self.embedder = embedder
        self.bm25 = BM25([search_text(c) for c in chunks])

    @classmethod
    def load(cls, directory=config.INDEX_DIR):
        import faiss

        chunks = json.loads((directory / "chunks.json").read_text(encoding="utf-8"))
        # Read through Python so that non-ASCII Windows paths also work.
        import numpy as np

        raw = np.frombuffer((directory / "vectors.faiss").read_bytes(), dtype="uint8")
        vectors = faiss.deserialize_index(raw)
        if vectors.ntotal != len(chunks):
            raise RuntimeError("The index is out of date. Run scripts/build_index.py again.")
        return cls(chunks, vectors, load_embedder())

    def _semantic(self, query):
        vector = normalise(self.embedder.query_embed([query]))
        scores, ids = self.vectors.search(vector, CANDIDATES)
        ranked = [int(i) for i in ids[0] if i >= 0]
        best = float(scores[0][0]) if ranked else 0.0
        return ranked, best

    def search(self, queries, method=config.SEARCH_METHOD, top_k=config.TOP_K):
        """Return (chunks, best_similarity) for one or more phrasings of a question."""
        if method not in METHODS:
            raise ValueError(f"Unknown search method: {method}")
        rankings, best = [], 0.0
        for query in queries:
            # The similarity score is always computed: it drives "not covered".
            semantic, score = self._semantic(query)
            best = max(best, score)
            if method in ("embedding", "hybrid"):
                rankings.append(semantic)
            if method in ("keyword", "hybrid"):
                rankings.append(self.bm25.search(query, CANDIDATES))
        fused = reciprocal_rank_fusion(rankings)
        ids = limit_per_page(fused, self.chunks, top_k, config.MAX_CHUNKS_PER_PAGE)
        return [self.chunks[i] for i in ids], best
