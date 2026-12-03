"""Turn the MedlinePlus health topic XML into short passages.

Each <health-topic> element has `title`, `url` and `language` attributes, optional
<also-called> children, and a <full-summary> child holding escaped HTML.
"""
import re
import xml.etree.ElementTree as ET
from html.parser import HTMLParser

MAX_CHARS = 900
MIN_CHARS = 200

BLOCK_TAGS = {"p", "li", "h1", "h2", "h3", "h4", "ul", "ol", "br", "div"}


class _Blocks(HTMLParser):
    """Collect the text of an HTML fragment as a list of blocks."""

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.blocks = []
        self._buf = []
        self._tag = None

    def _flush(self):
        text = re.sub(r"\s+", " ", "".join(self._buf)).strip()
        self._buf = []
        if not text:
            return
        # List items and headings often lack punctuation; add it so that
        # joined blocks still read as separate sentences.
        if self._tag in ("li", "h1", "h2", "h3", "h4") and text[-1] not in ".:?!;":
            text += ":" if self._tag != "li" else "."
        self.blocks.append(text)

    def handle_starttag(self, tag, attrs):
        if tag in BLOCK_TAGS:
            self._flush()
            self._tag = tag

    def handle_endtag(self, tag):
        if tag in BLOCK_TAGS:
            self._flush()
            self._tag = None

    def handle_data(self, data):
        self._buf.append(data)

    def close(self):
        super().close()
        self._flush()


def html_to_blocks(html):
    parser = _Blocks()
    parser.feed(html or "")
    parser.close()
    return parser.blocks


def split_long(block, max_chars=MAX_CHARS):
    """Split an over-long block at sentence ends, then at spaces if needed."""
    pieces = []
    for sentence in re.split(r"(?<=[.!?])\s+", block):
        while len(sentence) > max_chars:
            cut = sentence.rfind(" ", 0, max_chars)
            cut = cut if cut > 0 else max_chars
            pieces.append(sentence[:cut])
            sentence = sentence[cut:].strip()
        if sentence:
            pieces.append(sentence)
    return _pack(pieces, max_chars)


def _pack(pieces, max_chars):
    out, current = [], ""
    for piece in pieces:
        if current and len(current) + 1 + len(piece) > max_chars:
            out.append(current)
            current = piece
        else:
            current = f"{current} {piece}" if current else piece
    if current:
        out.append(current)
    return out


def chunk_blocks(blocks, max_chars=MAX_CHARS, min_chars=MIN_CHARS):
    pieces = []
    for block in blocks:
        pieces.extend(split_long(block, max_chars) if len(block) > max_chars else [block])
    chunks = _pack(pieces, max_chars)
    # Fold a very short tail into the previous chunk.
    if len(chunks) > 1 and len(chunks[-1]) < min_chars:
        tail = chunks.pop()
        chunks[-1] = f"{chunks[-1]} {tail}"
    return chunks


def parse_topics(source):
    """Yield English health topics from a file path or file object."""
    for _, element in ET.iterparse(source, events=("end",)):
        if element.tag != "health-topic":
            continue
        # Related-topic references reuse other tag names, so only real topics
        # (which have a summary) are kept.
        summary = element.find("full-summary")
        if element.get("language") == "English" and summary is not None:
            yield {
                "title": (element.get("title") or "").strip(),
                "url": (element.get("url") or "").strip(),
                "also_called": [
                    a.text.strip() for a in element.findall("also-called") if a.text
                ],
                "summary": summary.text or "",
            }
        element.clear()


def build_chunks(source):
    chunks = []
    for topic in parse_topics(source):
        if not topic["title"] or not topic["url"].startswith("https://"):
            continue
        for passage in chunk_blocks(html_to_blocks(topic["summary"])):
            chunks.append(
                {
                    "title": topic["title"],
                    "url": topic["url"],
                    "also_called": topic["also_called"],
                    "passage": passage,
                }
            )
    return chunks


def search_text(chunk):
    """The text that is indexed: title and alternative names help matching."""
    names = ", ".join([chunk["title"], *chunk.get("also_called", [])])
    return f"{names}. {chunk['passage']}"
