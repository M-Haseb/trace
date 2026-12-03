"""Download the embedding model ahead of time, so the server starts faster."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.search import load_embedder  # noqa: E402

list(load_embedder().query_embed(["warm up"]))
print("Embedding model ready.")
