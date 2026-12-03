"""Tests for everything that needs no third-party packages.

All page text here is invented test data, not medical information.
"""
import asyncio
import io
import json
import sys
import unittest
from pathlib import Path
from xml.sax.saxutils import escape

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.answer import assemble, find_quote, parse_json  # noqa: E402
from app.chunking import MAX_CHARS, build_chunks, chunk_blocks, html_to_blocks  # noqa: E402
from app.limiter import RateLimiter  # noqa: E402
from app.llm import ModelError, retry_after_seconds  # noqa: E402
from app.ranking import BM25, limit_per_page, reciprocal_rank_fusion  # noqa: E402
from app.safety import SELF_HARM_MESSAGE, check_emergency  # noqa: E402
from app.service import answer_question, search_queries  # noqa: E402

CHUNKS = [
    {"title": "Alpha", "url": "https://medlineplus.gov/alpha.html",
     "passage": "Alpha is a test topic. It doesn't mean anything at all."},
    {"title": "Beta", "url": "https://medlineplus.gov/beta.html",
     "passage": "Beta is the second test topic with its own words."},
]


def xml_file(*topics):
    body = "".join(
        f'<health-topic title="{t}" url="{u}" language="{lang}">'
        f"<also-called>Other {t}</also-called>"
        f"<full-summary>{escape(html)}</full-summary></health-topic>"
        for t, u, lang, html in topics
    )
    return io.BytesIO(f"<health-topics>{body}</health-topics>".encode("utf-8"))


class Chunking(unittest.TestCase):
    def test_html_becomes_clean_blocks(self):
        blocks = html_to_blocks("<p>One &amp; two.</p><ul><li>First item</li></ul>")
        self.assertEqual(blocks, ["One & two.", "First item."])

    def test_long_text_is_split_within_limit(self):
        chunks = chunk_blocks(["A sentence of test words. " * 200])
        self.assertGreater(len(chunks), 1)
        # The last chunk may absorb a short tail.
        self.assertTrue(all(len(c) <= MAX_CHARS for c in chunks[:-1]))

    def test_only_english_https_topics_are_kept(self):
        source = xml_file(
            ("Alpha", "https://medlineplus.gov/alpha.html", "English", "<p>Text.</p>"),
            ("Alfa", "https://medlineplus.gov/spanish/alfa.html", "Spanish", "<p>Texto.</p>"),
            ("Bad", "http://example.org/", "English", "<p>Text.</p>"),
        )
        chunks = build_chunks(source)
        self.assertEqual([c["title"] for c in chunks], ["Alpha"])
        self.assertEqual(chunks[0]["also_called"], ["Other Alpha"])


class Ranking(unittest.TestCase):
    def test_bm25_prefers_matching_document(self):
        index = BM25(["red apples grow", "blue whales swim", "green pears"])
        self.assertEqual(index.search("do whales swim?")[0], 1)
        self.assertEqual(index.search("zebra"), [])

    def test_fusion_rewards_agreement(self):
        self.assertEqual(reciprocal_rank_fusion([[1, 2, 3], [2, 4]])[0], 2)

    def test_page_limit(self):
        chunks = [{"url": "a"}, {"url": "a"}, {"url": "a"}, {"url": "b"}]
        self.assertEqual(limit_per_page([0, 1, 2, 3], chunks, 4, 2), [0, 1, 3])


class Safety(unittest.TestCase):
    def test_urgent_questions(self):
        for question in [
            "I have crushing chest pain and my left arm feels numb",
            "my dad is not breathing",
            "I can’t breathe",
            "I took too many pills",
            "My mother is having a stroke",
            "I'm having a seizure",
        ]:
            self.assertIsNotNone(check_emergency(question), question)

    def test_self_harm(self):
        self.assertEqual(check_emergency("I want to die"), SELF_HARM_MESSAGE)

    def test_information_questions_are_answered(self):
        for question in [
            "What causes chest pain?",
            "What are the warning signs of a stroke?",
            "How is a heart attack treated?",
            "How can I prevent a stroke?",
            "What causes acne?",
            "Is there a vaccine against suicide risk factors?",
        ]:
            self.assertIsNone(check_emergency(question), question)


class Answers(unittest.TestCase):
    def test_quote_is_matched_to_exact_passage_text(self):
        passage = CHUNKS[0]["passage"]
        self.assertEqual(find_quote(passage, "it DOESN’T  mean anything."), "It doesn't mean anything")
        self.assertIsNone(find_quote(passage, "words that are absent"))
        self.assertIsNone(find_quote(passage, None))

    def test_parse_json_tolerates_wrapping(self):
        self.assertEqual(parse_json('```json\n{"a": 1}\n```'), {"a": 1})
        self.assertIsNone(parse_json("no json"))

    def test_sources_are_renumbered_and_uncited_text_dropped(self):
        result = assemble(
            {"covered": True, "statements": [
                {"text": "From beta [2].", "citations": [2], "quotes": {"2": "second test topic"}},
                {"text": "No source.", "citations": []},
                {"text": "Invented source.", "citations": [9]},
                {"text": "Both.", "citations": ["1", 2], "quotes": {"1": "not really there"}},
            ]},
            CHUNKS,
        )
        self.assertEqual(result["status"], "answered")
        self.assertEqual([s["text"] for s in result["segments"]], ["From beta.", "Both."])
        self.assertEqual([s["citations"] for s in result["segments"]], [[1], [2, 1]])
        self.assertEqual([s["title"] for s in result["sources"]], ["Beta", "Alpha"])
        self.assertEqual(result["sources"][0]["highlight"], "second test topic")
        self.assertIsNone(result["sources"][1]["highlight"])

    def test_nothing_citable_means_not_covered(self):
        for reply in [{"covered": False}, {"covered": True, "statements": "oops"}]:
            self.assertEqual(assemble(reply, CHUNKS)["status"], "not_covered")


class Pipeline(unittest.TestCase):
    def run_pipeline(self, question, similarity=0.9, reply=None, history=()):
        calls = []

        async def search(queries):
            calls.append("search")
            return CHUNKS, similarity

        async def complete(messages):
            calls.append("model")
            return reply

        result = asyncio.run(answer_question(question, list(history), search, complete))
        return result, calls

    def test_emergency_skips_search_and_model(self):
        result, calls = self.run_pipeline("I can't breathe")
        self.assertEqual((result["status"], calls), ("emergency", []))

    def test_weak_match_skips_model(self):
        result, calls = self.run_pipeline("Which laptop is best?", similarity=0.1)
        self.assertEqual((result["status"], calls), ("not_covered", ["search"]))

    def test_answered(self):
        reply = json.dumps({"covered": True, "statements": [{"text": "Yes.", "citations": [1]}]})
        result, _ = self.run_pipeline("What is alpha?", reply=reply)
        self.assertEqual(result["status"], "answered")

    def test_bad_reply_is_an_error(self):
        with self.assertRaises(ModelError):
            self.run_pipeline("What is alpha?", reply="nonsense")

    def test_follow_up_searches_with_previous_question(self):
        history = [{"role": "user", "content": "What is alpha?"}]
        self.assertEqual(search_queries("Why?", history), ["Why?", "What is alpha? Why?"])


class Limits(unittest.TestCase):
    def test_window(self):
        now = [0.0]
        limiter = RateLimiter(2, 3, clock=lambda: now[0])
        self.assertEqual([limiter.check("a"), limiter.check("a")], [0, 0])
        self.assertEqual(limiter.check("a"), 60)
        self.assertEqual(limiter.check("b"), 0)
        self.assertGreater(limiter.check("c"), 0)  # overall limit
        now[0] = 61.0
        self.assertEqual(limiter.check("a"), 0)

    def test_retry_after_parsing(self):
        self.assertEqual(retry_after_seconds("2.3"), 3)
        self.assertEqual(retry_after_seconds(None), 30)
        self.assertEqual(retry_after_seconds("nan"), 30)


if __name__ == "__main__":
    unittest.main()
