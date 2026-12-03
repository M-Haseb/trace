"""Build the search index from the MedlinePlus health topic XML.

    python scripts/build_index.py --download      # fetch the latest file, then build
    python scripts/build_index.py path/to/mplus_topics.xml
"""
import argparse
import http.client
import io
import json
import re
import sys
import time
import urllib.request
import zipfile
from pathlib import Path
from urllib.parse import urljoin

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app import config  # noqa: E402
from app.chunking import build_chunks, search_text  # noqa: E402

LISTING = "https://medlineplus.gov/xml.html"


def fetch(url, attempts=5):
    request = urllib.request.Request(url, headers={"User-Agent": "trace-index-builder"})
    for attempt in range(1, attempts + 1):
        try:
            with urllib.request.urlopen(request, timeout=120) as response:
                return response.read()
        except (OSError, http.client.HTTPException) as error:
            if attempt == attempts:
                raise
            print(f"Download interrupted ({type(error).__name__}), retrying...")
            time.sleep(3 * attempt)


def download():
    """Download the newest compressed topic file and return the XML path."""
    page = fetch(LISTING).decode("utf-8", "replace")
    links = re.findall(r'href="([^"]*mplus_topics_compressed_[\d-]+\.zip)"', page)
    if not links:
        raise SystemExit(f"No download link found. Get the file manually from {LISTING}")
    newest = max(links, key=lambda link: link.rsplit("_", 1)[-1])
    archive = zipfile.ZipFile(io.BytesIO(fetch(urljoin(LISTING, newest))))
    name = next((n for n in archive.namelist() if n.endswith(".xml")), None)
    if not name:
        raise SystemExit("The archive holds no XML file.")
    config.RAW_DIR.mkdir(parents=True, exist_ok=True)
    # Use only the base name, so an archive entry cannot write elsewhere.
    target = config.RAW_DIR / Path(name).name
    target.write_bytes(archive.read(name))
    print(f"Saved {target}")
    return target


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("xml", nargs="?", help="path to a health topic XML file")
    parser.add_argument("--download", action="store_true")
    args = parser.parse_args()
    if bool(args.xml) == args.download:
        parser.error("give either an XML path or --download")
    source = download() if args.download else Path(args.xml)

    chunks = build_chunks(str(source))
    if not chunks:
        raise SystemExit("No English health topics found in that file.")
    pages = len({c["url"] for c in chunks})
    print(f"{pages} topics, {len(chunks)} passages. Embedding (this can take a while)...")

    import faiss

    from app.search import load_embedder, normalise

    embedder = load_embedder()
    vectors = normalise(embedder.embed([search_text(c) for c in chunks], batch_size=32))
    index = faiss.IndexFlatIP(vectors.shape[1])
    index.add(vectors)

    config.INDEX_DIR.mkdir(parents=True, exist_ok=True)
    (config.INDEX_DIR / "chunks.json").write_text(
        json.dumps(chunks, ensure_ascii=False), encoding="utf-8"
    )
    (config.INDEX_DIR / "vectors.faiss").write_bytes(faiss.serialize_index(index).tobytes())
    (config.INDEX_DIR / "meta.json").write_text(
        json.dumps(
            {
                "source_file": source.name,
                "model": config.EMBED_MODEL,
                "topics": pages,
                "passages": len(chunks),
            },
            indent=2,
        ),
        encoding="utf-8",
    )
    print(f"Index written to {config.INDEX_DIR}")


if __name__ == "__main__":
    main()
