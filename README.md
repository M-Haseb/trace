# Trace

Trace answers general health questions. It reads only from [MedlinePlus](https://medlineplus.gov/) health pages. Each sentence in an answer shows which passage it came from. You can open that passage and check it yourself. If the pages do not cover your question, Trace tells you.

**[Try it here](https://trace-frontend-zeta.vercel.app)**

This is a learning project. It is not medical advice. The health information comes from MedlinePlus.gov, run by the U.S. National Library of Medicine. They are not connected to this project and have not approved it.

![Home page](docs/home.jpg)

![An answer with its source](docs/answer.jpg)

## How it works

1. I took 1,017 health topics from MedlinePlus and cut them into 2,871 short passages.
2. When you ask a question, it searches in two ways. One looks for the same words. The other looks for the same meaning. The two result lists are then combined.
3. If nothing matches well enough, it stops and says the question is not covered.
4. If there is a good match, a language model writes a short answer from those passages.
5. The server removes any sentence that has no source.
6. If a question sounds like an emergency, it asks you to get help instead of answering.

## Tools used

| Part | Tool |
|---|---|
| Server | Python and FastAPI |
| Search by words | BM25 |
| Search by meaning | bge-small-en-v1.5 and FAISS |
| Language model | gpt-oss-20b on Groq |
| Website | HTML, CSS and JavaScript |

All of them can be used for free.

## Test results

I tested it with 120 health questions. A language model wrote each question from one MedlinePlus page, so the correct page is known. I also wrote 30 questions that have nothing to do with the pages.

### Did search find the correct page?

| Search type | First result | Top 3 | Top 5 |
|---|---|---|---|
| Words only | 80.8% | 93.3% | 94.2% |
| Meaning only | 90.8% | 95.8% | 97.5% |
| Both together | 90.8% | 95.8% | 99.2% |

### How good were the answers?

I changed the instructions given to the model once and ran the test again.

| | Before | After |
|---|---|---|
| Health questions answered (out of 120) | 117 | 117 |
| Answers that used the correct page | 112 | 112 |
| Unrelated questions refused (out of 30) | 28 | 30 |
| Answers where every sentence was supported | 68% (81 of 119) | 74% (87 of 117) |
| Sentences that were supported | 79% (187 of 236) | 84% (203 of 243) |

A second model (qwen3.8-27b) did the checking. It compared each sentence with the passage given as its source.

![Test results page](docs/evaluation.jpg)

### Read these numbers with care

- Many test questions use the same words as the page title. Real questions will be harder.
- The rise from 68% to 74% is small and could be luck (McNemar test, p = 0.21).
- No person has checked the work of the second model.
- I used the same questions to adjust the system and to test it.
- Using both searches only helped in the top 5.

## Limits

- It only knows English MedlinePlus pages from the day they were downloaded.
- About 1 in 4 answers has a sentence that says a bit more than the source does. Please check the source.
- It can miss an emergency.
- The free language model has a daily limit of about 120 answers.

## Run it on your computer

Follow the steps in the [server guide](backend/README.md). The website is explained in the [website guide](frontend/README.md).
