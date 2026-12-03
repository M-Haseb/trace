"""Download the embedding model ahead of time, so the server starts faster.

With --bundle the model files are also copied into backend/model as ordinary
files. Hosts such as Vercel pack that folder with the app.
"""
import os
import shutil
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app import config  # noqa: E402
from app.search import MODEL_FILE, load_embedder  # noqa: E402

bundle = "--bundle" in sys.argv

if bundle and os.environ.get("VERCEL"):
    # Download outside the project, so the model is not packed twice.
    config.MODEL_CACHE = Path(tempfile.mkdtemp())

list(load_embedder().query_embed(["warm up"]))

if bundle and not (config.MODEL_DIR / MODEL_FILE).exists():
    found = sorted(config.MODEL_CACHE.rglob(MODEL_FILE))
    if not found:
        sys.exit("The downloaded model files were not found.")
    config.MODEL_DIR.mkdir(exist_ok=True)
    for item in found[0].parent.iterdir():
        if item.is_file():  # follows links, so real file contents are copied
            shutil.copyfile(item, config.MODEL_DIR / item.name)
    list(load_embedder().query_embed(["warm up"]))  # check the copy loads
    print("Model copied into the project.")

print("Embedding model ready.")
