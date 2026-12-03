/*
 * Trace — application script.
 * Plain JavaScript, no build step. All user and server text is inserted with
 * textContent or text nodes; innerHTML is never used.
 *
 * Sections
 *   1. Setup and helpers        6. Turns: shell and states
 *   2. Theme                    7. The trace (answer → source wiring)
 *   3. Router                   8. Home specimen
 *   4. Backend: health + ask    9. Evaluation page
 *   5. Forms and submitting    10. Method page, footer, boot
 */
(function () {
  "use strict";

  /* =========================================================
     1. Setup and helpers
     ========================================================= */

  var CFG = Object.assign({
    APP_NAME: "Trace",
    API_BASE_URL: "",
    USE_MOCK: true,
    MAX_QUESTION_LENGTH: 500,
    HISTORY_MESSAGES: 6,
    HEALTH_TIMEOUT_MS: 4000,
    WAKE_LIMIT_MS: 120000,
    ASK_TIMEOUT_MS: 90000,
    AUTHOR_NAME: "",
    AUTHOR_URL: "",
    SOURCE_CODE_URL: "",
    EVALUATION: null
  }, window.TRACE_CONFIG || {});

  /* Add ?mock to the address to use the built-in sample answers (for design review). */
  if (/[?&]mock(=|&|$)/.test(window.location.search)) CFG.USE_MOCK = true;
  var MOCK = CFG.USE_MOCK && window.TraceMock ? window.TraceMock : null;
  var APP = String(CFG.APP_NAME || "Trace");
  var MAX_Q = Number(CFG.MAX_QUESTION_LENGTH) || 500;
  var motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
  function reduced() { return motionQuery.matches; }

  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

  /* Element builder. Strings become text nodes, never markup. */
  function h(tag, props) {
    var el = document.createElement(tag);
    if (props) {
      Object.keys(props).forEach(function (k) {
        var v = props[k];
        if (v === null || v === undefined || v === false) return;
        if (k === "class") el.className = v;
        else if (k === "text") el.textContent = v;
        else if (k.slice(0, 2) === "on" && typeof v === "function") el.addEventListener(k.slice(2), v);
        else el.setAttribute(k, v === true ? "" : String(v));
      });
    }
    for (var i = 2; i < arguments.length; i++) add(el, arguments[i]);
    return el;
  }
  function add(el, child) {
    if (child === null || child === undefined || child === false) return;
    if (Array.isArray(child)) { child.forEach(function (c) { add(el, c); }); return; }
    el.appendChild(child instanceof Node ? child : document.createTextNode(String(child)));
  }

  var SVGNS = "http://www.w3.org/2000/svg";
  function svgEl(tag, attrs) {
    var el = document.createElementNS(SVGNS, tag);
    Object.keys(attrs || {}).forEach(function (k) { el.setAttribute(k, attrs[k]); });
    return el;
  }
  function icon(name) {
    var svg = svgEl("svg", { "aria-hidden": "true", focusable: "false" });
    svg.appendChild(svgEl("use", { href: "#i-" + name }));
    return svg;
  }

  /* Only https links are ever offered to the reader. */
  function safeUrl(u) {
    if (typeof u !== "string" || !u) return null;
    try {
      var url = new URL(u);
      return url.protocol === "https:" ? url.href : null;
    } catch (e) { return null; }
  }
  function shortUrl(u) {
    try {
      var url = new URL(u);
      var path = url.pathname.replace(/\.html?$/, "").replace(/\/$/, "");
      return url.hostname.replace(/^www\./, "") + path;
    } catch (e) { return ""; }
  }
  function isMedlinePlus(u) {
    try { return /(^|\.)medlineplus\.gov$/.test(new URL(u).hostname); } catch (e) { return false; }
  }
  function pad2(n) { return n < 10 ? "0" + n : String(n); }
  function clock(ms) { var s = Math.max(0, Math.floor(ms / 1000)); return Math.floor(s / 60) + ":" + pad2(s % 60); }
  function pct(x, digits) { return (x * 100).toFixed(digits || 0) + "%"; }
  function plural(n, one, many) { return n + " " + (n === 1 ? one : many); }
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

  var announcer = $("#announcer");
  function announce(msg) {
    announcer.textContent = "";
    setTimeout(function () { announcer.textContent = msg; }, 60);
  }

  /* =========================================================
     2. Theme
     ========================================================= */

  var themeBtn = $("#theme-btn");
  var darkQuery = window.matchMedia("(prefers-color-scheme: dark)");

  function currentTheme() {
    var t = document.documentElement.getAttribute("data-theme");
    if (t === "light" || t === "dark") return t;
    return darkQuery.matches ? "dark" : "light";
  }
  function syncThemeButton() {
    var next = currentTheme() === "dark" ? "light" : "dark";
    themeBtn.setAttribute("aria-label", "Switch to " + next + " theme");
    themeBtn.title = "Switch to " + next + " theme";
  }
  themeBtn.addEventListener("click", function () {
    var next = currentTheme() === "dark" ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", next);
    try { localStorage.setItem("trace-theme", next); } catch (e) { /* storage unavailable */ }
    syncThemeButton();
  });
  if (darkQuery.addEventListener) darkQuery.addEventListener("change", syncThemeButton);
  syncThemeButton();

  /* =========================================================
     3. Router (hash based, so it works from a plain file)
     ========================================================= */

  var views = {
    home: $("#view-home"),
    ask: $("#view-ask"),
    evaluation: $("#view-evaluation"),
    method: $("#view-method")
  };
  var currentRoute = null;
  var thread = [];

  function routeFromHash() {
    var hash = window.location.hash.replace(/^#\/?/, "");
    if (hash === "evaluation" || hash === "method") return hash;
    if (hash === "ask") return thread.length ? "ask" : "home";
    return "home";
  }

  function showRoute(route, opts) {
    opts = opts || {};
    var changed = route !== currentRoute;
    currentRoute = route;
    Object.keys(views).forEach(function (k) { views[k].hidden = k !== route; });

    var askLink = $('[data-nav="ask"]');
    askLink.setAttribute("href", thread.length ? "#/ask" : "#/");
    $$("[data-nav]").forEach(function (a) {
      var target = a.getAttribute("data-nav");
      var on = target === route || (target === "ask" && route === "home");
      if (on) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
    });

    var titles = {
      home: APP + " · Health answers you can check",
      ask: (thread.length ? thread[thread.length - 1].question.slice(0, 60) + " · " : "") + APP,
      evaluation: "Evaluation · " + APP,
      method: "Method · " + APP
    };
    document.title = titles[route];

    if (route === "evaluation") renderEvaluation();
    if (route === "method") startPipeline();
    if (route === "home") startSpecimenCycle();

    requestAnimationFrame(redrawAll);

    if (changed && opts.focus !== false && !opts.initial) {
      window.scrollTo(0, 0);
      var heading = views[route].querySelector("h1");
      if (heading) heading.focus({ preventScroll: true });
    }
  }

  /* Programmatic navigation shows the view at once (so focus can move into it),
     then updates the hash without rendering a second time. */
  var skipHashChange = false;
  function go(route, opts) {
    var hash = route === "home" ? "#/" : "#/" + route;
    showRoute(route, opts);
    if (window.location.hash !== hash) {
      skipHashChange = true;
      window.location.hash = hash;
    }
  }
  window.addEventListener("hashchange", function () {
    if (skipHashChange) { skipHashChange = false; return; }
    showRoute(routeFromHash(), { focus: true });
  });

  $(".skip").addEventListener("click", function (e) {
    e.preventDefault();
    var heading = views[currentRoute] && views[currentRoute].querySelector("h1");
    (heading || $("#main")).focus();
  });

  /* =========================================================
     4. Backend: health check, waking, ask
     ========================================================= */

  function fetchJson(path, init, timeoutMs) {
    var controller = new AbortController();
    var timer = setTimeout(function () { controller.abort(); }, timeoutMs);
    var base = String(CFG.API_BASE_URL || "").replace(/\/+$/, "");
    return fetch(base + path, Object.assign({}, init, { signal: controller.signal }))
      .then(function (res) {
        return res.json().catch(function () { return null; }).then(function (body) {
          return { status: res.status, body: body, headers: res.headers };
        });
      })
      .finally(function () { clearTimeout(timer); });
  }

  function apiHealth() {
    if (MOCK) {
      return Promise.race([
        MOCK.health(),
        sleep(CFG.HEALTH_TIMEOUT_MS).then(function () { throw new Error("timeout"); })
      ]);
    }
    return fetchJson("/api/health", { method: "GET" }, CFG.HEALTH_TIMEOUT_MS);
  }

  function apiAsk(payload) {
    if (MOCK) return MOCK.ask(payload);
    return fetchJson("/api/ask", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    }, CFG.ASK_TIMEOUT_MS);
  }

  var backend = { status: "unknown", wakeStart: 0, promise: null, listeners: [] };

  function setBackend(status) {
    backend.status = status;
    backend.listeners.slice().forEach(function (fn) { fn(status); });
  }
  function onBackend(fn) {
    backend.listeners.push(fn);
    return function () { backend.listeners = backend.listeners.filter(function (f) { return f !== fn; }); };
  }
  function healthOnce() {
    return apiHealth().then(function (r) {
      return !!(r && r.status === 200 && r.body && r.body.status === "ok");
    }, function () { return false; });
  }

  /* Resolves once /api/health answers. A slow or failing check means the free
     server is asleep, so keep polling and report the "waking" state meanwhile. */
  function ensureAwake() {
    if (backend.status === "ready") return Promise.resolve();
    if (backend.promise) return backend.promise;
    backend.promise = healthOnce().then(function (okNow) {
      if (okNow) { setBackend("ready"); return; }
      backend.wakeStart = Date.now();
      setBackend("waking");
      function poll() {
        if (Date.now() - backend.wakeStart > CFG.WAKE_LIMIT_MS) {
          setBackend("down");
          throw new Error("wake_timeout");
        }
        return sleep(3000).then(healthOnce).then(function (ok) {
          if (ok) { setBackend("ready"); return; }
          return poll();
        });
      }
      return poll();
    });
    backend.promise.then(clearPromise, clearPromise);
    function clearPromise() { backend.promise = null; }
    return backend.promise;
  }

  function str(v) { return typeof v === "string" ? v.trim() : ""; }

  /* Validate and tidy a response so the UI never trusts its shape. */
  function normalize(body) {
    if (!body || typeof body !== "object") return null;
    var status = body.status;
    if (status !== "answered" && status !== "not_covered" && status !== "emergency") return null;

    var seen = {};
    var sources = (Array.isArray(body.sources) ? body.sources : []).map(function (s) {
      if (!s || typeof s !== "object") return null;
      var id = Number(s.id);
      if (!Number.isInteger(id) || seen[id]) return null;
      seen[id] = true;
      var passage = typeof s.passage === "string" ? s.passage : "";
      var hl = typeof s.highlight === "string" && s.highlight && passage.indexOf(s.highlight) !== -1 ? s.highlight : null;
      return {
        id: id,
        title: str(s.title) || "Source " + id,
        url: safeUrl(s.url),
        displayUrl: str(s.url),
        passage: passage,
        highlight: hl
      };
    }).filter(Boolean);

    var segments = (Array.isArray(body.segments) ? body.segments : []).map(function (seg) {
      if (!seg || typeof seg.text !== "string" || !seg.text.trim()) return null;
      var cites = (Array.isArray(seg.citations) ? seg.citations : []).map(Number).filter(function (c, i, a) {
        return seen[c] && a.indexOf(c) === i;
      });
      return { text: seg.text.trim(), citations: cites };
    }).filter(Boolean);

    if (status === "answered" && !segments.length) return null;
    return {
      status: status,
      segments: segments,
      sources: sources,
      message: str(body.message) || null,
      latency: typeof body.latency_ms === "number" && isFinite(body.latency_ms) ? body.latency_ms : null
    };
  }

  function askServer(payload) {
    return apiAsk(payload).then(function (r) {
      if (!r) return { kind: "server" };
      if (r.status === 429) {
        var after = Number(r.body && r.body.retry_after);
        if (!isFinite(after) || after <= 0) {
          var header = r.headers && r.headers.get ? Number(r.headers.get("Retry-After")) : NaN;
          after = isFinite(header) && header > 0 ? header : 30;
        }
        return { kind: "rate", retryAfter: Math.min(Math.ceil(after), 3600) };
      }
      if (r.status >= 200 && r.status < 300) {
        var data = normalize(r.body);
        return data ? { kind: "ok", data: data } : { kind: "server" };
      }
      return { kind: "server" };
    }, function (err) {
      return { kind: err && err.name === "AbortError" ? "timeout" : "network" };
    });
  }

  /* Home: a quiet line about the server while it wakes. */
  var serverNote = $("#server-note");
  var serverNoteTimer = null;
  onBackend(function (status) {
    clearInterval(serverNoteTimer);
    serverNote.classList.remove("is-ready");
    if (status === "waking") {
      var tick = function () {
        serverNote.textContent = "Server waking up · " + clock(Date.now() - backend.wakeStart) + " · you can type your question now";
      };
      tick();
      serverNote.hidden = false;
      serverNoteTimer = setInterval(tick, 1000);
    } else if (status === "down") {
      serverNote.textContent = "The server isn't responding right now. Questions may not go through.";
      serverNote.hidden = false;
    } else if (status === "ready" && !serverNote.hidden) {
      serverNote.textContent = "Server ready";
      serverNote.classList.add("is-ready");
      setTimeout(function () { if (backend.status === "ready") serverNote.hidden = true; }, 2500);
    }
  });

  /* =========================================================
     5. Forms and submitting
     ========================================================= */

  function validate(q) {
    if (!q) return "Type a question first.";
    if (q.length > MAX_Q) return "Questions can be up to " + MAX_Q + " characters. This one has " + q.length + ", so shorten it and try again.";
    if (q.length < 3) return "Add a few more words so there's something to search for.";
    return null;
  }

  function setupForm(form) {
    var ta = $("textarea", form);
    var field = $(".field", form);
    var errorEl = $(".field-error", form);
    var countEl = $(".count", form);

    function autosize() {
      ta.style.height = "auto";
      ta.style.height = Math.min(ta.scrollHeight, 200) + "px";
    }
    function showError(msg) {
      errorEl.textContent = msg;
      field.classList.add("is-invalid");
      ta.setAttribute("aria-invalid", "true");
      announce(msg);
    }
    function clearError() {
      errorEl.textContent = "";
      field.classList.remove("is-invalid");
      ta.removeAttribute("aria-invalid");
    }
    function update() {
      autosize();
      var n = ta.value.length;
      if (n >= MAX_Q * 0.8) {
        countEl.textContent = n + " / " + MAX_Q;
        countEl.classList.toggle("is-over", n > MAX_Q);
      } else {
        countEl.textContent = "";
        countEl.classList.remove("is-over");
      }
      if (errorEl.textContent && !validate(ta.value.trim())) clearError();
    }

    ta.addEventListener("input", update);
    ta.addEventListener("keydown", function (e) {
      if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
        e.preventDefault();
        submit();
      }
    });
    form.addEventListener("submit", function (e) { e.preventDefault(); submit(); });

    function submit() {
      var q = ta.value.replace(/\s+/g, " ").trim();
      var problem = validate(q);
      if (!problem && thread.some(function (t) { return t.status === "pending"; })) {
        problem = "Wait for the current answer to finish, then ask again.";
      }
      if (problem) { showError(problem); ta.focus(); return; }
      clearError();
      ta.value = "";
      update();
      submitQuestion(q);
    }

    form._api = { ta: ta, update: update, submit: submit, clearError: clearError };
    return form._api;
  }

  var homeForm = setupForm($("#home-form"));
  var followForm = setupForm($("#follow-form"));

  /* The long placeholder would wrap and clip in a one-line field on phones. */
  var narrowQuery = window.matchMedia("(max-width: 480px)");
  function syncPlaceholder() {
    homeForm.ta.placeholder = narrowQuery.matches ? "Ask a health question" : "Ask about a condition, symptom or treatment";
  }
  if (narrowQuery.addEventListener) narrowQuery.addEventListener("change", syncPlaceholder);
  syncPlaceholder();

  $$(".example").forEach(function (btn) {
    btn.addEventListener("click", function () {
      if (thread.some(function (t) { return t.status === "pending"; })) return go("ask");
      submitQuestion(btn.getAttribute("data-question"));
    });
  });

  var threadEl = $("#thread");

  function submitQuestion(question) {
    thread.forEach(function (t) { if (!t.collapsed) setCollapsed(t, true); });
    var turn = createTurn(question, { n: thread.length + 1 });
    thread.push(turn);
    threadEl.appendChild(turn.el);
    thread.forEach(function (t) { t.toggle.hidden = t === turn; });

    go("ask", { focus: false });
    turn.heading.focus({ preventScroll: true });
    turn.el.scrollIntoView({ block: "start", behavior: reduced() ? "auto" : "smooth" });
    return runTurn(turn);
  }

  $("#new-question").addEventListener("click", function () {
    thread.forEach(function (t) { t.alive = false; clearTimers(t); });
    thread = [];
    threadEl.textContent = "";
    followForm.clearError();
    go("home", { focus: false });
    homeForm.ta.focus();
    announce("Conversation cleared. Ask a new question.");
  });

  function historyBefore(turn) {
    var messages = [];
    var end = thread.indexOf(turn);
    thread.slice(0, end < 0 ? thread.length : end).forEach(function (t) {
      if (!t.data) return;
      var reply = t.data.status === "answered"
        ? t.data.segments.map(function (s) { return s.text; }).join(" ")
        : (t.data.message || "");
      if (!reply) return;
      messages.push({ role: "user", content: t.question });
      messages.push({ role: "assistant", content: reply });
    });
    var keep = Math.max(0, Number(CFG.HISTORY_MESSAGES) || 0);
    return keep ? messages.slice(-keep) : [];
  }

  /* =========================================================
     6. Turns: shell and states
     ========================================================= */

  var turnSeq = 0;
  var resizeObserver = "ResizeObserver" in window ? new ResizeObserver(function (entries) {
    entries.forEach(function (entry) { if (entry.target._turn) drawTrace(entry.target._turn, false); });
  }) : null;

  function createTurn(question, opts) {
    opts = opts || {};
    var id = ++turnSeq;
    var turn = {
      id: id, n: opts.n || 1, question: question, specimen: !!opts.specimen,
      status: "pending", view: null, data: null, alive: true, collapsed: false,
      timers: [], markers: [], segEls: [], tabs: {}, active: null
    };

    turn.meta = h("p", { class: "turn-meta" });
    turn.heading = h(opts.specimen ? "h2" : "h2", { class: "turn-q", id: "q-" + id, tabindex: "-1", text: question });
    turn.toggleLabel = h("span", { text: "Show answer" });
    turn.toggle = h("button", {
      class: "turn-toggle", type: "button", "aria-expanded": "true", "aria-controls": "tb-" + id,
      onclick: function () { setCollapsed(turn, !turn.collapsed); }
    }, turn.toggleLabel, icon("chevron"));
    turn.toggle.hidden = true;

    turn.svg = svgEl("svg", { class: "trace", "aria-hidden": "true", focusable: "false" });
    turn.parts = {
      rail: svgEl("path", { class: "rail" }),
      railStart: svgEl("rect", { class: "rail-start", width: "0", height: "0" }),
      pulse: svgEl("path", { class: "pulse" }),
      bracket: svgEl("path", { class: "bracket" }),
      wire: svgEl("path", { class: "wire" }),
      terminal: svgEl("rect", { class: "terminal", width: "0", height: "0" })
    };
    Object.keys(turn.parts).forEach(function (k) { turn.svg.appendChild(turn.parts[k]); });

    turn.content = h("div", { class: "turn-content" });
    turn.body = h("div", { class: "turn-body", id: "tb-" + id }, turn.svg, turn.content);
    turn.body._turn = turn;
    if (resizeObserver) resizeObserver.observe(turn.body);

    turn.el = h(opts.specimen ? "div" : "li", { class: "turn", "aria-labelledby": "q-" + id },
      h("header", { class: "turn-head" }, turn.meta, turn.heading, opts.specimen ? null : turn.toggle),
      turn.body
    );
    setMeta(turn, ["Q" + pad2(turn.n)]);
    return turn;
  }

  function setMeta(turn, parts, sampleTag) {
    turn.meta.textContent = "";
    parts.forEach(function (p, i) {
      if (i) turn.meta.appendChild(h("span", { class: "sep", "aria-hidden": "true", text: "·" }));
      turn.meta.appendChild(h("span", { text: p }));
    });
    if (sampleTag) {
      turn.meta.appendChild(h("span", { class: "sep", "aria-hidden": "true", text: "·" }));
      turn.meta.appendChild(h("span", { class: "tag-sample", text: sampleTag }));
    }
  }

  function setCollapsed(turn, collapsed) {
    turn.collapsed = collapsed;
    turn.el.classList.toggle("is-collapsed", collapsed);
    turn.body.hidden = collapsed;
    turn.toggle.setAttribute("aria-expanded", String(!collapsed));
    turn.toggleLabel.textContent = collapsed ? "Show answer" : "Hide answer";
    if (!collapsed) requestAnimationFrame(function () { drawTrace(turn, false); });
  }

  function clearTimers(turn) {
    turn.timers.forEach(function (t) { clearTimeout(t); clearInterval(t); });
    turn.timers = [];
  }
  function setView(turn, view, node) {
    clearTimers(turn);
    turn.view = view;
    turn.content.textContent = "";
    turn.content.appendChild(node);
    requestAnimationFrame(function () { if (turn.view === view && view !== "answered") drawTrace(turn, false); });
  }

  /* --- run a question through the backend --- */
  function runTurn(turn) {
    turn.status = "pending";
    turn.data = null;
    setMeta(turn, ["Q" + pad2(turn.n), "working"]);
    if (backend.status === "waking") renderWaking(turn); else renderSearching(turn);

    var stop = onBackend(function (status) {
      if (turn.alive && turn.status === "pending" && status === "waking" && turn.view !== "waking") renderWaking(turn);
    });

    return ensureAwake().then(function () {
      stop();
      if (!turn.alive) return;
      if (turn.view !== "searching") renderSearching(turn);
      return askServer({ question: turn.question, history: historyBefore(turn) }).then(function (res) {
        if (!turn.alive) return;
        finish(turn, res);
      });
    }, function () {
      stop();
      if (turn.alive) finish(turn, { kind: "wake" });
    });
  }

  function finish(turn, res) {
    var n = "Q" + pad2(turn.n);
    var focusWasLost = !document.activeElement || document.activeElement === document.body ||
      (turn.el.contains(document.activeElement));

    if (res.kind === "ok") {
      var d = res.data;
      turn.data = d;
      turn.status = d.status;
      document.title = turn.question.slice(0, 60) + " · " + APP;
      if (d.status === "answered") {
        var meta = [n, plural(d.sources.length, "source", "sources")];
        if (d.latency !== null) meta.push((d.latency / 1000).toFixed(1) + " s");
        setMeta(turn, meta, MOCK ? "sample answer" : null);
        renderAnswered(turn);
        announce("Answer ready. " + plural(d.segments.length, "statement", "statements") + " from " +
          plural(d.sources.length, "source", "sources") + ". Select a source number to read its passage.");
      } else if (d.status === "not_covered") {
        setMeta(turn, [n, "not covered"]);
        renderNotCovered(turn);
        announce("The sources don't cover this question, so no answer was written.");
      } else {
        setMeta(turn, [n, "possible emergency"]);
        renderEmergency(turn);
      }
    } else if (res.kind === "rate") {
      turn.status = "error";
      setMeta(turn, [n, "not answered"]);
      renderRateLimited(turn, res.retryAfter);
    } else {
      turn.status = "error";
      if (res.kind === "network" || res.kind === "timeout") backend.status = "unknown";
      setMeta(turn, [n, "not answered"]);
      renderError(turn, res.kind);
    }
    if (focusWasLost && !turn.specimen) turn.heading.focus({ preventScroll: true });
  }

  /* --- pending states --- */
  function renderSearching(turn) {
    var steps = [
      "Finding the closest MedlinePlus passages",
      "Writing a short answer from those passages",
      "Linking each statement to its source"
    ].map(function (t) { return h("li", { text: t }); });
    var node = h("div", { class: "state", "aria-busy": "true" },
      h("p", { class: "state-label", text: "Searching" }),
      h("ol", { class: "steps" }, steps),
      h("div", { class: "skeleton", "aria-hidden": "true" }, h("span"), h("span"), h("span")),
      h("div", { class: "skeleton-tabs", "aria-hidden": "true" }, h("span"), h("span"))
    );
    setView(turn, "searching", node);
    var at = [0, 1400, 3200];
    at.forEach(function (ms, i) {
      turn.timers.push(setTimeout(function () {
        steps.forEach(function (li, j) {
          li.className = j < i ? "is-done" : (j === i ? "is-now" : "");
        });
      }, ms));
    });
    announce("Searching MedlinePlus for your question.");
  }

  function renderWaking(turn) {
    var timer = h("span", { class: "timer", text: "0:00" });
    var node = h("div", { class: "state", "aria-busy": "true" },
      h("p", { class: "state-label" }, "Waking the server · ", timer),
      h("p", { class: "state-title", text: "The server is starting up" }),
      h("p", { class: "state-text", text: "The free server goes to sleep when nobody is using it, so the first question can take about a minute. Your question will be sent as soon as it's ready." }),
      h("div", { class: "skeleton", "aria-hidden": "true" }, h("span"), h("span"), h("span"))
    );
    setView(turn, "waking", node);
    var tick = function () { timer.textContent = clock(Date.now() - (backend.wakeStart || Date.now())); };
    tick();
    turn.timers.push(setInterval(tick, 1000));
    announce("The server is waking up. This can take about a minute.");
  }

  /* --- answered --- */
  function renderAnswered(turn) {
    var d = turn.data;
    var sourceById = {};
    d.sources.forEach(function (s) { sourceById[s.id] = s; });
    turn.markers = [];
    turn.segEls = [];
    turn.tabs = {};
    turn.sourceById = sourceById;

    var answer = h("div", { class: "answer" });
    var groups = [];
    if (d.segments.length <= 4) groups.push(d.segments);
    else for (var i = 0; i < d.segments.length; i += 3) groups.push(d.segments.slice(i, i + 3));

    var segIndex = 0;
    groups.forEach(function (group) {
      var p = h("p");
      group.forEach(function (seg, gi) {
        var idx = segIndex++;
        var span = h("span", { class: "seg", text: seg.text });
        turn.segEls[idx] = span;
        p.appendChild(span);
        seg.citations.forEach(function (c) {
          var src = sourceById[c];
          var btn = h("button", {
            class: "cite", type: "button", "aria-pressed": "false",
            "aria-label": "Source " + c + ": " + src.title,
            "aria-controls": "passage-" + turn.id,
            "data-source": c, "data-seg": idx, text: String(c)
          });
          btn.addEventListener("click", function () {
            stopSpecimenCycle(turn);
            select(turn, c, btn, { animate: true, scroll: true });
          });
          turn.markers.push(btn);
          p.appendChild(btn);
        });
        if (gi < group.length - 1) p.appendChild(document.createTextNode(" "));
      });
      answer.appendChild(p);
    });

    var nodes = [answer];
    if (d.sources.length) nodes.push(buildSources(turn, d.sources, "Sources"));
    setView(turn, "answered", h("div", null, nodes));

    var first = turn.markers[0];
    if (first) select(turn, Number(first.getAttribute("data-source")), first, { animate: true });
    else if (d.sources.length) select(turn, d.sources[0].id, null, { animate: false });
  }

  function buildSources(turn, sources, label) {
    var tabs = h("div", { class: "src-tabs", role: "group", "aria-label": label });
    sources.forEach(function (s) {
      var tab = h("button", {
        class: "src-tab", type: "button", "aria-pressed": "false",
        "aria-controls": "passage-" + turn.id, title: s.title, "data-source": s.id
      },
        h("span", { class: "src-n", text: "S" + s.id }),
        h("span", { class: "src-title", text: s.title }),
        h("span", { class: "src-host", text: shortUrl(s.url || s.displayUrl) || "No link" })
      );
      tab.addEventListener("click", function () {
        stopSpecimenCycle(turn);
        var marker = null;
        for (var i = 0; i < turn.markers.length; i++) {
          if (Number(turn.markers[i].getAttribute("data-source")) === s.id) { marker = turn.markers[i]; break; }
        }
        select(turn, s.id, marker, { animate: true });
      });
      turn.tabs[s.id] = tab;
      tabs.appendChild(tab);
    });
    turn.passage = h("div", { class: "passage", id: "passage-" + turn.id, "aria-live": "polite" });
    return h("div", { class: "sources" },
      h("p", { class: "sources-label label", text: label + " · " + sources.length }),
      tabs,
      turn.passage
    );
  }

  function select(turn, sourceId, marker, opts) {
    opts = opts || {};
    turn.active = { sourceId: sourceId, marker: marker };
    turn.markers.forEach(function (m) { m.setAttribute("aria-pressed", String(m === marker)); });
    Object.keys(turn.tabs).forEach(function (k) {
      turn.tabs[k].setAttribute("aria-pressed", String(Number(k) === sourceId));
    });
    turn.segEls.forEach(function (s) { s.classList.remove("is-active"); });
    if (marker) turn.segEls[Number(marker.getAttribute("data-seg"))].classList.add("is-active");

    renderPassage(turn, turn.sourceById ? turn.sourceById[sourceId] : null, opts.animate);
    drawTrace(turn, !!opts.animate);

    if (opts.scroll && turn.passage) {
      var r = turn.passage.getBoundingClientRect();
      if (r.bottom > window.innerHeight || r.top < 0) {
        turn.passage.scrollIntoView({ block: "nearest", behavior: reduced() ? "auto" : "smooth" });
      }
    }
  }

  function renderPassage(turn, s, animate) {
    var box = turn.passage;
    if (!box) return;
    box.textContent = "";
    if (!s) return;

    var link;
    if (s.url) {
      link = h("a", {
        class: "ext", href: s.url, target: "_blank", rel: "noopener noreferrer",
        "aria-label": (isMedlinePlus(s.url) ? "Open on MedlinePlus" : "Open source page") + " (opens in a new tab)"
      }, isMedlinePlus(s.url) ? "Open on MedlinePlus" : "Open source page", icon("external"));
    } else {
      link = h("span", { class: "ext-missing", text: "Link hidden · only https links are opened" });
    }

    var quote = h("blockquote", { class: "passage-text" });
    if (s.url) quote.setAttribute("cite", s.url);
    if (s.highlight) {
      var at = s.passage.indexOf(s.highlight);
      quote.appendChild(document.createTextNode(s.passage.slice(0, at)));
      quote.appendChild(h("mark", { text: s.highlight }));
      quote.appendChild(document.createTextNode(s.passage.slice(at + s.highlight.length)));
    } else {
      quote.textContent = s.passage || "This source came back without passage text.";
    }

    box.appendChild(h("div", { class: "passage-head" },
      h("span", { class: "src-n", text: "S" + s.id }),
      h("h3", { class: "passage-title", text: s.title }),
      link
    ));
    box.appendChild(quote);
    box.appendChild(h("p", {
      class: "passage-note",
      text: s.highlight ? "Highlighted: the words the answer relies on" : "No exact phrase is highlighted for this passage"
    }));

    if (animate && !reduced()) {
      box.classList.remove("is-swapping");
      void box.offsetWidth;
      box.classList.add("is-swapping");
    }
  }

  /* --- not covered, emergency, errors --- */
  function renderNotCovered(turn) {
    var d = turn.data;
    var nodes = [
      h("div", { class: "state notice" },
        h("p", { class: "state-label", text: "Not covered by the sources" }),
        h("p", { class: "state-title", text: "There's no answer to this in MedlinePlus, so none was written" }),
        h("p", { class: "state-text", text: d.message || "The passages found for this question don't answer it." }),
        h("p", { class: "state-text" },
          "Try naming a condition, symptom or treatment, or browse the ",
          h("a", { href: "https://medlineplus.gov/healthtopics.html", target: "_blank", rel: "noopener noreferrer" }, "MedlinePlus health topics"),
          "."
        )
      )
    ];
    turn.markers = []; turn.segEls = []; turn.tabs = {};
    if (d.sources.length) {
      turn.sourceById = {};
      d.sources.forEach(function (s) { turn.sourceById[s.id] = s; });
      nodes.push(buildSources(turn, d.sources, "Passages checked"));
    }
    setView(turn, "not_covered", h("div", null, nodes));
    if (d.sources.length) select(turn, d.sources[0].id, null, { animate: false });
  }

  function renderEmergency(turn) {
    var d = turn.data;
    var node = h("div", { class: "state emergency", role: "alert" },
      h("p", { class: "state-label", text: "Possible emergency" }),
      h("p", { class: "state-title", text: "Get emergency help now" }),
      h("p", { class: "state-text", text: d.message || "What you describe may need urgent care. Call your local emergency number now." }),
      h("p", { class: "state-text state-sub", text: "This tool can't help in an emergency and won't answer this question." }),
      h("div", { class: "state-actions" },
        h("a", { class: "btn btn-inverse", href: "tel:911" }, icon("phone"), "Call 911"),
        h("span", { class: "state-sub", text: "Outside the US, call your local emergency number." })
      )
    );
    setView(turn, "emergency", node);
  }

  function renderDailyLimit(turn) {
    var node = h("div", { class: "state notice notice-error" },
      h("p", { class: "state-label", text: "Free limit reached" }),
      h("p", { class: "state-title", text: "Today's free answers are used up" }),
      h("p", { class: "state-text", text: "This demo runs on a free language model with a daily allowance. It refills gradually, so please try again in a few hours." }),
      h("div", { class: "state-actions" },
        h("button", { class: "btn btn-quiet", type: "button", onclick: function () { runTurn(turn); } }, icon("retry"), "Try again"))
    );
    setView(turn, "rate_limited", node);
    announce("Today's free answers are used up. Try again in a few hours.");
  }

  function renderRateLimited(turn, seconds) {
    // A long wait means the model's daily allowance, not the per-minute limit.
    if (seconds > 180) return renderDailyLimit(turn);
    var remaining = seconds;
    var wait = h("p", { class: "state-wait" });
    var actions = h("div", { class: "state-actions" }, wait);
    var node = h("div", { class: "state notice notice-error" },
      h("p", { class: "state-label", text: "Rate limit reached" }),
      h("p", { class: "state-title", text: "Too many questions in a short time" }),
      h("p", { class: "state-text", text: "The free service allows a limited number of questions per minute. Your question is kept, so you can send it again shortly." }),
      actions
    );
    setView(turn, "rate_limited", node);
    function tick() {
      if (remaining > 0) {
        wait.textContent = "";
        wait.appendChild(document.createTextNode("You can ask again in "));
        wait.appendChild(h("span", { class: "timer", text: remaining + " s" }));
        remaining--;
        return;
      }
      clearTimers(turn);
      var hadFocus = turn.el.contains(document.activeElement);
      actions.textContent = "";
      var btn = h("button", { class: "btn btn-quiet", type: "button", onclick: function () { runTurn(turn); } }, icon("retry"), "Ask again");
      actions.appendChild(btn);
      if (hadFocus) btn.focus();
      announce("You can ask again now.");
    }
    tick();
    turn.timers.push(setInterval(tick, 1000));
    announce("Rate limit reached. You can ask again in " + seconds + " seconds.");
  }

  var ERRORS = {
    network: ["Connection problem", "Couldn't reach the server", "Check your internet connection, then try again."],
    timeout: ["Timed out", "The answer took too long", "The server didn't respond in time. Try again; it's often faster the second time."],
    server: ["Server error", "The server ran into a problem", "This is usually temporary. Try again in a moment."],
    wake: ["Server didn't start", "The server didn't wake up", "It may be restarting or over its free limits. Try again in a few minutes."]
  };

  function renderError(turn, kind) {
    var e = ERRORS[kind] || ERRORS.server;
    var node = h("div", { class: "state notice notice-error" },
      h("p", { class: "state-label", text: e[0] }),
      h("p", { class: "state-title", text: e[1] }),
      h("p", { class: "state-text", text: e[2] }),
      h("div", { class: "state-actions" },
        h("button", { class: "btn btn-quiet", type: "button", onclick: function () { runTurn(turn); } }, icon("retry"), "Try again")
      )
    );
    setView(turn, "error", node);
    announce(e[1] + ". " + e[2]);
  }

  /* =========================================================
     7. The trace: a rail in the left margin, a bracket beside the selected
        statement, and a wire from that bracket to its source tab.
     ========================================================= */

  function cancelAnims(el) {
    if (el.getAnimations) el.getAnimations().forEach(function (a) { a.cancel(); });
  }
  function hidePath(p) { p.setAttribute("d", ""); p.style.strokeDasharray = ""; }
  function hideRect(r) { r.setAttribute("width", "0"); r.setAttribute("height", "0"); }

  function drawIn(path, delay, duration) {
    var len = path.getTotalLength();
    path.style.strokeDasharray = len + " " + len;
    path.animate([{ strokeDashoffset: len }, { strokeDashoffset: 0 }],
      { duration: duration, delay: delay, easing: "cubic-bezier(0.4, 0, 0.2, 1)", fill: "both" });
  }

  function drawTrace(turn, animate) {
    var body = turn.body, P = turn.parts;
    if (!body || !body.isConnected || body.offsetParent === null) return;
    var b = body.getBoundingClientRect();
    if (!b.width) return;
    var motion = animate && !reduced();
    Object.keys(P).forEach(function (k) { cancelAnims(P[k]); });
    var gx = 8.5;

    if (turn.view === "searching" || turn.view === "waking") {
      var bottom = Math.max(48, Math.round(b.height) - 4);
      [P.bracket, P.wire].forEach(hidePath);
      hideRect(P.terminal);
      P.rail.setAttribute("d", "M" + gx + " 6V" + bottom);
      setRect(P.railStart, gx, 6, 5);
      P.pulse.setAttribute("d", "M" + gx + " 6V" + bottom);
      P.pulse.style.strokeDasharray = "28 " + (bottom + 40);
      if (!reduced()) {
        P.pulse.animate([{ strokeDashoffset: 28 }, { strokeDashoffset: -(bottom - 6) }],
          { duration: turn.view === "waking" ? 2400 : 1300, iterations: Infinity, easing: "cubic-bezier(0.4, 0, 0.2, 1)" });
      }
      return;
    }

    hidePath(P.pulse);
    var answer = $(".answer", turn.content);
    var tabs = $(".src-tabs", turn.content);
    if (!answer || !tabs) {
      [P.rail, P.bracket, P.wire].forEach(hidePath);
      hideRect(P.railStart); hideRect(P.terminal);
      return;
    }

    var a = answer.getBoundingClientRect();
    var tb = tabs.getBoundingClientRect();
    var railTop = Math.round(a.top - b.top) + 10;
    var railEnd = Math.round(tb.top - b.top) - 7 + 0.5;
    P.rail.setAttribute("d", "M" + gx + " " + railTop + "V" + railEnd);
    setRect(P.railStart, gx, railTop, 5);

    var marker = turn.active && turn.active.marker;
    var tab = turn.active && turn.tabs[turn.active.sourceId];
    if (!marker || !tab) {
      [P.bracket, P.wire].forEach(hidePath);
      hideRect(P.terminal);
      return;
    }

    var seg = turn.segEls[Number(marker.getAttribute("data-seg"))];
    var rects = seg.getClientRects();
    if (!rects.length) return;
    var mr = marker.getBoundingClientRect();
    var top = Math.round(rects[0].top - b.top) + 4;
    var bottom2 = Math.round(Math.max(rects[rects.length - 1].bottom, mr.bottom) - b.top) - 4;
    var t = tab.getBoundingClientRect();
    var tx = Math.round(t.left - b.left) + 12.5;
    var ty = Math.round(t.top - b.top);
    var bus = ty - 7 + 0.5;

    P.bracket.setAttribute("d", "M" + (gx + 7) + " " + top + "H" + gx + "V" + bottom2 + "H" + (gx + 7));
    P.wire.setAttribute("d", "M" + gx + " " + bottom2 + "V" + bus + "H" + tx + "V" + (ty + 1));
    setRect(P.terminal, tx, ty, 6);

    if (motion) {
      drawIn(P.bracket, 0, 220);
      drawIn(P.wire, 180, 560);
      P.terminal.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 160, delay: 700, fill: "both" });
    } else {
      P.bracket.style.strokeDasharray = "";
      P.wire.style.strokeDasharray = "";
    }
  }

  function setRect(r, cx, cy, size) {
    r.setAttribute("x", String(cx - size / 2));
    r.setAttribute("y", String(cy - size / 2));
    r.setAttribute("width", String(size));
    r.setAttribute("height", String(size));
  }

  function redrawAll() {
    thread.forEach(function (t) { if (!t.collapsed) drawTrace(t, false); });
    if (specimen) drawTrace(specimen, false);
  }
  window.addEventListener("resize", redrawAll);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(redrawAll);

  /* =========================================================
     8. Home specimen: a sample answer that shows the idea at a glance
     ========================================================= */

  var SPECIMEN = {
    question: "What causes acne?",
    data: {
      status: "answered",
      segments: [
        { text: "Acne happens when hair follicles under the skin clog up, which causes pimples.", citations: [1] },
        { text: "Hormone changes, such as those during the teenage years and pregnancy, probably play a role.", citations: [1] },
        { text: "Both boys and girls may get acne during puberty.", citations: [2] }
      ],
      sources: [
        { id: 1, title: "Acne", url: "https://medlineplus.gov/acne.html", displayUrl: "https://medlineplus.gov/acne.html",
          passage: "Acne is a common skin disease that causes pimples. Pimples form when hair follicles under your skin clog up. Most pimples form on the face, neck, back, chest, and shoulders. Anyone can get acne, but it is common in teenagers and young adults. It is not serious, but it can cause scars. No one knows exactly what causes acne. Hormone changes, such as those during the teenage years and pregnancy, probably play a role. There are many myths about what causes acne. Chocolate and greasy foods are often blamed, but there is little evidence that foods have much effect on acne in most people.",
          highlight: "Pimples form when hair follicles under your skin clog up" },
        { id: 2, title: "Puberty", url: "https://medlineplus.gov/puberty.html", displayUrl: "https://medlineplus.gov/puberty.html",
          passage: "Puberty is the time in life when a boy or girl becomes sexually mature. It is a process that usually happens between ages 8 and 13 for girls and ages 9 and 14 for boys. It causes physical changes and affects boys and girls differently. Both boys and girls may get acne.",
          highlight: "Both boys and girls may get acne" }
      ],
      message: null,
      latency: null
    }
  };

  var specimen = null;
  var specimenCycle = { timer: null, done: false };

  function buildSpecimen() {
    var holder = $("#specimen");
    specimen = createTurn(SPECIMEN.question, { specimen: true });
    specimen.data = SPECIMEN.data;
    specimen.status = "answered";
    setMeta(specimen, ["Example", "3 statements", "2 sources"]);
    holder.appendChild(specimen.el);
    specimen.view = "answered";
    renderAnswered(specimen);
    ["pointerdown", "keydown", "focusin"].forEach(function (ev) {
      holder.addEventListener(ev, function () { stopSpecimenCycle(specimen); });
    });
  }

  function startSpecimenCycle() {
    if (!specimen || specimenCycle.done || specimenCycle.timer || reduced()) return;
    var order = specimen.markers.slice(1).concat(specimen.markers[0]);
    var i = 0;
    specimenCycle.timer = setInterval(function () {
      if (currentRoute !== "home" || document.hidden) return;
      var m = order[i++];
      select(specimen, Number(m.getAttribute("data-source")), m, { animate: true });
      if (i >= order.length) stopSpecimenCycle(specimen);
    }, 3200);
  }
  function stopSpecimenCycle(turn) {
    if (turn !== specimen) return;
    clearInterval(specimenCycle.timer);
    specimenCycle.timer = null;
    specimenCycle.done = true;
  }

  /* =========================================================
     9. Evaluation page — every number comes from CFG.EVALUATION
     ========================================================= */

  var evalRendered = false;

  function renderEvaluation() {
    if (evalRendered) return;
    evalRendered = true;
    var E = CFG.EVALUATION;
    if (!E) return;

    $("#eval-flag").hidden = !E.sample;
    if (E.sample) {
      $$("#view-evaluation .section-title").forEach(function (t) {
        t.appendChild(h("span", { class: "tag-sample-inline", text: "Sample data" }));
      });
    }

    renderHitRate(E);
    renderSupport(E.support);
    // The comparison with human labels appears only once a person has labeled answers.
    if (E.judge) renderJudge(E.judge);
    else $("#judge-title").closest(".eval-block").hidden = true;

    var facts = $("#eval-facts");
    [
      ["Questions", String(E.questionCount)],
      ["How they were made", E.questionNote],
      ["Last updated", formatDate(E.updated) + (E.sample ? " · sample" : "")]
    ].forEach(function (f) {
      facts.appendChild(h("div", null, h("dt", { text: f[0] }), h("dd", { text: f[1] })));
    });
  }

  function formatDate(iso) {
    var d = new Date(iso + "T00:00:00");
    if (isNaN(d)) return String(iso || "");
    return d.toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" });
  }

  function renderHitRate(E) {
    var R = E.retrieval;
    var N = E.questionCount;
    var ks = R.ks.slice();
    var k = ks[ks.length - 1];
    var control = $("#k-control");
    var chart = $("#hit-chart");
    var tooltip = h("div", { class: "tooltip", role: "presentation", hidden: true });

    ks.forEach(function (kv) {
      var id = "k-" + kv;
      var input = h("input", { type: "radio", name: "k", id: id, value: kv });
      if (kv === k) input.checked = true;
      input.addEventListener("change", function () { k = kv; update(); });
      control.appendChild(input);
      control.appendChild(h("label", { for: id, text: "Top " + kv }));
    });

    var ticks = h("div", { class: "ticks" });
    [0, 25, 50, 75, 100].forEach(function (v) {
      var s = h("span", { text: v + "%" });
      s.style.left = v + "%";
      ticks.appendChild(s);
    });

    var rows = R.methods.map(function (m) {
      var bar = h("div", { class: "hit-bar" });
      var grid = h("div", { class: "hit-grid" });
      [25, 50, 75, 100].forEach(function (v) { var g = h("span"); g.style.left = v + "%"; grid.appendChild(g); });
      var value = h("div", { class: "hit-value" });
      var row = h("div", { class: "hit-row", tabindex: "0", role: "img" },
        h("div", { class: "hit-name" }, m.name, h("span", { class: "hit-detail", text: m.detail })),
        h("div", { class: "hit-track" }, grid, bar),
        value
      );
      function show() {
        var v = m.hit[k];
        tooltip.textContent = m.name + " · top " + k + " · " + Math.round(v * N) + " of " + N + " questions";
        var cr = chart.getBoundingClientRect(), br = bar.getBoundingClientRect();
        tooltip.style.left = Math.min(Math.max(br.right - cr.left, 110), cr.width - 110) + "px";
        tooltip.style.top = (br.top - cr.top) + "px";
        tooltip.hidden = false;
      }
      function hide() { tooltip.hidden = true; }
      row.addEventListener("mouseenter", show);
      row.addEventListener("focus", show);
      row.addEventListener("mouseleave", hide);
      row.addEventListener("blur", hide);
      chart.appendChild(row);
      return { m: m, bar: bar, value: value, row: row };
    });
    chart.appendChild(h("div", { class: "hit-axis", "aria-hidden": "true" }, h("span"), ticks, h("span")));
    chart.appendChild(tooltip);

    function update() {
      rows.forEach(function (r) {
        var v = r.m.hit[k];
        r.bar.style.width = (v * 100) + "%";
        r.value.textContent = pct(v);
        r.row.setAttribute("aria-label", r.m.name + ": the correct page was in the top " + k + " for " + pct(v) + " of questions, " + Math.round(v * N) + " of " + N + ".");
      });
      tooltip.hidden = true;
    }
    update();

    var table = $("#hit-table");
    var headRow = h("tr", null, h("th", { scope: "col", text: "Method" }));
    ks.forEach(function (kv) { headRow.appendChild(h("th", { scope: "col", text: "Top " + kv })); });
    table.appendChild(h("caption", { class: "sr-only", text: "Hit rate by retrieval method and number of passages returned" }));
    table.appendChild(h("thead", null, headRow));
    var tbody = h("tbody");
    R.methods.forEach(function (m) {
      var tr = h("tr", null, h("th", { scope: "row", text: m.name }));
      ks.forEach(function (kv) { tr.appendChild(h("td", { class: "num", text: pct(m.hit[kv]) })); });
      tbody.appendChild(tr);
    });
    table.appendChild(tbody);
  }

  function renderSupport(S) {
    var root = $("#support-chart");
    var total = S.supported + S.partial + S.unsupported;
    var parts = [
      { label: "Every statement backed", n: S.supported, color: "var(--data-1)" },
      { label: "Partly backed", n: S.partial, color: "var(--data-2)" },
      { label: "Not backed", n: S.unsupported, color: "var(--data-3)" }
    ];
    root.appendChild(h("div", { class: "big-stat" },
      h("span", { class: "big-num", text: pct(S.supported / total) }),
      h("span", { class: "big-label", text: "of " + total + " answers had every statement backed by a passage it cites" })
    ));
    var stack = h("div", { class: "stack", role: "img",
      "aria-label": parts.map(function (p) { return p.label + " " + pct(p.n / total); }).join(", ") });
    var legend = h("ul", { class: "stack-legend" });
    parts.forEach(function (p) {
      var seg = h("span");
      seg.style.flex = p.n + " 1 0";
      seg.style.background = p.color;
      stack.appendChild(seg);
      var key = h("span", { class: "key", "aria-hidden": "true" });
      key.style.background = p.color;
      legend.appendChild(h("li", null, key, h("span", { text: p.label }),
        h("span", { class: "v", text: p.n + " · " + pct(p.n / total) })));
    });
    root.appendChild(stack);
    root.appendChild(legend);
  }

  function renderJudge(J) {
    var root = $("#judge-chart");
    var M = J.matrix;
    var a = M.humanSupported.judgeSupported, b = M.humanSupported.judgeUnsupported;
    var c = M.humanUnsupported.judgeSupported, d = M.humanUnsupported.judgeUnsupported;
    var n = a + b + c + d;
    var po = (a + d) / n;
    var pJudge = (a + c) / n, pHuman = (a + b) / n;
    var pe = pJudge * pHuman + (1 - pJudge) * (1 - pHuman);
    var kappa = pe < 1 ? (po - pe) / (1 - pe) : 1;
    var max = Math.max(a, b, c, d) || 1;

    root.appendChild(h("div", { class: "big-stat" },
      h("span", { class: "big-num", text: pct(po) }),
      h("span", { class: "big-label", text: "agreement between the judge and a person, on " + n + " answers" })
    ));

    function cell(v, agree, label) {
      var strength = 10 + Math.round(72 * v / max);
      var el = h("div", { class: "cell", role: "cell", "aria-label": label + ": " + v },
        h("span", { class: "n", text: String(v) }),
        h("span", { class: "k", text: agree ? "agree" : "disagree" }));
      el.style.background = "color-mix(in srgb, var(--data-1) " + strength + "%, transparent)";
      el.style.color = strength > 50 ? "var(--bg)" : "var(--ink)";
      return el;
    }
    var grid = h("div", { class: "judge-grid", role: "table", "aria-label": "Judge labels compared with human labels" },
      h("div", { role: "row", style: "display:contents" },
        h("div", { class: "h", role: "columnheader" }),
        h("div", { class: "h", role: "columnheader", text: "Judge: supported" }),
        h("div", { class: "h", role: "columnheader", text: "Judge: unsupported" })),
      h("div", { role: "row", style: "display:contents" },
        h("div", { class: "h rh", role: "rowheader", text: "Human: supported" }),
        cell(a, true, "Both say supported"), cell(b, false, "Human supported, judge unsupported")),
      h("div", { role: "row", style: "display:contents" },
        h("div", { class: "h rh", role: "rowheader", text: "Human: unsupported" }),
        cell(c, false, "Human unsupported, judge supported"), cell(d, true, "Both say unsupported"))
    );
    root.appendChild(grid);
    root.appendChild(h("p", { class: "judge-stats" },
      h("span", null, "Cohen's kappa ", h("b", { text: kappa.toFixed(2) })),
      h("span", null, "Judge too lenient ", h("b", { text: String(c) })),
      h("span", null, "Judge too strict ", h("b", { text: String(b) }))
    ));
    root.appendChild(h("p", { class: "section-note", text: "Kappa adjusts agreement for what two raters would reach by chance; 1 is perfect, 0 is chance." }));
  }

  /* =========================================================
     10. Method page, footer, boot
     ========================================================= */

  var pipelineStarted = false;
  function startPipeline() {
    if (pipelineStarted) return;
    pipelineStarted = true;
    if (!reduced()) $("#pipe").classList.add("is-drawing");
  }

  function setupFooter() {
    $$("[data-app-name]").forEach(function (el) { el.textContent = APP; });
    $(".brand").setAttribute("aria-label", APP + " home");

    var links = $("#foot-links");
    var author = safeUrl(CFG.AUTHOR_URL);
    if (CFG.AUTHOR_NAME) {
      links.appendChild(author
        ? h("a", { href: author, target: "_blank", rel: "noopener noreferrer", text: "Built by " + CFG.AUTHOR_NAME })
        : h("span", { text: "Built by " + CFG.AUTHOR_NAME }));
    }
    var code = safeUrl(CFG.SOURCE_CODE_URL);
    if (code) links.appendChild(h("a", { href: code, target: "_blank", rel: "noopener noreferrer", text: "Source code" }));

    if (!MOCK) return;
    $("#demo-controls").hidden = false;
    var select = $("#state-select");
    select.appendChild(h("option", { value: "", text: "Normal behaviour" }));
    MOCK.states.forEach(function (s) {
      var opt = h("option", { value: s.id, text: s.label });
      if (s.id === MOCK.forcedState) opt.selected = true;
      select.appendChild(opt);
    });
    select.addEventListener("change", function () {
      var url = new URL(window.location.href);
      if (select.value) url.searchParams.set("state", select.value);
      else url.searchParams.delete("state");
      url.hash = "";
      window.location.href = url.href;
    });
  }

  var LONG_INPUT = "My teenage son has had acne on his face, chest and back for about two years now. " +
    "He washes twice a day and has tried a few creams from the pharmacy, but it keeps coming back and some spots leave marks. " +
    "I'd like to understand what actually causes acne in the first place, whether food like chocolate or dairy really makes it worse, " +
    "how long it usually lasts in teenagers, what kinds of treatment exist beyond the creams he has already tried, " +
    "and at what point it makes sense to see a doctor or a dermatologist instead of trying more products at home.";

  function bootPreview() {
    var id = MOCK && MOCK.forcedState;
    if (!id) return;
    var route = routeFromHash();
    if (route === "evaluation" || route === "method") return;
    var state = MOCK.states.filter(function (s) { return s.id === id; })[0];

    if (id === "empty_input") {
      homeForm.ta.value = "";
      homeForm.submit();
      return;
    }
    if (id === "long_input") {
      homeForm.ta.value = LONG_INPUT;
      homeForm.update();
      homeForm.submit();
      return;
    }
    var first = submitQuestion(state.question);
    if (id === "history" && state.followUp) {
      first.then(function () { return submitQuestion(state.followUp); });
    }
  }

  function boot() {
    setupFooter();
    buildSpecimen();
    if (window.location.hash === "#/ask" || window.location.hash === "#ask") history.replaceState(null, "", "#/");
    showRoute(routeFromHash(), { initial: true });
    // Start waking the server as soon as the page opens.
    ensureAwake().catch(function () { /* the state is shown when a question is asked */ });
    bootPreview();
  }

  boot();
})();
