"""Settings, read from the environment (and an optional .env file)."""
import os
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def load_dotenv(path=ROOT / ".env"):
    """Minimal .env reader. Real environment variables take priority."""
    if not path.exists():
        return
    for line in path.read_text(encoding="utf-8-sig").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        os.environ.setdefault(key.strip(), value.strip().strip("\"'"))


load_dotenv()

GROQ_API_KEY = os.environ.get("GROQ_API_KEY", "")
GROQ_MODEL = os.environ.get("GROQ_MODEL", "openai/gpt-oss-20b")
GROQ_URL = "https://api.groq.com/openai/v1/chat/completions"

EMBED_MODEL = os.environ.get("EMBED_MODEL", "BAAI/bge-small-en-v1.5")
MODEL_CACHE = ROOT / ".model_cache"
MODEL_DIR = ROOT / "model"  # filled by scripts/fetch_model.py --bundle when hosting
INDEX_DIR = ROOT / "data" / "index"
RAW_DIR = ROOT / "data" / "raw"

# Comma-separated list of sites allowed to call this API.
ALLOWED_ORIGINS = [
    o.strip().rstrip("/")
    for o in os.environ.get(
        "ALLOWED_ORIGINS",
        "http://localhost:5517,http://127.0.0.1:5517",
    ).split(",")
    if o.strip()
]

# Retrieval. MIN_SIMILARITY was tuned on eval/questions.json (120 in-scope, 30 off-topic):
# at 0.70 every in-scope question is answered and ~90% of off-topic ones are declined
# before the model is called. The in-scope questions were written from the pages, so
# real users' vaguer questions will score lower; the model's own "covered" check is the
# second filter. See eval/results_retrieval.json for the whole sweep.
SEARCH_METHOD = os.environ.get("SEARCH_METHOD", "hybrid")
TOP_K = int(os.environ.get("TOP_K", "4"))
MIN_SIMILARITY = float(os.environ.get("MIN_SIMILARITY", "0.70"))
MAX_CHUNKS_PER_PAGE = 2

# Limits.
MAX_QUESTION_LENGTH = 500
MAX_HISTORY_MESSAGES = 6
MAX_HISTORY_CHARS = 600
CLIENT_LIMIT_PER_MINUTE = int(os.environ.get("CLIENT_LIMIT_PER_MINUTE", "5"))
GLOBAL_LIMIT_PER_MINUTE = int(os.environ.get("GLOBAL_LIMIT_PER_MINUTE", "20"))
