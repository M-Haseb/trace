/*
 * Trace — front-end configuration.
 * This is the only file you need to edit to point the site at a backend
 * or to replace the sample evaluation numbers with real results.
 */
window.TRACE_CONFIG = {
  /* Product name used in the header, page titles and footer. */
  APP_NAME: "Trace",

  /* Base URL of the FastAPI service, with no trailing slash.
     Example: "https://trace-api.onrender.com" */
  API_BASE_URL: /^(localhost|127\.0\.0\.1)?$/.test(window.location.hostname)
    ? "http://localhost:8000"                  // running on your own computer
    : "https://server-address-not-set.invalid", // put the live server address here

  /* true  = answers come from mock.js, no server needed.
     false = answers come from API_BASE_URL. Adding ?mock to the address forces mock mode. */
  USE_MOCK: false,

  /* Longest question the input accepts, in characters. */
  MAX_QUESTION_LENGTH: 500,

  /* How many previous messages (user + assistant) are sent as history. */
  HISTORY_MESSAGES: 6,

  /* Timeouts, in milliseconds. */
  HEALTH_TIMEOUT_MS: 4000,     // a health check slower than this means the server is asleep
  WAKE_LIMIT_MS: 120000,       // give up waking the server after this long
  ASK_TIMEOUT_MS: 90000,       // give up on a single /api/ask request after this long

  /* Optional links shown in the footer. Leave empty to hide them. */
  AUTHOR_NAME: "",
  AUTHOR_URL: "",              // must start with https://
  SOURCE_CODE_URL: "https://github.com/M-Haseb/trace",  // must start with https://

  /*
   * Evaluation results. Every number on the Evaluation page is read from here.
   * Source: backend/eval (run 2026-12-03). Add a `judge` block (counts comparing
   * the automated judge with human labels) once a person has labeled answers.
   */
  EVALUATION: {
    sample: false,
    updated: "2026-12-03",
    questionCount: 120,
    questionNote: "A language model wrote one question for each of 120 randomly sampled MedlinePlus pages. The wording often reuses the page title, so search is easier here than with real users. 30 off-topic questions were written by hand; all 30 were declined. The cutoff and prompt were adjusted using these same questions.",

    retrieval: {
      ks: [1, 3, 5],
      methods: [
        { id: "keyword",   name: "Keyword",   detail: "BM25 over passage text",                        hit: { 1: 0.808, 3: 0.933, 5: 0.942 } },
        { id: "embedding", name: "Embedding", detail: "bge-small-en-v1.5 + FAISS, cosine similarity",  hit: { 1: 0.908, 3: 0.958, 5: 0.975 } },
        { id: "hybrid",    name: "Hybrid",    detail: "Keyword and embedding results fused by rank",   hit: { 1: 0.908, 3: 0.958, 5: 0.992 } }
      ]
    },

    /* How often each answer is backed by the passages it cites, judged by
       qwen3.8-27b. Counts, not percentages. 117 of the 120 questions were answered. */
    support: {
      answers: 117,
      supported: 87,
      partial: 30,
      unsupported: 0
    }
  }
};
