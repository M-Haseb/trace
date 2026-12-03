/*
 * Trace — mock backend.
 * Used when TRACE_CONFIG.USE_MOCK is true. It imitates the FastAPI contract
 * (GET /api/health, POST /api/ask) so the site works from a plain file.
 *
 * Everything here is SAMPLE TEXT written to exercise the interface.
 * It is not medical information and must not be read as such.
 *
 * Preview any state with ?state=<id>, for example index.html?state=emergency
 */
(function () {
  "use strict";

  var STATES = [
    { id: "answered",      label: "Answered",             question: "What causes acne?" },
    { id: "history",       label: "Follow-up history",    question: "What causes acne?", followUp: "How is it treated?" },
    { id: "long",          label: "Long answer",          question: "How is high blood pressure treated, and what should I know about medicines, side effects, checking it at home and what I eat?" },
    { id: "searching",     label: "Searching",            question: "How is high blood pressure treated?" },
    { id: "waking",        label: "Server waking up",     question: "What are the early signs of type 2 diabetes?" },
    { id: "not_covered",   label: "Not covered",          question: "Which laptop is best for a medical student?" },
    { id: "emergency",     label: "Emergency",            question: "I have crushing chest pain and my left arm feels numb" },
    { id: "rate_limited",  label: "Rate limit reached",   question: "What causes acne?" },
    { id: "server_error",  label: "Server error",         question: "What causes acne?" },
    { id: "network_error", label: "Network error",        question: "What causes acne?" },
    { id: "empty_input",   label: "Empty input",          question: "" },
    { id: "long_input",    label: "Very long input",      question: "" }
  ];

  var params = new URLSearchParams(window.location.search);
  var requested = params.get("state");
  var forced = STATES.some(function (s) { return s.id === requested; }) ? requested : null;
  var loadedAt = Date.now();
  var forcedAskUsed = false;

  /* ---------- sample content ---------- */

  var ACNE = {
    keywords: ["acne", "pimple", "zit", "blackhead", "whitehead", "breakout"],
    answer: {
      segments: [
        { text: "Acne happens when hair follicles under the skin become clogged with oil and dead skin cells.", citations: [1] },
        { text: "The clogged pores can turn into whiteheads, blackheads or pimples, most often on the face, chest, back and shoulders.", citations: [1] },
        { text: "Hormone changes during puberty make the skin's oil glands more active, which is one reason acne is common in teenagers.", citations: [1, 2] },
        { text: "Some medicines and a family history of acne can also play a part.", citations: [1] }
      ],
      sources: [
        {
          id: 1, title: "Acne", url: "https://medlineplus.gov/acne.html",
          passage: "Sample passage. Acne is a common skin condition. It happens when hair follicles under the skin become clogged with oil and dead skin cells. Plugged pores can show up as whiteheads, blackheads or pimples, usually on the face, chest, back and shoulders. Changing hormones, some medicines and family history can all play a role.",
          highlight: "hair follicles under the skin become clogged with oil and dead skin cells"
        },
        {
          id: 2, title: "Puberty", url: "https://medlineplus.gov/puberty.html",
          passage: "Sample passage. Puberty is the time when a child's body grows into an adult's. The body makes more sex hormones, which bring physical changes. These hormones can also make the skin's oil glands more active.",
          highlight: "make the skin's oil glands more active"
        }
      ]
    },
    followUpKeywords: ["treat", "cure", "get rid", "medicine", "help", "clear"],
    followUp: {
      segments: [
        { text: "Treatment depends on how severe the acne is.", citations: [1] },
        { text: "Mild acne is often treated with creams or gels that you can buy without a prescription.", citations: [1] },
        { text: "For more serious acne, a health care provider may prescribe medicine that goes on the skin or is taken by mouth.", citations: [1] },
        { text: "Washing gently and not squeezing pimples can help keep acne from getting worse.", citations: [2] }
      ],
      sources: [
        {
          id: 1, title: "Acne", url: "https://medlineplus.gov/acne.html",
          passage: "Sample passage. Treatment depends on how severe the acne is. Mild acne is often treated with creams or gels sold without a prescription. If acne is more serious, a health care provider may prescribe medicines that go on the skin or are taken by mouth.",
          highlight: "Treatment depends on how severe the acne is"
        },
        {
          id: 2, title: "Acne", url: "https://medlineplus.gov/acne.html",
          passage: "Sample passage. To help keep acne from getting worse, wash your skin gently, avoid scrubbing, and don't pick at or squeeze pimples.",
          highlight: "don't pick at or squeeze pimples"
        }
      ]
    }
  };

  var BLOOD_PRESSURE = {
    keywords: ["blood pressure", "hypertension"],
    answer: {
      segments: [
        { text: "Treatment usually starts with changes to daily habits.", citations: [1] },
        { text: "These include eating a heart-healthy diet with less salt, being physically active, staying at a healthy weight, limiting alcohol and not smoking.", citations: [1] },
        { text: "If habits alone don't lower blood pressure enough, a provider may also prescribe medicine.", citations: [1, 2] },
        { text: "There are several kinds of blood pressure medicine, and some people need more than one.", citations: [2] }
      ],
      sources: [
        {
          id: 1, title: "High Blood Pressure", url: "https://medlineplus.gov/highbloodpressure.html",
          passage: "Sample passage. Treatment often starts with heart-healthy lifestyle changes: eating less salt, being physically active, staying at a healthy weight, limiting alcohol and not smoking. If these changes are not enough, your provider may also prescribe medicine.",
          highlight: "heart-healthy lifestyle changes"
        },
        {
          id: 2, title: "Blood Pressure Medicines", url: "https://medlineplus.gov/bloodpressuremedicines.html",
          passage: "Sample passage. There are several types of medicines that lower blood pressure. They work in different ways, and some people need to take two or more of them.",
          highlight: "some people need to take two or more of them"
        }
      ]
    }
  };

  var DIABETES = {
    keywords: ["diabetes", "blood sugar", "glucose", "prediabetes"],
    answer: {
      segments: [
        { text: "Many people with type 2 diabetes have no symptoms at first.", citations: [1] },
        { text: "When symptoms do appear, they can include feeling very thirsty, urinating often, feeling tired, blurred vision and sores that heal slowly.", citations: [1] },
        { text: "Because early signs are easy to miss, blood tests are used to find diabetes and prediabetes.", citations: [1, 2] }
      ],
      sources: [
        {
          id: 1, title: "Diabetes Type 2", url: "https://medlineplus.gov/diabetestype2.html",
          passage: "Sample passage. Many people have no symptoms at first. Symptoms can include increased thirst, frequent urination, tiredness, blurred vision and sores that are slow to heal. A blood test can show whether you have diabetes.",
          highlight: "Many people have no symptoms at first"
        },
        {
          id: 2, title: "Prediabetes", url: "https://medlineplus.gov/prediabetes.html",
          passage: "Sample passage. Prediabetes means your blood sugar is higher than normal but not high enough to be called diabetes. It usually has no symptoms, so a blood test is the way to find it.",
          highlight: "a blood test is the way to find it"
        }
      ]
    }
  };

  var LONG = {
    segments: [
      { text: "This is a deliberately long sample answer, used to check how the layout handles many statements and sources.", citations: [1] },
      { text: "Treatment for high blood pressure usually begins with changes to daily habits such as eating less salt, moving more, staying at a healthy weight, limiting alcohol and not smoking.", citations: [1, 4] },
      { text: "An eating plan built around vegetables, fruit, whole grains and low-fat dairy, with less salt and saturated fat, is often suggested.", citations: [4] },
      { text: "When habits alone aren't enough, a provider may prescribe one or more medicines that lower blood pressure in different ways.", citations: [2] },
      { text: "Like most medicines, these can have side effects, so it helps to tell your provider about anything new you notice.", citations: [2] },
      { text: "Checking your blood pressure at home and keeping a written record can help you and your provider see how treatment is working.", citations: [3] },
      { text: "Readings are most useful when they are taken at the same times each day, after sitting quietly for a few minutes.", citations: [3, 5] },
      { text: "High blood pressure often has no symptoms, which is why regular checks matter even when you feel well.", citations: [1] },
      { text: "Treatment is usually long term, and the plan may change over time as your provider reviews your readings.", citations: [1, 2] }
    ],
    sources: [
      {
        id: 1, title: "High Blood Pressure", url: "https://medlineplus.gov/highbloodpressure.html",
        passage: "Sample passage. High blood pressure usually has no symptoms, so many people don't know they have it. Treatment often starts with heart-healthy lifestyle changes. Treatment is usually long term, and your provider may adjust it over time.",
        highlight: "usually has no symptoms"
      },
      {
        id: 2, title: "Blood Pressure Medicines", url: "https://medlineplus.gov/bloodpressuremedicines.html",
        passage: "Sample passage. There are several types of blood pressure medicines, and they work in different ways. Some people need more than one. Tell your provider about any side effects you notice.",
        highlight: "Tell your provider about any side effects you notice"
      },
      {
        id: 3, title: "Sample source with a deliberately long title to test wrapping: measuring your blood pressure at home and keeping a reliable record to share with your provider",
        url: "https://medlineplus.gov/",
        passage: "Sample passage. Measure your blood pressure at the same times each day. Sit quietly for a few minutes before you start, and write down each reading so you can share the record with your provider.",
        highlight: "write down each reading so you can share the record with your provider"
      },
      {
        id: 4, title: "DASH Eating Plan", url: "https://medlineplus.gov/dasheatingplan.html",
        passage: "Sample passage. The plan focuses on vegetables, fruits, whole grains and low-fat dairy, and limits foods high in salt, saturated fat and added sugar.",
        highlight: "vegetables, fruits, whole grains and low-fat dairy"
      },
      {
        id: 5, title: "Sample source whose link is not https, so the link is hidden",
        url: "http://example.org/not-allowed",
        passage: "Sample passage with no exact highlight. Its link uses http rather than https, so the interface does not offer to open it.",
        highlight: null
      }
    ]
  };

  var TOPICS = [ACNE, BLOOD_PRESSURE, DIABETES];

  var EMERGENCY_TERMS = [
    "chest pain", "can't breathe", "cannot breathe", "trouble breathing", "not breathing",
    "suicide", "kill myself", "overdose", "stroke", "unconscious", "seizure",
    "severe bleeding", "arm feels numb", "face drooping"
  ];

  /* ---------- helpers ---------- */

  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function has(text, terms) {
    var t = text.toLowerCase();
    return terms.some(function (k) { return t.indexOf(k) !== -1; });
  }
  function findTopic(text) {
    for (var i = 0; i < TOPICS.length; i++) if (has(text, TOPICS[i].keywords)) return TOPICS[i];
    return null;
  }
  function ok(body) { return { status: 200, body: body }; }
  function latency() { return 900 + Math.round(Math.random() * 1400); }

  function answered(content) {
    var c = clone(content);
    return ok({ status: "answered", segments: c.segments, sources: c.sources, message: null, latency_ms: latency() });
  }

  /* ---------- the mock API ---------- */

  function health() {
    if (forced === "waking" && Date.now() - loadedAt < 9000) {
      // The sleeping free server: requests hang, then fail.
      return wait(700).then(function () { return { status: 503, body: { error: "server_error" } }; });
    }
    return wait(120).then(function () { return ok({ status: "ok" }); });
  }

  function ask(request) {
    var question = String((request && request.question) || "");
    var history = (request && request.history) || [];
    var first = !forcedAskUsed;
    forcedAskUsed = true;

    if (first && forced === "searching") {
      return new Promise(function () { /* never resolves: holds the searching state */ });
    }
    if (first && forced === "network_error") {
      return wait(900).then(function () { throw new TypeError("Failed to fetch"); });
    }
    if (first && forced === "server_error") {
      return wait(900).then(function () { return { status: 503, body: { error: "server_error" } }; });
    }
    if (first && forced === "rate_limited") {
      return wait(400).then(function () { return { status: 429, body: { error: "rate_limited", retry_after: 20 } }; });
    }

    return wait(1300 + Math.round(Math.random() * 700)).then(function () {
      if (has(question, EMERGENCY_TERMS)) {
        return ok({
          status: "emergency", segments: [], sources: [],
          message: "Sample message. What you describe can be a sign of a medical emergency. Call 911 or your local emergency number now, or go to the nearest emergency room. Don't wait for an online answer.",
          latency_ms: latency()
        });
      }
      if (first && forced === "long") return answered(LONG);

      var topic = findTopic(question);
      if (topic) return answered(topic.answer);

      // A follow-up with no topic words of its own leans on the conversation so far.
      var previous = history.filter(function (m) { return m.role === "user"; }).map(function (m) { return m.content; }).join(" ");
      var earlier = findTopic(previous);
      if (earlier && earlier.followUp && has(question, earlier.followUpKeywords)) return answered(earlier.followUp);

      return ok({
        status: "not_covered", segments: [], sources: [],
        message: "Sample message. The MedlinePlus passages that came back for this question don't answer it, so no answer was written.",
        latency_ms: latency()
      });
    });
  }

  window.TraceMock = {
    states: STATES,
    forcedState: forced,
    health: health,
    ask: ask
  };
})();
