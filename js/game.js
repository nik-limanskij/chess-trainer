import { PIECE_POINTS, PIECE_NAMES, POOL, DIFFICULTIES, TIME_MODES, TRAININGS } from "./config.js";
import { createMoveEngine, mulberry32, dateSeed } from "./moves.js";
import { pieceSVG } from "./pieces.js";
import * as audio from "./audio.js";
import {
  getBest, setBest, pushHistory, touchStreak, getStats, saveStats,
  evaluateAchievements, setDailyBest, todayISO, getStreak,
  getHapticOn, getSoftThreatsOn
} from "./progress.js";
import { startGameSession } from "./stats.js";

/**
 * @param {object} ui — DOM-колбэки и элементы
 * @param {() => {timeModeId:string, difficultyId:string, trainingId:string, daily:boolean}} getSettings
 * @param {object} tg
 */
export function createGame(ui, getSettings, tg) {
  let pieces = [];
  const engine = createMoveEngine(() => pieces);
  const { inBoard, at, pieceMoves, threatensWhite, threatMap } = engine;

  let selected = null;
  let legal = { moves: [], caps: [] };
  let lastMove = null;
  let score = 0;
  let running = false;
  let turn = "w";
  let busy = false;
  let pendingClick = null;
  let best = getBest();
  let timeLeft = 90;
  let timerId = null;
  let helpPaused = false;
  let userPaused = false;
  let gameStartedAt = 0;
  let sessionPromise = null;
  let capturesCount = 0;
  let scoreFromCaptures = 0;
  let gainedPts = 0;
  let lostPts = 0;
  let lossesCount = 0;
  let queensTaken = 0;
  let rand = Math.random;
  let cfg = DIFFICULTIES.normal;
  let timeMode = TIME_MODES["90"];
  let training = TRAININGS.normal;
  let dailyMode = false;
  let showThreats = false;
  let hintsLeft = 1;
  let boardResetsLeft = 1;
  let undosLeft = 1;
  let pendingUndoSnap = null;
  let undoSnapshot = null;
  let moveLog = [];
  let replayFrames = [];
  let lastTickSec = null;
  let animCapture = false;
  let animSlide = false;
  let replayTimer = null;

  function haptic(kind) {
    if (!getHapticOn() || !tg || !tg.HapticFeedback) return;
    if (kind === "capture") tg.HapticFeedback.notificationOccurred("success");
    else if (kind === "loss") tg.HapticFeedback.notificationOccurred("error");
    else if (kind === "end") tg.HapticFeedback.notificationOccurred("warning");
  }

  function pushFrame(note) {
    replayFrames.push({
      note: note || "",
      score,
      pieces: pieces.map(p => ({ r: p.r, c: p.c, color: p.color, type: p.type, justSpawned: !!p.justSpawned })),
      lastMove: lastMove
        ? { from: { ...lastMove.from }, to: { ...lastMove.to } }
        : null,
      animCapture: !!animCapture
    });
    if (replayFrames.length > 48) replayFrames.shift();
  }

  function maybePromote(p) {
    if (p.type === "p" && ((p.color === "w" && p.r === 0) || (p.color === "b" && p.r === 7))) {
      p.type = "q";
      p.justSpawned = false;
      return true;
    }
    return false;
  }

  function randCell(taken) {
    for (let i = 0; i < 200; i++) {
      const r = Math.floor(rand() * 8), c = Math.floor(rand() * 8);
      if (!taken.some(t => t.r === r && t.c === c)) return { r, c };
    }
    return { r: 0, c: 0 };
  }

  function updateHud() {
    const threats = running ? threatMap().threatened.size : 0;
    ui.setHud({
      score,
      timeLeft: timeMode.seconds == null ? "∞" : timeLeft,
      timeDanger: timeMode.seconds != null && timeLeft <= 10,
      wcount: pieces.filter(p => p.color === "w").length,
      bcount: pieces.filter(p => p.color === "b").length,
      threats,
      best
    });
  }

  function takeSnapshot() {
    return {
      pieces: pieces.map(p => ({ ...p })),
      score,
      scoreFromCaptures,
      capturesCount,
      gainedPts,
      lostPts,
      lossesCount,
      queensTaken,
      lastMove: lastMove ? { from: { ...lastMove.from }, to: { ...lastMove.to } } : null
    };
  }

  function restoreSnapshot(snap) {
    pieces = snap.pieces.map(p => ({ ...p }));
    score = snap.score;
    scoreFromCaptures = snap.scoreFromCaptures;
    capturesCount = snap.capturesCount;
    gainedPts = snap.gainedPts;
    lostPts = snap.lostPts;
    lossesCount = snap.lossesCount;
    queensTaken = snap.queensTaken;
    lastMove = snap.lastMove;
    selected = null;
    legal = { moves: [], caps: [] };
    pendingClick = null;
    animCapture = false;
    animSlide = false;
    turn = "w";
    setBusy(false);
  }

  function render(opts) {
    const interactive = !(opts && opts.replay);
    const map = running || (opts && opts.replay) ? threatMap() : { threatened: new Set(), attackers: new Set() };
    const softOn = getSoftThreatsOn() && running && !showThreats;
    const boardEl = ui.boardEl;
    boardEl.innerHTML = "";
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const sq = document.createElement("div");
        const key = r + "," + c;
        sq.className = "sq " + ((r + c) % 2 ? "dark" : "light");
        sq.dataset.r = r;
        sq.dataset.c = c;
        if (lastMove) {
          if (lastMove.from.r === r && lastMove.from.c === c) sq.classList.add("lastfrom");
          if (lastMove.to.r === r && lastMove.to.c === c) {
            sq.classList.add("lastto");
            if (animCapture) sq.classList.add("anim-cap");
            else if (animSlide) {
              sq.classList.add("anim-slide");
              const dy = (lastMove.from.r - lastMove.to.r) * 100;
              const dx = (lastMove.from.c - lastMove.to.c) * 100;
              sq.style.setProperty("--dx", dx + "%");
              sq.style.setProperty("--dy", dy + "%");
            }
          }
        }
        if (interactive && selected && selected.r === r && selected.c === c) sq.classList.add("sel");
        if (interactive && selected) {
          if (!training.capturesOnly && legal.moves.some(m => m[0] === r && m[1] === c)) sq.classList.add("move");
          if (legal.caps.some(m => m[0] === r && m[1] === c)) sq.classList.add("cap");
        }
        if (showThreats && map.threatened.has(key)) sq.classList.add("threat");
        else if (softOn && map.threatened.has(key)) sq.classList.add("soft-threat");
        if (showThreats && map.attackers.has(key)) sq.classList.add("attacker");

        const p = at(r, c);
        if (p) {
          sq.innerHTML = pieceSVG(p.color, p.type);
          sq.title = (p.color === "w" ? "Белый " : "Чёрный ") + PIECE_NAMES[p.type];
        }
        if (interactive) sq.addEventListener("click", onSquareClick);
        boardEl.appendChild(sq);
      }
    }
  }

  function setBusy(v) {
    busy = v;
    if (!busy && pendingClick && running) {
      const { r, c } = pendingClick;
      pendingClick = null;
      handleSquare(r, c);
    }
  }

  function onSquareClick(e) {
    if (!running || userPaused ||
        ui.helpOpen() ||
        ui.lbOpen() ||
        ui.settingsOpen() ||
        (ui.progressOpen && ui.progressOpen())) return;
    const r = +e.currentTarget.dataset.r;
    const c = +e.currentTarget.dataset.c;
    if (busy) {
      pendingClick = { r, c };
      return;
    }
    handleSquare(r, c);
  }

  function handleSquare(r, c) {
    const p = at(r, c);

    // Клик по чёрному: если выбранная белая его бьёт — всегда взятие
    // (пересчитываем legal, чтобы не ловить устаревшие подсказки)
    if (selected && p && p.color === "b") {
      const mover = at(selected.r, selected.c);
      if (mover && mover.color === "w") {
        legal = pieceMoves(mover);
        if (legal.caps.some(m => m[0] === r && m[1] === c)) {
          doPlayerCapture(r, c);
          return;
        }
      }
    }

    if (selected) {
      const mover = at(selected.r, selected.c);
      if (mover) legal = pieceMoves(mover);

      if (legal.caps.some(m => m[0] === r && m[1] === c)) {
        doPlayerCapture(r, c);
        return;
      }
      if (!training.capturesOnly && legal.moves.some(m => m[0] === r && m[1] === c)) {
        const from = { r: selected.r, c: selected.c };
        const piece = at(from.r, from.c);
        if (!piece) {
          selected = null;
          legal = { moves: [], caps: [] };
          render();
          return;
        }
        pendingUndoSnap = takeSnapshot();
        lastMove = { from, to: { r, c } };
        animCapture = false;
        animSlide = true;
        piece.r = r; piece.c = c;
        moveLog.push({ t: Date.now(), kind: "move", from, to: { r, c }, type: piece.type });
        selected = null;
        legal = { moves: [], caps: [] };
        turn = "b";
        ui.setStatus(maybePromote(piece)
          ? "Пешка дошла до края — теперь это ферзь! Ход чёрных…"
          : "Ход чёрных…");
        render();
        updateHud();
        pushFrame("ход");
        setTimeout(() => { animSlide = false; }, 240);
        setTimeout(aiMove, cfg.aiDelay);
        return;
      }
      if (training.capturesOnly && legal.moves.some(m => m[0] === r && m[1] === c)) {
        ui.setStatus("Режим «Только взятия»: ходи взятием.");
        return;
      }
    }

    // Клик по чёрному без выбора: автовыбор единственной белой, которая бьёт
    if (p && p.color === "b") {
      const attackers = pieces.filter(w => {
        if (w.color !== "w") return false;
        return pieceMoves(w).caps.some(m => m[0] === r && m[1] === c);
      });
      if (attackers.length === 1) {
        selected = { r: attackers[0].r, c: attackers[0].c };
        legal = pieceMoves(attackers[0]);
        doPlayerCapture(r, c);
        return;
      }
      if (attackers.length > 1) {
        ui.setStatus("Несколько фигур бьют сюда — сначала выбери, кем брать.");
        return;
      }
    }

    if (p && p.color === "w") {
      selected = { r, c };
      legal = pieceMoves(p);
      render();
    } else {
      selected = null;
      legal = { moves: [], caps: [] };
      render();
    }
  }

  function doPlayerCapture(r, c) {
    const victim = at(r, c);
    if (!victim || victim.color === "w") {
      ui.setStatus("Некого брать на этой клетке.");
      return;
    }
    const capturer = selected ? at(selected.r, selected.c) : null;
    if (!capturer || capturer.color !== "w") {
      ui.setStatus("Сначала выбери свою фигуру.");
      return;
    }
    const pts = PIECE_POINTS[victim.type];
    const from = { r: capturer.r, c: capturer.c };

    pendingUndoSnap = takeSnapshot();
    score += pts;
    scoreFromCaptures += pts;
    capturesCount++;
    gainedPts += pts;
    if (victim.type === "q") queensTaken++;

    // Сначала снимаем жертву и ставим свою, ПОТОМ спавн —
    // иначе новая чёрная могла появиться на клетке взятия (две фигуры в одной).
    pieces = pieces.filter(p => p !== victim);
    capturer.r = r;
    capturer.c = c;
    spawnPiece("b");
    haptic("capture");
    audio.soundCapture();

    lastMove = { from, to: { r, c } };
    animCapture = true;
    animSlide = false;
    moveLog.push({ t: Date.now(), kind: "capture", from, to: { r, c }, pts, type: victim.type });
    selected = null;
    legal = { moves: [], caps: [] };

    const promoted = maybePromote(capturer);
    ui.setStatus(
      `Съел чёрного (${PIECE_NAMES[victim.type]}): <span class="value">+${pts}</span>` +
      (promoted ? " — пешка стала ферзём!" : "")
    );
    turn = "b";
    updateHud();
    render();
    pushFrame("+" + pts);
    setTimeout(() => { animCapture = false; }, 350);
    if (running) setTimeout(aiMove, cfg.aiDelay);
  }

  function spawnPiece(color) {
    const type = POOL[Math.floor(rand() * POOL.length)];
    const forbid = type === "p" ? (color === "w" ? 7 : 0) : -1;
    const empty = [];
    for (let r = 0; r < 8; r++)
      for (let c = 0; c < 8; c++)
        if (!at(r, c) && r !== forbid) empty.push([r, c]);
    if (!empty.length) return;
    const [r, c] = empty[Math.floor(rand() * empty.length)];
    const piece = { r, c, color, type, justSpawned: true };
    maybePromote(piece);
    pieces.push(piece);
  }

  function sealUndoPoint() {
    if (pendingUndoSnap) {
      undoSnapshot = pendingUndoSnap;
      pendingUndoSnap = null;
      if (ui.setUndoState) ui.setUndoState(undosLeft);
    }
  }

  function undoLastTurn() {
    if (!running || userPaused || busy) {
      ui.setStatus(busy ? "Подожди ход чёрных." : "Отмена недоступна.");
      return false;
    }
    if (undosLeft <= 0 || !undoSnapshot) {
      ui.setStatus("Отмена уже использована или нечего откатывать.");
      return false;
    }
    undosLeft--;
    restoreSnapshot(undoSnapshot);
    undoSnapshot = null;
    pendingUndoSnap = null;
    moveLog.push({ t: Date.now(), kind: "undo" });
    pushFrame("отмена");
    if (ui.setUndoState) ui.setUndoState(undosLeft);
    ui.setStatus("↩ Ход отменён (1 раз за партию).");
    updateHud();
    render();
    return true;
  }

  function aiMove() {
    if (!running || userPaused) return;
    setBusy(true);

    const collectCaptures = (pool) => {
      const caps = [];
      for (const p of pool) {
        const { caps: cc } = pieceMoves(p);
        for (const [r, c] of cc) {
          const t = at(r, c);
          if (t && t.color === "w") caps.push({ p, r, c, victim: t });
        }
      }
      return caps;
    };
    const collectMoves = (pool) => {
      const mv = [];
      for (const p of pool) {
        const { moves } = pieceMoves(p);
        for (const [r, c] of moves) mv.push({ p, r, c });
      }
      return mv;
    };

    let movable = pieces.filter(x => x.color === "b" && !x.justSpawned);
    let captures = collectCaptures(movable);

    if (!captures.length && !collectMoves(movable).length) {
      movable = pieces.filter(x => x.color === "b");
      captures = collectCaptures(movable);
    }

    const aggro = training.defenseFocus ? Math.min(1, cfg.aiAggro + 0.2) : cfg.aiAggro;

    if (captures.length) {
      const maxValue = Math.max(...captures.map(x => PIECE_POINTS[x.victim.type]));
      const top = captures.filter(x => PIECE_POINTS[x.victim.type] === maxValue);
      const pick = top[Math.floor(Math.random() * top.length)];
      aiCapture(pick);
      return;
    }

    // режим защиты: ИИ всегда пытается напасть, если есть агрессивный ход
    const allMoves = collectMoves(movable);
    if (!allMoves.length) {
      setBusy(false);
      turn = "w";
      sealUndoPoint();
      ui.setStatus("Чёрные полностью заблокированы. Твой ход!");
      return;
    }

    const aggressive = allMoves.filter(m => {
      const snapshot = pieces.map(x => ({ ...x }));
      const mover = snapshot.find(x => x.r === m.p.r && x.c === m.p.c);
      mover.r = m.r; mover.c = m.c;
      const saved = pieces;
      pieces = snapshot;
      const threat = threatensWhite(mover) !== null;
      pieces = saved;
      return threat;
    });

    let choice;
    if (aggressive.length && (training.defenseFocus || Math.random() < aggro)) {
      choice = aggressive[Math.floor(Math.random() * aggressive.length)];
    } else {
      choice = allMoves[Math.floor(Math.random() * allMoves.length)];
    }

    const mover = at(choice.p.r, choice.p.c);
    lastMove = { from: { r: mover.r, c: mover.c }, to: { r: choice.r, c: choice.c } };
    animCapture = false;
    animSlide = true;
    mover.r = choice.r; mover.c = choice.c;
    mover.justSpawned = false;
    const promoted = maybePromote(mover);
    setBusy(false);
    turn = "w";
    ui.setStatus(promoted
      ? "Чёрная пешка прошла доску и стала ферзём. Осторожнее!"
      : "Твой ход.");
    render();
    updateHud();
    pushFrame("ход чёрных");
    sealUndoPoint();
    setTimeout(() => { animSlide = false; }, 240);
  }

  function aiCapture(pick) {
    const victim = pick.victim;
    const pts = PIECE_POINTS[victim.type];
    const from = { r: pick.p.r, c: pick.p.c };
    const toR = victim.r, toC = victim.c;

    score -= pts;
    lostPts += pts;
    lossesCount++;
    pieces = pieces.filter(p => p !== victim);
    // Сначала ход чёрных на клетку жертвы, потом спавн белой
    pick.p.r = toR;
    pick.p.c = toC;
    pick.p.justSpawned = false;
    spawnPiece("w");
    haptic("loss");
    audio.soundLoss();

    lastMove = { from, to: { r: toR, c: toC } };
    animCapture = true;
    animSlide = false;
    moveLog.push({ t: Date.now(), kind: "loss", from, to: { r: toR, c: toC }, pts, type: victim.type });
    const promoted = maybePromote(pick.p);
    setBusy(false);
    turn = "w";

    ui.setStatus(
      `Чёрные забрали твоего (${PIECE_NAMES[victim.type]}): <span class="value neg">−${pts}</span>` +
      (promoted ? " — и их пешка стала ферзём!" : "")
    );
    updateHud();
    render();
    pushFrame("−" + pts);
    sealUndoPoint();
    setTimeout(() => { animCapture = false; }, 350);
  }

  function stopTimer() {
    clearInterval(timerId);
    timerId = null;
  }

  function startTimer() {
    stopTimer();
    lastTickSec = null;
    if (timeMode.seconds == null) {
      timeLeft = 0;
      updateHud();
      return;
    }
    timeLeft = timeMode.seconds;
    updateHud();
    timerId = setInterval(() => {
      timeLeft--;
      if (timeLeft <= 10 && timeLeft > 0 && timeLeft !== lastTickSec) {
        lastTickSec = timeLeft;
        audio.soundTick();
      }
      updateHud();
      if (timeLeft <= 0) {
        clearInterval(timerId);
        endGame("⏰ Время вышло!");
      }
    }, 1000);
  }

  /** Расставить фигуры заново (очки/таймер не трогает). */
  function setupBoardPieces() {
    pieces = [];
    const taken = [];
    for (let i = 0; i < cfg.startWhite; i++) {
      const cell = randCell(taken);
      taken.push(cell);
      pieces.push({
        r: cell.r, c: cell.c, color: "w",
        type: POOL[Math.floor(rand() * POOL.length)], justSpawned: false
      });
    }
    for (let i = 0; i < cfg.startBlack - 1; i++) {
      const cell = randCell(taken);
      taken.push(cell);
      pieces.push({
        r: cell.r, c: cell.c, color: "b",
        type: POOL[Math.floor(rand() * POOL.length)], justSpawned: false
      });
    }
    for (const p of pieces) {
      const bad = p.type === "p" && ((p.color === "w" && p.r === 7) || (p.color === "b" && p.r === 0));
      if (bad) {
        do { p.type = POOL[Math.floor(rand() * POOL.length)]; }
        while (p.type === "p");
      }
    }
    for (const p of pieces) maybePromote(p);

    let placed = false;
    for (let attempt = 0; attempt < 300 && !placed; attempt++) {
      const cell = randCell(taken);
      const type = POOL[Math.floor(rand() * POOL.length)];
      const probe = { r: cell.r, c: cell.c, color: "b", type, justSpawned: false };
      if (threatensWhite(probe)) {
        pieces.push(probe);
        placed = true;
      }
    }
    if (!placed) {
      const w = pieces.find(p => p.color === "w");
      if (w) {
        const spots = [[w.r + 1, w.c], [w.r - 1, w.c], [w.r, w.c + 1], [w.r, w.c - 1]];
        const ok = spots.find(([r, c]) => inBoard(r, c) && !at(r, c));
        if (ok) pieces.push({ r: ok[0], c: ok[1], color: "b", type: "q", justSpawned: false });
      }
    }
  }

  /** 1 раз за партию: полный реролл доски, очки и время сохраняются. */
  function reshuffleBoard() {
    if (!running || userPaused) return false;
    if (boardResetsLeft <= 0) {
      ui.setStatus("Сброс доски уже использован в этой партии.");
      return false;
    }
    if (busy) {
      ui.setStatus("Подожди ход чёрных — потом сброс.");
      return false;
    }
    boardResetsLeft--;
    pendingClick = null;
    selected = null;
    legal = { moves: [], caps: [] };
    lastMove = null;
    animCapture = false;
    setupBoardPieces();
    turn = "w";
    setBusy(false);
    moveLog.push({ t: Date.now(), kind: "reshuffle" });
    pushFrame("сброс доски");
    if (ui.setReshuffleState) ui.setReshuffleState(boardResetsLeft);
    ui.setStatus(
      "🔀 Доска сброшена (1 раз за партию). Очки и таймер на месте. Кто-то снова целится!"
    );
    updateHud();
    render();
    flashThreatsBriefly();
    return true;
  }

  function newGame() {
    const s = getSettings();
    cfg = Object.assign({}, DIFFICULTIES[s.difficultyId] || DIFFICULTIES.normal);
    timeMode = TIME_MODES[s.timeModeId] || TIME_MODES["90"];
    training = TRAININGS[s.trainingId] || TRAININGS.normal;
    dailyMode = !!s.daily;
    showThreats = false;
    hintsLeft = 1;
    boardResetsLeft = 1;
    undosLeft = 1;
    undoSnapshot = null;
    pendingUndoSnap = null;
    moveLog = [];
    replayFrames = [];
    clearInterval(replayTimer);
    replayTimer = null;
    userPaused = false;
    pendingClick = null;
    if (ui.setHintState) ui.setHintState(hintsLeft);
    if (ui.setPauseState) ui.setPauseState(false);
    if (ui.setReshuffleState) ui.setReshuffleState(boardResetsLeft);
    if (ui.setUndoState) ui.setUndoState(undosLeft);

    // серверная сессия (античит): токен + started_at на стороне БД
    sessionPromise = startGameSession(tg);

    if (dailyMode) {
      rand = mulberry32(dateSeed(todayISO() + "|ne-zevay"));
      cfg = Object.assign({}, DIFFICULTIES.normal);
      timeMode = TIME_MODES["90"];
      training = TRAININGS.normal;
    } else {
      rand = Math.random;
    }

    if (training.defenseFocus) {
      cfg.startBlack = Math.min(6, (cfg.startBlack || 4) + 1);
    }

    setupBoardPieces();

    score = 0;
    scoreFromCaptures = 0;
    capturesCount = 0;
    gainedPts = 0;
    lostPts = 0;
    lossesCount = 0;
    queensTaken = 0;
    gameStartedAt = Date.now();
    selected = null;
    lastMove = null;
    animCapture = false;
    animSlide = false;
    running = true;
    setBusy(false);
    turn = "w";
    ui.hideOverlay();
    let intro = dailyMode
      ? "📅 Ежедневный челлендж! У всех одна стартовая позиция. Кто-то уже целится — найди угрозу!"
      : "Кто-то из чёрных уже целится в твою фигуру. Найди угрозу!";
    if (training.capturesOnly) intro = "⚔️ Только взятия: тихие ходы запрещены. " + intro;
    if (training.defenseFocus) intro = "🛡 Режим защиты: чёрные злее. " + intro;
    ui.setStatus(intro);
    updateHud();
    render();
    pushFrame("старт");
    flashThreatsBriefly();
    startTimer();
  }

  function flashThreatsBriefly() {
    showThreats = true;
    render();
    audio.soundHint();
    setTimeout(() => {
      if (!running || userPaused) return;
      showThreats = false;
      render();
    }, 900);
  }

  /** Одна платная подсказка за партию (стартовая вспышка бесплатна). */
  function toggleThreatHint() {
    if (!running || userPaused) return;
    if (showThreats) {
      showThreats = false;
      render();
      ui.setStatus("Подсветка скрыта.");
      return;
    }
    if (hintsLeft <= 0) {
      ui.setStatus("Подсказка уже использована в этой партии.");
      return;
    }
    hintsLeft--;
    showThreats = true;
    audio.soundHint();
    if (ui.setHintState) ui.setHintState(hintsLeft);
    render();
    ui.setStatus("🔴 Под угрозой / 🟠 кто бьёт. Осталось подсказок: " + hintsLeft);
  }

  function togglePause() {
    if (!running) return false;
    if (!userPaused) {
      userPaused = true;
      stopTimer();
      pendingClick = null;
      if (ui.setPauseState) ui.setPauseState(true);
      ui.setStatus("⏸ Пауза. Нажми «Пауза» ещё раз, чтобы продолжить.");
      return true;
    }
    userPaused = false;
    if (ui.setPauseState) ui.setPauseState(false);
    ui.setStatus("▶ Продолжаем!");
    if (timeMode.seconds != null) {
      clearInterval(timerId);
      timerId = setInterval(() => {
        timeLeft--;
        if (timeLeft <= 10 && timeLeft > 0 && timeLeft !== lastTickSec) {
          lastTickSec = timeLeft;
          audio.soundTick();
        }
        updateHud();
        if (timeLeft <= 0) { clearInterval(timerId); endGame("⏰ Время вышло!"); }
      }, 1000);
    }
    return false;
  }

  function endGame(reason) {
    if (!running) return;
    running = false;
    userPaused = false;
    stopTimer();
    haptic("end");
    audio.soundEnd();
    best = Math.max(best, score);
    setBest(best);
    if (ui.setPauseState) ui.setPauseState(false);

    const streak = touchStreak();
    pushHistory({
      at: new Date().toISOString(),
      score,
      gained: gainedPts,
      lost: lostPts,
      mode: timeMode.id,
      diff: cfg.id,
      training: training.id,
      daily: dailyMode
    });

    if (dailyMode) setDailyBest(score);

    const stats = getStats();
    stats.gamesPlayed = (stats.gamesPlayed || 0) + 1;
    stats.bestEver = Math.max(stats.bestEver || 0, score);
    stats.queensTaken = (stats.queensTaken || 0) + queensTaken;
    if (score >= 20 && lostPts === 0) stats.clean20 = true;
    if (dailyMode) stats.dailyDone = true;
    saveStats(stats);

    const newly = evaluateAchievements({
      gamesPlayed: stats.gamesPlayed,
      bestEver: stats.bestEver,
      queensTaken: stats.queensTaken,
      clean20: stats.clean20,
      dailyDone: stats.dailyDone,
      shared: stats.shared,
      streak: streak.count
    });

    pushFrame("финиш");
    ui.showEnd({
      reason: reason || "Игра окончена",
      score,
      best,
      isRecord: score >= best && score > 0,
      gained: gainedPts,
      lost: lostPts,
      captures: capturesCount,
      losses: lossesCount,
      streak: streak.count,
      daily: dailyMode,
      newAchievements: newly,
      canReplay: replayFrames.length > 1
    });

    // После UI — отправка в топ (ждём токен сессии)
    Promise.resolve(ui.reportScore({
      finalScore: score,
      scoreFromCaptures,
      score,
      gameStartedAt,
      moveLog: moveLog.slice(),
      capturesCount,
      gained: gainedPts,
      lost: lostPts,
      difficulty: cfg.id,
      waitSession: sessionPromise
    })).then(res => {
      if (score <= 0) {
        ui.setStatus("В онлайн-топ идут партии с итогом больше 0. Локальный прогресс сохранён.");
      } else if (res && res.ok === false) {
        const why = res.error || (res.res && res.res.error) || "";
        ui.setStatus(
          why === "cooldown"
            ? "Слишком быстро после прошлой записи в топ — подожди несколько секунд."
            : why === "no_token"
              ? "Не удалось связаться с рейтингом. Проверь интернет и сыграй ещё раз."
              : "Результат на устройстве сохранён, в онлайн-топ не ушёл. Попробуй ещё раз."
        );
      }
    }).catch(() => {});
    updateHud();
  }

  function playReplay() {
    if (!replayFrames.length) return false;
    clearInterval(replayTimer);
    const frames = replayFrames.slice();
    let i = 0;
    ui.hideOverlay();
    running = false;
    stopTimer();
    ui.setStatus("▶ Replay партии…");
    const step = () => {
      const f = frames[i];
      pieces = f.pieces.map(p => ({ ...p }));
      score = f.score;
      lastMove = f.lastMove;
      animCapture = !!f.animCapture;
      animSlide = !f.animCapture && !!f.lastMove;
      selected = null;
      legal = { moves: [], caps: [] };
      updateHud();
      render({ replay: true });
      ui.setStatus("▶ Replay: " + (f.note || (i + 1) + "/" + frames.length));
      i++;
      if (i >= frames.length) {
        clearInterval(replayTimer);
        replayTimer = null;
        animCapture = false;
        animSlide = false;
        ui.setStatus("Replay закончен.");
        setTimeout(() => ui.showEnd({
          reason: "Replay закончен",
          score: frames[frames.length - 1].score,
          best,
          isRecord: false,
          gained: gainedPts,
          lost: lostPts,
          captures: capturesCount,
          losses: lossesCount,
          streak: getStreak().count,
          daily: dailyMode,
          newAchievements: [],
          canReplay: true
        }), 400);
      }
    };
    step();
    replayTimer = setInterval(step, 450);
    return true;
  }

  function resetBoard() {
    pieces = [];
    selected = null;
    lastMove = null;
    score = 0;
    running = false;
    setBusy(false);
    pendingClick = null;
    stopTimer();
    const s = getSettings();
    timeMode = TIME_MODES[s.timeModeId] || TIME_MODES["90"];
    timeLeft = timeMode.seconds == null ? 0 : timeMode.seconds;
    ui.setStatus("Нажми «Старт», чтобы начать игру.");
    updateHud();
    render();
  }

  function pauseForModal() {
    if (running && !userPaused && (timerId || timeMode.seconds == null)) {
      stopTimer();
      helpPaused = true;
    }
  }

  function resumeIfPaused() {
    if (!helpPaused) return;
    helpPaused = false;
    if (!running || userPaused || timeMode.seconds == null) return;
    clearInterval(timerId);
    timerId = setInterval(() => {
      timeLeft--;
      if (timeLeft <= 10 && timeLeft > 0 && timeLeft !== lastTickSec) {
        lastTickSec = timeLeft;
        audio.soundTick();
      }
      updateHud();
      if (timeLeft <= 0) { clearInterval(timerId); endGame("⏰ Время вышло!"); }
    }, 1000);
  }

  function getShareText() {
    return `♞ Не зевай! Мой результат: ${score} очков` +
      (dailyMode ? " (ежедневка)" : "") +
      `. Рекорд: ${best}. Серия: ${getStreak().count || 0} дн.`;
  }

  function markShared() {
    const stats = getStats();
    stats.shared = true;
    saveStats(stats);
    evaluateAchievements({ shared: true, streak: getStreak().count });
  }

  // empty board first paint
  render();
  updateHud();

  return {
    newGame,
    resetBoard,
    reshuffleBoard,
    undoLastTurn,
    toggleThreatHint,
    togglePause,
    pauseForModal,
    resumeIfPaused,
    endGame,
    playReplay,
    getShareText,
    markShared,
    getBest: () => best,
    isRunning: () => running,
    isPaused: () => userPaused
  };
}
