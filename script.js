/* Quintle — a five-letter word game.
   No dependencies, no build step. State lives in localStorage. */

(function () {
  "use strict";

  const ROWS = 6;
  const COLS = 5;
  const EPOCH = Date.UTC(2026, 0, 1); // puzzle #1 = 1 Jan 2026 (UTC)
  const STORE_GAME = "quintle.game.v1";
  const STORE_STATS = "quintle.stats.v1";
  const STORE_THEME = "quintle.theme.v1";
  const STORE_SEEN_HELP = "quintle.seenhelp.v1";

  const KEY_LAYOUT = [
    ["q", "w", "e", "r", "t", "y", "u", "i", "o", "p"],
    ["spacer", "a", "s", "d", "f", "g", "h", "j", "k", "l", "spacer"],
    ["enter", "z", "x", "c", "v", "b", "n", "m", "back"]
  ];

  const el = {
    board: document.getElementById("board"),
    keyboard: document.getElementById("keyboard"),
    toasts: document.getElementById("toast-container"),
    helpModal: document.getElementById("help-modal"),
    statsModal: document.getElementById("stats-modal"),
    dist: document.getElementById("dist"),
    countdown: document.getElementById("countdown")
  };

  /* ---------- state ---------- */

  let state = {
    answer: "",
    guesses: [],   // array of strings already submitted
    current: "",   // the row being typed
    status: "playing", // playing | won | lost
    puzzle: null,  // puzzle number, or null in practice mode
    practice: false,
    locked: false  // true while tiles are animating
  };

  /* ---------- puzzle selection ---------- */

  function puzzleNumber(date) {
    const today = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
    return Math.floor((today - EPOCH) / 86400000) + 1;
  }

  /* A seeded shuffle of the answer list, so the order is identical for every
     player, is not alphabetical, and repeats no word until the list runs out. */
  let ORDER = null;

  function buildOrder() {
    let seed = 20260101;
    const rand = function () {
      // mulberry32
      seed = (seed + 0x6D2B79F5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const arr = ANSWER_LIST.slice();
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      const tmp = arr[i];
      arr[i] = arr[j];
      arr[j] = tmp;
    }
    return arr;
  }

  function answerFor(n) {
    if (!ORDER) ORDER = buildOrder();
    const i = ((n - 1) % ORDER.length + ORDER.length) % ORDER.length;
    return ORDER[i];
  }

  function randomAnswer() {
    return ANSWER_LIST[Math.floor(Math.random() * ANSWER_LIST.length)];
  }

  /* ---------- persistence ---------- */

  function read(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (e) {
      return fallback;
    }
  }

  function write(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch (e) { /* private browsing, quota — play on without saving */ }
  }

  function blankStats() {
    return { played: 0, wins: 0, streak: 0, max: 0, dist: [0, 0, 0, 0, 0, 0], lastPuzzle: null };
  }

  function getStats() {
    const s = read(STORE_STATS, null);
    if (!s || !Array.isArray(s.dist) || s.dist.length !== ROWS) return blankStats();
    return s;
  }

  function saveGame() {
    if (state.practice) return;
    write(STORE_GAME, {
      puzzle: state.puzzle,
      guesses: state.guesses,
      status: state.status
    });
  }

  function recordResult(won, rowsUsed) {
    if (state.practice) return;
    const stats = getStats();
    if (stats.lastPuzzle === state.puzzle) return; // already counted
    stats.played += 1;
    if (won) {
      stats.wins += 1;
      stats.dist[rowsUsed - 1] += 1;
      stats.streak = stats.lastPuzzle === state.puzzle - 1 ? stats.streak + 1 : 1;
      stats.max = Math.max(stats.max, stats.streak);
    } else {
      stats.streak = 0;
    }
    stats.lastPuzzle = state.puzzle;
    write(STORE_STATS, stats);
  }

  /* ---------- rendering ---------- */

  function buildBoard() {
    el.board.innerHTML = "";
    for (let r = 0; r < ROWS; r++) {
      const row = document.createElement("div");
      row.className = "row";
      row.dataset.row = String(r);
      for (let c = 0; c < COLS; c++) {
        const tile = document.createElement("div");
        tile.className = "tile";
        tile.dataset.col = String(c);
        tile.setAttribute("role", "gridcell");
        row.appendChild(tile);
      }
      el.board.appendChild(row);
    }
  }

  function buildKeyboard() {
    el.keyboard.innerHTML = "";
    KEY_LAYOUT.forEach(function (rowKeys) {
      const row = document.createElement("div");
      row.className = "krow";
      rowKeys.forEach(function (k) {
        if (k === "spacer") {
          const sp = document.createElement("div");
          sp.className = "key spacer";
          row.appendChild(sp);
          return;
        }
        const btn = document.createElement("button");
        btn.className = "key" + (k === "enter" || k === "back" ? " wide" : "");
        btn.dataset.key = k;
        btn.type = "button";
        btn.textContent = k === "back" ? "⌫" : k === "enter" ? "Enter" : k;
        btn.setAttribute("aria-label", k === "back" ? "Backspace" : k);
        row.appendChild(btn);
      });
      el.keyboard.appendChild(row);
    });
  }

  function resetKeyboard() {
    el.keyboard.querySelectorAll(".key").forEach(function (k) {
      k.classList.remove("correct", "present", "absent");
    });
  }

  function rowEl(i) { return el.board.children[i]; }

  function paintCurrentRow() {
    const row = rowEl(state.guesses.length);
    if (!row) return;
    for (let c = 0; c < COLS; c++) {
      const tile = row.children[c];
      const ch = state.current[c];
      const had = tile.textContent;
      tile.textContent = ch ? ch.toUpperCase() : "";
      tile.classList.toggle("filled", Boolean(ch));
      if (ch && !had) {
        tile.classList.remove("filled");
        void tile.offsetWidth; // restart the pop animation
        tile.classList.add("filled");
      }
    }
  }

  /* Standard two-pass scoring: exact matches first, then letters that are
     present elsewhere, limited by how many of that letter the answer holds. */
  function score(guess, answer) {
    const result = new Array(COLS).fill("absent");
    const pool = {};
    for (let i = 0; i < COLS; i++) {
      if (guess[i] === answer[i]) {
        result[i] = "correct";
      } else {
        pool[answer[i]] = (pool[answer[i]] || 0) + 1;
      }
    }
    for (let i = 0; i < COLS; i++) {
      if (result[i] === "correct") continue;
      const ch = guess[i];
      if (pool[ch] > 0) {
        result[i] = "present";
        pool[ch] -= 1;
      }
    }
    return result;
  }

  const RANK = { absent: 0, present: 1, correct: 2 };

  function paintKey(letter, verdict) {
    const key = el.keyboard.querySelector('[data-key="' + letter + '"]');
    if (!key) return;
    const existing = ["correct", "present", "absent"].find(function (c) {
      return key.classList.contains(c);
    });
    if (existing && RANK[existing] >= RANK[verdict]) return;
    key.classList.remove("correct", "present", "absent");
    key.classList.add(verdict);
  }

  function revealRow(index, guess, verdicts, animate) {
    const row = rowEl(index);
    const step = animate ? 300 : 0;
    const midpoint = 290; // half of the .58s flip, when the tile is edge-on
    verdicts.forEach(function (verdict, c) {
      const tile = row.children[c];
      tile.textContent = guess[c].toUpperCase();
      const apply = function () {
        tile.classList.add(verdict);
        paintKey(guess[c], verdict);
      };
      if (animate) {
        tile.style.animationDelay = (c * step) + "ms";
        tile.classList.add("reveal");
        setTimeout(apply, c * step + midpoint);
      } else {
        tile.classList.remove("filled");
        apply();
      }
    });
    return animate ? (COLS - 1) * step + 580 : 0;
  }

  /* ---------- feedback ---------- */

  function toast(message, ms) {
    const node = document.createElement("div");
    node.className = "toast";
    node.textContent = message;
    el.toasts.appendChild(node);
    setTimeout(function () {
      node.classList.add("out");
      setTimeout(function () { node.remove(); }, 300);
    }, ms || 1400);
  }

  function shakeRow() {
    const row = rowEl(state.guesses.length);
    if (!row) return;
    row.classList.add("shake");
    setTimeout(function () { row.classList.remove("shake"); }, 500);
  }

  /* ---------- input ---------- */

  function addLetter(ch) {
    if (state.status !== "playing" || state.locked) return;
    if (state.current.length >= COLS) return;
    state.current += ch;
    paintCurrentRow();
  }

  function removeLetter() {
    if (state.status !== "playing" || state.locked) return;
    state.current = state.current.slice(0, -1);
    paintCurrentRow();
  }

  function submitGuess() {
    if (state.status !== "playing" || state.locked) return;
    const guess = state.current;

    if (guess.length < COLS) {
      toast("Not enough letters");
      shakeRow();
      return;
    }
    if (!VALID_GUESSES.has(guess)) {
      toast("Not in word list");
      shakeRow();
      return;
    }

    const index = state.guesses.length;
    const verdicts = score(guess, state.answer);
    state.guesses.push(guess);
    state.current = "";
    state.locked = true;

    const wait = revealRow(index, guess, verdicts, true);

    setTimeout(function () {
      state.locked = false;
      if (guess === state.answer) {
        state.status = "won";
        saveGame();
        recordResult(true, state.guesses.length);
        rowEl(index).classList.add("bounce");
        const praise = ["Remarkable", "Excellent", "Very good", "Nicely done", "Got there", "Just in time"];
        toast(praise[state.guesses.length - 1], 2400);
        setTimeout(function () { openStats(); }, 2000);
      } else if (state.guesses.length === ROWS) {
        state.status = "lost";
        saveGame();
        recordResult(false, 0);
        toast(state.answer.toUpperCase(), 3400);
        setTimeout(function () { openStats(); }, 2400);
      } else {
        saveGame();
      }
    }, wait);
  }

  function handleKey(key) {
    if (key === "enter") return submitGuess();
    if (key === "back") return removeLetter();
    if (/^[a-z]$/.test(key)) return addLetter(key);
  }

  /* ---------- stats panel ---------- */

  function renderStats() {
    const stats = getStats();
    document.getElementById("st-played").textContent = stats.played;
    document.getElementById("st-win").textContent =
      stats.played ? Math.round((stats.wins / stats.played) * 100) : 0;
    document.getElementById("st-streak").textContent = stats.streak;
    document.getElementById("st-max").textContent = stats.max;

    const peak = Math.max.apply(null, stats.dist.concat([1]));
    const highlight = state.status === "won" && !state.practice ? state.guesses.length : -1;
    el.dist.innerHTML = "";
    stats.dist.forEach(function (count, i) {
      const row = document.createElement("div");
      row.className = "dist-row";
      const n = document.createElement("div");
      n.className = "n";
      n.textContent = String(i + 1);
      const bar = document.createElement("div");
      bar.className = "bar" + (i + 1 === highlight ? " hl" : "");
      bar.style.width = Math.max(7, Math.round((count / peak) * 100)) + "%";
      bar.textContent = String(count);
      row.appendChild(n);
      row.appendChild(bar);
      el.dist.appendChild(row);
    });
  }

  function shareText() {
    const label = state.practice ? "practice" : "#" + state.puzzle;
    const head = "Quintle " + label + " " +
      (state.status === "won" ? state.guesses.length : "X") + "/" + ROWS;
    const grid = state.guesses.map(function (g) {
      return score(g, state.answer).map(function (v) {
        return v === "correct" ? "🟩" : v === "present" ? "🟨" : "⬛";
      }).join("");
    }).join("\n");
    return head + "\n\n" + grid;
  }

  function doShare() {
    if (state.status === "playing") {
      toast("Finish the puzzle first");
      return;
    }
    const text = shareText();
    if (navigator.share && /Mobi|Android/i.test(navigator.userAgent)) {
      navigator.share({ text: text }).catch(function () { });
      return;
    }
    if (navigator.clipboard) {
      navigator.clipboard.writeText(text).then(
        function () { toast("Copied to clipboard"); },
        function () { toast("Copy failed"); }
      );
    } else {
      toast("Copy failed");
    }
  }

  let countdownTimer = null;

  function startCountdown() {
    const tick = function () {
      const now = new Date();
      const next = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1);
      let secs = Math.max(0, Math.floor((next - now.getTime()) / 1000));
      const h = String(Math.floor(secs / 3600)).padStart(2, "0");
      const m = String(Math.floor((secs % 3600) / 60)).padStart(2, "0");
      const s = String(secs % 60).padStart(2, "0");
      el.countdown.textContent = h + ":" + m + ":" + s;
    };
    tick();
    clearInterval(countdownTimer);
    countdownTimer = setInterval(tick, 1000);
  }

  /* ---------- modals ---------- */

  function openModal(node) {
    node.hidden = false;
  }

  function closeModal(node) {
    node.hidden = true;
    if (node === el.statsModal) clearInterval(countdownTimer);
  }

  function openStats() {
    renderStats();
    startCountdown();
    openModal(el.statsModal);
  }

  /* ---------- theme ---------- */

  function applyTheme(theme) {
    document.body.classList.toggle("light", theme === "light");
    document.querySelector('meta[name="theme-color"]')
      .setAttribute("content", theme === "light" ? "#fbfbf9" : "#14181d");
    write(STORE_THEME, theme);
  }

  /* ---------- game setup ---------- */

  function startDaily() {
    const n = puzzleNumber(new Date());
    state = {
      answer: answerFor(n),
      guesses: [],
      current: "",
      status: "playing",
      puzzle: n,
      practice: false,
      locked: false
    };

    const saved = read(STORE_GAME, null);
    if (saved && saved.puzzle === n && Array.isArray(saved.guesses)) {
      state.guesses = saved.guesses.filter(function (g) {
        return typeof g === "string" && g.length === COLS;
      }).slice(0, ROWS);
      state.status = saved.status === "won" || saved.status === "lost" ? saved.status : "playing";
    }

    buildBoard();
    resetKeyboard();
    state.guesses.forEach(function (g, i) {
      revealRow(i, g, score(g, state.answer), false);
    });

    if (state.status !== "playing") {
      setTimeout(openStats, 350);
    }
  }

  function startPractice() {
    state = {
      answer: randomAnswer(),
      guesses: [],
      current: "",
      status: "playing",
      puzzle: null,
      practice: true,
      locked: false
    };
    buildBoard();
    resetKeyboard();
    closeModal(el.statsModal);
    toast("Practice round");
  }

  /* ---------- wiring ---------- */

  function init() {
    buildKeyboard();
    applyTheme(read(STORE_THEME, "dark"));
    startDaily();

    el.keyboard.addEventListener("click", function (e) {
      const btn = e.target.closest("[data-key]");
      if (btn) handleKey(btn.dataset.key);
    });

    document.addEventListener("keydown", function (e) {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const open = !el.helpModal.hidden || !el.statsModal.hidden;
      if (e.key === "Escape") {
        closeModal(el.helpModal);
        closeModal(el.statsModal);
        return;
      }
      if (open) return;
      if (e.key === "Enter") { e.preventDefault(); return handleKey("enter"); }
      if (e.key === "Backspace") { e.preventDefault(); return handleKey("back"); }
      const k = e.key.toLowerCase();
      if (/^[a-z]$/.test(k)) handleKey(k);
    });

    document.getElementById("help-btn").addEventListener("click", function () {
      openModal(el.helpModal);
    });
    document.getElementById("stats-btn").addEventListener("click", openStats);
    document.getElementById("share-btn").addEventListener("click", doShare);
    document.getElementById("practice-btn").addEventListener("click", startPractice);
    document.getElementById("theme-btn").addEventListener("click", function () {
      applyTheme(document.body.classList.contains("light") ? "dark" : "light");
    });

    document.querySelectorAll(".modal-backdrop").forEach(function (backdrop) {
      backdrop.addEventListener("click", function (e) {
        if (e.target === backdrop || e.target.hasAttribute("data-close")) {
          closeModal(backdrop);
        }
      });
    });

    if (!read(STORE_SEEN_HELP, false)) {
      openModal(el.helpModal);
      write(STORE_SEEN_HELP, true);
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
