/* ══════════════════════════════════════
   حروف من نور — script.js
══════════════════════════════════════ */

const ALL_ARABIC_LETTERS = [
  "ا",
  "ب",
  "ت",
  "ث",
  "ج",
  "ح",
  "خ",
  "د",
  "ذ",
  "ر",
  "ز",
  "س",
  "ش",
  "ص",
  "ض",
  "ط",
  "ظ",
  "ع",
  "غ",
  "ف",
  "ق",
  "ك",
  "ل",
  "م",
  "ن",
  "ه",
  "و",
  "ي",
];

const ROW_LENGTHS = [5, 5, 5, 5, 5];
const QUESTIONS_STORAGE_KEY = "horoof-questions";
const SVG_NS = "http://www.w3.org/2000/svg";
const STATE = { DEFAULT: 0, HIGHLIGHT: 1, BLACK: 2, BROWN: 3 };
const MODE = { CLASSIC: "classic", QUESTIONS: "questions" };

const HOME_KEY = "home_animated";

if (sessionStorage.getItem(HOME_KEY)) {
  // سبق وشافها — شيل الـ animations فوراً
  document.documentElement.classList.add("no-intro");
} else {
  sessionStorage.setItem(HOME_KEY, "1");
}

const homeActions = document.querySelector(".home-actions");
if (homeActions) {
  if (document.documentElement.classList.contains("no-intro")) {
    homeActions.classList.add("anim-done");
  } else {
    homeActions.addEventListener(
      "animationend",
      () => {
        homeActions.classList.add("anim-done");
      },
      { once: true },
    );
  }
}

/* ── Detect page by DOM — works in PWA, local, production ── */
const isGamePage = !!document.getElementById("board");
const isQuestionsPage = !!document.getElementById("questionForm");

let winTimeout = null;

registerServiceWorker();

if (isGamePage) initGamePage();
else if (isQuestionsPage) initQuestionsManagerPage();

/* ════════════════════════════════════
   GAME PAGE
════════════════════════════════════ */
function initGamePage() {
  const appEl = document.querySelector(".app-game");
  const gameLayoutEl = document.getElementById("gameLayout");
  const boardEl = document.getElementById("board");
  const resetBtn = document.getElementById("resetBtn");
  const winMessageEl = document.getElementById("winMessage");
  const panelEl = document.getElementById("questionPanel");
  const panelLetterHex = document.getElementById("panelLetterHex");
  const panelStatus = document.getElementById("panelStatus");
  const panelAnswer = document.getElementById("panelAnswer");
  const revealAnswerBtn = document.getElementById("revealAnswerBtn");
  const newQuestionBtn = document.getElementById("newQuestionBtn");
  const blackScoreBtn = document.getElementById("blackScoreBtn");
  const brownScoreBtn = document.getElementById("brownScoreBtn");
  const blackScoreEl = document.getElementById("blackScore");
  const brownScoreEl = document.getElementById("brownScore");

  if (!boardEl) return;

  /* ── Mode detection — DOM first, then URL ── */
  const urlParams = new URLSearchParams(window.location.search);
  const urlMode = urlParams.get("mode");

  /* Also check if panel exists and was intentionally shown via URL */
  const currentMode =
    urlMode === MODE.QUESTIONS ? MODE.QUESTIONS : MODE.CLASSIC;

  /* Apply mode classes */
  appEl?.classList.add(
    currentMode === MODE.QUESTIONS ? "mode-questions" : "mode-classic",
  );
  gameLayoutEl?.classList.add(
    currentMode === MODE.QUESTIONS ? "layout-questions" : "layout-classic",
  );

  /* Show/hide question panel based on mode ONLY */
  /* Classic: remove panel from DOM entirely */
  if (panelEl) {
    if (currentMode === MODE.QUESTIONS) {
      panelEl.hidden = false;
      panelEl.removeAttribute("hidden");
    } else {
      panelEl.remove();
    }
  }

  /* State */
  let boardState = createInitialState();
  let currentLetters = generateRoundLetters();
  let lastLayoutSignature = matrixSignature(currentLetters);
  let isLocked = false;
  let pathAnimationFrame = null;
  let pathOverlayEl = null;
  let lastTouchEndAt = 0;
  let selectedCellKey = null;
  let shownQuestionIds = new Set();
  let selectedQuestion = null;

  buildBoard();
  updateScoreDisplay();

  resetBtn?.addEventListener("click", resetBoard);
  boardEl.addEventListener("touchend", handleDoubleTapTouchEnd, {
    passive: false,
  });
  window.addEventListener("resize", () => {
    if (pathOverlayEl) clearPathOverlay();
  });

  if (currentMode === MODE.QUESTIONS) {
    revealAnswerBtn?.addEventListener("click", () => {
      if (!selectedQuestion) return;
      const showing = !panelAnswer.hidden;
      panelAnswer.hidden = showing;
      panelAnswer.textContent = showing ? "" : selectedQuestion.answer;
      revealAnswerBtn.textContent = showing ? "عرض الإجابة" : "إخفاء الإجابة";
    });

    newQuestionBtn?.addEventListener("click", () => {
      if (!selectedCellKey) return;
      const { row, col } = parseCellKey(selectedCellKey);
      showQuestionForLetter(currentLetters[row][col], true);
    });

    blackScoreBtn?.addEventListener("click", () =>
      assignSelectedCellToTeam(STATE.BLACK),
    );
    brownScoreBtn?.addEventListener("click", () =>
      assignSelectedCellToTeam(STATE.BROWN),
    );
  }

  /* ── Build board ── */
  function buildBoard() {
    boardEl.innerHTML = "";
    ROW_LENGTHS.forEach((len, row) => {
      const rowEl = document.createElement("div");
      // rowEl.className = `row ${row % 2 === 0 ? "offset-right" : "offset-left"}`;
      rowEl.className = `row ${row % 2 === 1 ? "offset" : ""}`;
      for (let col = 0; col < len; col++) {
        const cell = document.createElement("button");
        cell.type = "button";
        cell.className = "cell";
        cell.dataset.row = row;
        cell.dataset.col = col;
        cell.textContent = currentLetters[row][col];
        cell.setAttribute("aria-label", `حرف ${currentLetters[row][col]}`);
        cell.addEventListener("click", onCellClick);
        const delay = (row * ROW_LENGTHS[0] + col) * 45;
        cell.style.animationDelay = `${delay}ms`;
        cell.classList.add("entering");
        cell.addEventListener(
          "animationend",
          () => {
            cell.classList.remove("entering");
            cell.style.animationDelay = "";
          },
          { once: true },
        );
        rowEl.appendChild(cell);
      }

      boardEl.appendChild(rowEl);
    });
  }

  /* ── Cell click ── */
  function onCellClick(e) {
    if (isLocked) return;
    const cellEl = e.currentTarget;
    const row = Number(cellEl.dataset.row);
    const col = Number(cellEl.dataset.col);

    if (currentMode === MODE.CLASSIC) {
      if (boardState[row][col] === STATE.HIGHLIGHT) {
        boardState[row][col] = STATE.BLACK;
        updateCellVisual(cellEl, STATE.BLACK);
        selectedCellKey = null;
        evaluateWin();
        return;
      }

      if (boardState[row][col] === STATE.BLACK) {
        boardState[row][col] = STATE.BROWN;
        updateCellVisual(cellEl, STATE.BROWN);
        evaluateWin();
        return;
      }

      if (boardState[row][col] === STATE.BROWN) {
        boardState[row][col] = STATE.DEFAULT;
        updateCellVisual(cellEl, STATE.DEFAULT);
        evaluateWin();
        return;
      }

      // DEFAULT → امسح القديم وحدد الجديدة
      if (selectedCellKey) {
        const { row: pr, col: pc } = parseCellKey(selectedCellKey);
        if (boardState[pr][pc] === STATE.HIGHLIGHT) {
          boardState[pr][pc] = STATE.DEFAULT;
          boardEl
            .querySelector(`[data-row="${pr}"][data-col="${pc}"]`)
            ?.classList.remove("highlight");
        }
      }
      selectedCellKey = cellKey(row, col);
      boardState[row][col] = STATE.HIGHLIGHT;
      updateCellVisual(cellEl, STATE.HIGHLIGHT);
      return;
    }

    // وضع QUESTIONS
    const prevKey = selectedCellKey;
    selectedCellKey = cellKey(row, col);

    if (prevKey) {
      const { row: pr, col: pc } = parseCellKey(prevKey);
      if (boardState[pr][pc] === STATE.HIGHLIGHT) {
        boardState[pr][pc] = STATE.DEFAULT;
        boardEl
          .querySelector(`[data-row="${pr}"][data-col="${pc}"]`)
          ?.classList.remove("highlight");
      }
    }

    if (boardState[row][col] === STATE.DEFAULT) {
      boardState[row][col] = STATE.HIGHLIGHT;
      updateCellVisual(cellEl, STATE.HIGHLIGHT);
    }
    updatePanelForSelectedCell(row, col);
  }

  function updateCellVisual(cellEl, value) {
    cellEl.classList.remove("highlight", "black", "brown", "win");
    if (value === STATE.HIGHLIGHT) cellEl.classList.add("highlight");
    if (value === STATE.BLACK) cellEl.classList.add("black");
    if (value === STATE.BROWN) cellEl.classList.add("brown");
  }

  /* ── Win ── */
  function evaluateWin() {
    if (winTimeout) {
      clearTimeout(winTimeout);
      winTimeout = null;
    }

    const bp = findWinningPath(STATE.BLACK);
    if (bp.length) {
      winTimeout = setTimeout(() => endGame("فاز الفريق الأسود", bp), 1500);
      return;
    }
    const brp = findWinningPath(STATE.BROWN);
    if (brp.length) {
      winTimeout = setTimeout(() => endGame("فاز الفريق البني", brp), 1500);
    }
  }

  function findWinningPath(team) {
    const queue = [],
      visited = new Set(),
      parents = new Map();
    if (team === STATE.BLACK) {
      for (let c = 0; c < ROW_LENGTHS[0]; c++) {
        if (boardState[0][c] === team) {
          queue.push([0, c]);
          visited.add(cellKey(0, c));
        }
      }
    } else {
      for (let r = 0; r < ROW_LENGTHS.length; r++) {
        if (boardState[r][0] === team) {
          queue.push([r, 0]);
          visited.add(cellKey(r, 0));
        }
      }
    }
    while (queue.length) {
      const [row, col] = queue.shift();
      const reached =
        team === STATE.BLACK
          ? row === ROW_LENGTHS.length - 1
          : col === ROW_LENGTHS[row] - 1;
      if (reached) return reconstructPath([row, col], parents);
      getHexNeighbors(row, col).forEach(([nr, nc]) => {
        if (boardState[nr][nc] !== team) return;
        const k = cellKey(nr, nc);
        if (visited.has(k)) return;
        visited.add(k);
        parents.set(k, cellKey(row, col));
        queue.push([nr, nc]);
      });
    }
    return [];
  }

  function getHexNeighbors(row, col) {
    const isOffsetRight = row % 2 === 1;
    const offsets = isOffsetRight
      ? [
          [-1, 0],
          [-1, 1],
          [0, -1],
          [0, 1],
          [1, 0],
          [1, 1],
        ]
      : [
          [-1, -1],
          [-1, 0],
          [0, -1],
          [0, 1],
          [1, -1],
          [1, 0],
        ];
    return offsets
      .map(([dr, dc]) => [row + dr, col + dc])
      .filter(
        ([nr, nc]) =>
          nr >= 0 && nr < ROW_LENGTHS.length && nc >= 0 && nc < ROW_LENGTHS[nr],
      );
  }

  function reconstructPath([er, ec], parents) {
    const path = [];
    let k = cellKey(er, ec);
    while (k) {
      const { row, col } = parseCellKey(k);
      path.push([row, col]);
      k = parents.get(k);
    }
    return path.reverse();
  }

  function endGame(message, path) {
    isLocked = true;
    boardEl.classList.add("locked");
    document.getElementById("boardSide").classList.add("game-over"); // ← أضف هذا
    winMessageEl.textContent = message;
    winMessageEl.classList.add("show");
    path.forEach(([r, c]) =>
      boardEl
        .querySelector(`[data-row="${r}"][data-col="${c}"]`)
        ?.classList.add("win"),
    );
    animateWinningPath(path);
  }

  function animateWinningPath(path) {
    clearPathOverlay();
    const pts = getPathPoints(path);
    if (pts.length < 2) return;
    const w = boardEl.clientWidth,
      h = boardEl.clientHeight;
    const svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("class", "path-overlay");
    svg.setAttribute("viewBox", `0 0 ${w} ${h}`);
    svg.setAttribute("width", w);
    svg.setAttribute("height", h);
    const pathEl = document.createElementNS(SVG_NS, "path");
    pathEl.setAttribute(
      "d",
      pts
        .map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`)
        .join(" "),
    );
    pathEl.setAttribute("class", "winning-trace");
    svg.appendChild(pathEl);
    const g = document.createElementNS(SVG_NS, "g");
    g.setAttribute("class", "path-particles");
    pts.forEach(([x, y], i) => {
      const c = document.createElementNS(SVG_NS, "circle");
      c.setAttribute("cx", x.toFixed(1));
      c.setAttribute("cy", y.toFixed(1));
      c.setAttribute("r", "2.5");
      c.style.animationDelay = `${i * 110}ms`;
      g.appendChild(c);
    });
    svg.appendChild(g);
    const mover = document.createElementNS(SVG_NS, "circle");
    mover.setAttribute("r", "4");
    mover.setAttribute("class", "path-mover");
    svg.appendChild(mover);
    boardEl.appendChild(svg);
    pathOverlayEl = svg;
    const total = pathEl.getTotalLength();
    pathEl.style.strokeDasharray = total;
    pathEl.style.strokeDashoffset = total;
    pathEl.getBoundingClientRect();
    const dur = Math.max(900, pts.length * 260);
    pathEl.style.transition = `stroke-dashoffset ${dur}ms ease`;
    pathEl.style.strokeDashoffset = "0";
    const t0 = performance.now();
    const tick = (now) => {
      const p = pathEl.getPointAtLength(total * Math.min((now - t0) / dur, 1));
      mover.setAttribute("cx", p.x.toFixed(1));
      mover.setAttribute("cy", p.y.toFixed(1));
      if (now - t0 < dur) pathAnimationFrame = requestAnimationFrame(tick);
      else pathAnimationFrame = null;
    };
    pathAnimationFrame = requestAnimationFrame(tick);
  }

  function getPathPoints(path) {
    const br = boardEl.getBoundingClientRect();
    return path
      .map(([r, c]) => {
        const cell = boardEl.querySelector(
          `[data-row="${r}"][data-col="${c}"]`,
        );
        if (!cell) return null;
        const cr = cell.getBoundingClientRect();
        return [
          cr.left - br.left + cr.width / 2,
          cr.top - br.top + cr.height / 2,
        ];
      })
      .filter(Boolean);
  }

  function clearPathOverlay() {
    if (pathAnimationFrame) {
      cancelAnimationFrame(pathAnimationFrame);
      pathAnimationFrame = null;
    }
    if (pathOverlayEl) {
      pathOverlayEl.remove();
      pathOverlayEl = null;
    }
  }

  /* ── Reset ── */
  function resetBoard() {
    boardState = createInitialState();
    isLocked = false;
    shownQuestionIds = new Set();
    selectedCellKey = null;
    selectedQuestion = null;
    winMessageEl.textContent = "";
    winMessageEl.classList.remove("show");
    boardEl.classList.remove("locked");
    document.getElementById("boardSide").classList.remove("game-over");
    clearPathOverlay();
    currentLetters = generateRoundLetters(lastLayoutSignature);
    lastLayoutSignature = matrixSignature(currentLetters);
    buildBoard();
    updateScoreDisplay();
    if (currentMode === MODE.QUESTIONS && panelLetterHex) {
      panelLetterHex.textContent = "؟";
      panelStatus.textContent = "اختر خلية لعرض السؤال";
      panelAnswer.hidden = true;
      panelAnswer.textContent = "";
      revealAnswerBtn.textContent = "عرض الإجابة";
    }
    if (winTimeout) {
      clearTimeout(winTimeout);
      winTimeout = null;
    }
  }

  function createInitialState() {
    return ROW_LENGTHS.map((len) => Array(len).fill(STATE.DEFAULT));
  }

  function generateRoundLetters(prevSig = "") {
    let layout, sig;
    do {
      const picked = shuffleArray([...ALL_ARABIC_LETTERS]).slice(0, 27);
      const shuffled = shuffleArray(picked);
      let i = 0;
      layout = ROW_LENGTHS.map((len) => {
        const s = shuffled.slice(i, i + len);
        i += len;
        return s;
      });
      sig = matrixSignature(layout);
    } while (sig === prevSig);
    return layout;
  }

  function matrixSignature(m) {
    return m.flat().join("|");
  }

  function handleDoubleTapTouchEnd(e) {
    const cell = e.target.closest(".cell");
    if (!cell) return;
    const now = Date.now();
    if (now - lastTouchEndAt <= 350) e.preventDefault();
    lastTouchEndAt = now;
  }

  function clearHighlightsForSelection() {
    boardState.forEach((rowVals, r) => {
      rowVals.forEach((v, c) => {
        if (v === STATE.HIGHLIGHT) {
          boardState[r][c] = STATE.DEFAULT;
          boardEl
            .querySelector(`[data-row="${r}"][data-col="${c}"]`)
            ?.classList.remove("highlight", "black", "brown", "win");
        }
      });
    });
  }

  function updatePanelForSelectedCell(row, col) {
    if (!panelLetterHex) return;
    const letter = currentLetters[row][col];
    panelLetterHex.textContent = letter;
    panelAnswer.hidden = true;
    panelAnswer.textContent = "";
    revealAnswerBtn.textContent = "عرض الإجابة";
    showQuestionForLetter(letter, false);
  }

  function showQuestionForLetter(letter, forceNew) {
    const all = loadQuestions().filter((q) => q.letter === letter);
    if (!all.length) {
      selectedQuestion = null;
      panelStatus.textContent = "لا توجد أسئلة لهذا الحرف";
      return;
    }
    const unused = all.filter((q) => !shownQuestionIds.has(q.id));
    if (!unused.length) {
      selectedQuestion = null;
      panelStatus.textContent = "لا توجد أسئلة أخرى";
      return;
    }
    const next = unused[Math.floor(Math.random() * unused.length)];
    selectedQuestion = next;
    shownQuestionIds.add(next.id);
    panelAnswer.hidden = true;
    panelAnswer.textContent = "";
    revealAnswerBtn.textContent = "عرض الإجابة";
    panelStatus.textContent = next.question;
  }

  function assignSelectedCellToTeam(team) {
    if (!selectedCellKey || isLocked) return;
    const { row, col } = parseCellKey(selectedCellKey);
    boardState[row][col] = team;
    boardEl.querySelector(`[data-row="${row}"][data-col="${col}"]`) &&
      updateCellVisual(
        boardEl.querySelector(`[data-row="${row}"][data-col="${col}"]`),
        team,
      );
    updateScoreDisplay();
    evaluateWin();
  }

  function updateScoreDisplay() {
    if (currentMode !== MODE.QUESTIONS || !blackScoreEl) return;
    let black = 0,
      brown = 0;
    boardState.flat().forEach((v) => {
      if (v === STATE.BLACK) black++;
      if (v === STATE.BROWN) brown++;
    });
    blackScoreEl.textContent = black;
    brownScoreEl.textContent = brown;
  }

  function cellKey(r, c) {
    return `${r}-${c}`;
  }
  function parseCellKey(k) {
    const [r, c] = k.split("-").map(Number);
    return { row: r, col: c };
  }
}

/* ════════════════════════════════════
   QUESTIONS MANAGER PAGE
════════════════════════════════════ */
function initQuestionsManagerPage() {
  const form = document.getElementById("questionForm");
  const letterSelect = document.getElementById("letterSelect");
  const questionInput = document.getElementById("questionInput");
  const answerInput = document.getElementById("answerInput");
  const questionsList = document.getElementById("questionsList");

  if (!form || !letterSelect) return;

  /* Populate letter dropdown */
  ALL_ARABIC_LETTERS.forEach((letter) => {
    const opt = document.createElement("option");
    opt.value = letter;
    opt.textContent = letter;
    letterSelect.appendChild(opt);
  });

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const letter = letterSelect.value;
    const question = questionInput.value.trim();
    const answer = answerInput.value.trim();
    if (!letter || !question || !answer) return;
    const payload = {
      id: crypto.randomUUID
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random()}`,
      letter,
      question,
      answer,
    };
    const qs = loadQuestions();
    qs.push(payload);
    saveQuestions(qs);
    form.reset();
    /* Re-select first letter after reset */
    letterSelect.selectedIndex = 0;
    renderList();
  });

  renderList();

  function renderList() {
    const qs = loadQuestions();
    questionsList.innerHTML = "";
    let hasAny = false;
    ALL_ARABIC_LETTERS.forEach((letter) => {
      const group = qs.filter((q) => q.letter === letter);
      if (!group.length) return;
      hasAny = true;
      const sec = document.createElement("section");
      sec.className = "question-group";
      const h3 = document.createElement("h3");
      h3.textContent = `الحرف: ${letter} (${group.length})`;
      sec.appendChild(h3);
      group.forEach((item) => {
        const art = document.createElement("article");
        art.className = "question-item";
        art.innerHTML = `<p><strong>س:</strong> ${escapeHtml(item.question)}</p><p><strong>ج:</strong> ${escapeHtml(item.answer)}</p>`;
        const del = document.createElement("button");
        del.type = "button";
        del.className = "delete-btn";
        del.textContent = "حذف";
        del.addEventListener("click", () => {
          saveQuestions(loadQuestions().filter((q) => q.id !== item.id));
          renderList();
        });
        art.appendChild(del);
        sec.appendChild(art);
      });
      questionsList.appendChild(sec);
    });
    if (!hasAny)
      questionsList.innerHTML =
        "<p class='empty-note'>لا توجد أسئلة محفوظة حالياً.</p>";
  }
}

/* ════════════════════════════════════
   SHARED
════════════════════════════════════ */
function loadQuestions() {
  try {
    const r = localStorage.getItem(QUESTIONS_STORAGE_KEY);
    return r ? JSON.parse(r) : [];
  } catch {
    return [];
  }
}
function saveQuestions(qs) {
  localStorage.setItem(QUESTIONS_STORAGE_KEY, JSON.stringify(qs));
}
function escapeHtml(t) {
  return t
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}
function shuffleArray(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}
function registerServiceWorker() {
  if (!("serviceWorker" in navigator)) return;
  window.addEventListener("load", () => {
    navigator.serviceWorker
      .register("./service-worker.js")
      .then((reg) => {
        reg.addEventListener("updatefound", () => {
          const sw = reg.installing;
          sw?.addEventListener("statechange", () => {
            if (
              sw.state === "installed" &&
              navigator.serviceWorker.controller
            ) {
              sw.postMessage("skipWaiting");
              window.location.reload();
            }
          });
        });
      })
      .catch(() => {});
  });
}
