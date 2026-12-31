(() => {
  'use strict';
  const CONFIGS = {
    easy: { label: '初级', rows: 9, cols: 9, mines: 10 },
    medium: { label: '中级', rows: 16, cols: 16, mines: 40 },
    hard: { label: '高级', rows: 16, cols: 30, mines: 99 },
  };
  const difficulties = Object.keys(CONFIGS);
  const sdk = window.GameSdk.setup({
    gameKey: 'minesweeper', title: '扫雷', icon: '💣',
    subtitle: '初级 / 中级 / 高级三档，左键翻开、右键插旗，按通关用时上榜',
    boards: difficulties.map((key) => ({
      key: `minesweeper:${key}`, label: `扫雷 · ${CONFIGS[key].label}`, metric: 'time',
    })),
    metric: 'time',
    format: (v) => `${(v / 1000).toFixed(2)} 秒`,
  });

  const stage = document.getElementById('game-stage');
  stage.innerHTML = `
    <div class="minesweeper-game">
      <div class="game-info-row"><span>难度 <strong id="g-diff">初级</strong></span><span>剩余雷数 <strong id="g-mines">10</strong></span><span>用时 <strong id="g-time">0.0 秒</strong></span></div>
      <div class="ms-scroll"><div id="g-board" class="game-grid-board"></div></div>
      <div class="game-controls"><button type="button" class="game-btn" id="g-flag" aria-pressed="false">插旗模式</button><button id="g-restart" class="game-btn primary" type="button">重新开始</button></div>
      <p id="g-msg" class="game-message">首次点击保证安全；翻开所有非雷格子即通关，用时越少排名越高。</p>
    </div>`;

  const boardEl = document.getElementById('g-board');
  const diffEl = document.getElementById('g-diff');
  const minesEl = document.getElementById('g-mines');
  const timeEl = document.getElementById('g-time');
  const msgEl = document.getElementById('g-msg');
  const SVG_FLAG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.5 3.2v17.6" stroke="#e8e6df" stroke-width="2.4" stroke-linecap="round"/><path d="M7.6 4.2l11.4 4.9-11.4 4.9z" fill="#ff5d5d"/><path d="M4.2 20.6h6" stroke="#e8e6df" stroke-width="2.4" stroke-linecap="round"/></svg>';
  const SVG_MINE = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="5.6" fill="#ffd9d9"/><g stroke="#ffd9d9" stroke-width="2" stroke-linecap="round"><path d="M12 2.6v3M12 18.4v3M2.6 12h3M18.4 12h3M5.4 5.4l2.1 2.1M16.5 16.5l2.1 2.1M18.6 5.4l-2.1 2.1M7.5 16.5l-2.1 2.1"/></g><circle cx="10.2" cy="10.2" r="1.3" fill="#fff"/></svg>';
  const reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let difficulty = 'easy';
  let cfg = CONFIGS[difficulty];
  let mineSet = new Set();
  const flagButton = document.getElementById('g-flag');
  let flagMode = false;
  function setFlagMode(enabled) {
    flagMode = enabled;
    flagButton.setAttribute('aria-pressed',String(enabled));
    flagButton.textContent = enabled ? '⚑ 插旗中' : '插旗模式';
    boardEl.classList.toggle('flag-mode',enabled);
  }
  flagButton.addEventListener('click',() => setFlagMode(!flagMode));
  let revealed = new Set();
  let flagged = new Set();
  let started = false;
  let placed = false;
  let over = false;
  let startTime = 0;
  let elapsed = 0;
  let ticker = null;

  /* ---------------- 表现层状态（不参与规则） ---------------- */
  let cells = [];
  let boomIndex = -1;
  let shakeTimer = null;
  let celebrateTimer = null;

  const idx = (r, c) => r * cfg.cols + c;
  const pos = (i) => [Math.floor(i / cfg.cols), i % cfg.cols];
  function neighbors(i) {
    const [r, c] = pos(i);
    const out = [];
    for (let dr = -1; dr <= 1; dr += 1) for (let dc = -1; dc <= 1; dc += 1) {
      if (!dr && !dc) continue;
      const nr = r + dr; const nc = c + dc;
      if (nr >= 0 && nr < cfg.rows && nc >= 0 && nc < cfg.cols) out.push(idx(nr, nc));
    }
    return out;
  }

  /* ---------------- 规则层（原样保留） ---------------- */
  function placeMines(safe) {
    const forbidden = new Set([safe, ...neighbors(safe)]);
    const pool = [];
    for (let i = 0; i < cfg.rows * cfg.cols; i += 1) if (!forbidden.has(i)) pool.push(i);
    for (let i = pool.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    mineSet = new Set(pool.slice(0, cfg.mines));
    placed = true;
  }
  function countNear(i) {
    return neighbors(i).filter((n) => mineSet.has(n)).length;
  }
  function currentMs() {
    return elapsed + (started ? Date.now() - startTime : 0);
  }

  /* ---------------- 表现层：DOM 复用 + 波纹动画 ---------------- */
  function buildBoard() {
    const cellSize = cfg.cols > 20 ? 24 : cfg.cols > 12 ? 26 : 36;
    boardEl.style.setProperty('--ms-cols', cfg.cols);
    boardEl.style.setProperty('--ms-cell', `${cellSize}px`);
    boardEl.style.setProperty('--ms-cell-max', `${cellSize}px`);
    boardEl.classList.remove('is-shake', 'is-celebrate');
    boardEl.innerHTML = '';
    cells = [];
    const frag = document.createDocumentFragment();
    for (let i = 0; i < cfg.rows * cfg.cols; i += 1) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'game-cell';
      btn.addEventListener('click', () => flagMode ? toggleFlag(i) : reveal(i));
      btn.addEventListener('contextmenu', (e) => { e.preventDefault(); toggleFlag(i); });
      frag.appendChild(btn);
      cells.push(btn);
    }
    boardEl.appendChild(frag);
  }
  function shakeBoard() {
    if (reducedMotion) return;
    boardEl.classList.remove('is-shake');
    void boardEl.offsetWidth;
    boardEl.classList.add('is-shake');
    clearTimeout(shakeTimer);
    shakeTimer = setTimeout(() => boardEl.classList.remove('is-shake'), 320);
  }
  function celebrate() {
    if (reducedMotion) return;
    boardEl.classList.add('is-celebrate');
    clearTimeout(celebrateTimer);
    celebrateTimer = setTimeout(() => boardEl.classList.remove('is-celebrate'), 1400);
  }
  function popCell(i) {
    if (reducedMotion || !cells[i]) return;
    const el = cells[i];
    el.classList.remove('is-pop');
    void el.offsetWidth;
    el.classList.add('is-pop');
    setTimeout(() => el.classList.remove('is-pop'), 260);
  }

  function draw(newly = null, origin = null) {
    const newlySet = newly ? new Set(newly) : null;
    const [or, oc] = origin != null ? pos(origin) : [0, 0];
    for (let i = 0; i < cells.length; i += 1) {
      const btn = cells[i];
      let cls = 'game-cell';
      let html = '';
      if (revealed.has(i)) {
        if (mineSet.has(i)) { cls += ' is-open is-mine'; html = SVG_MINE; }
        else {
          const n = countNear(i);
          cls += ' is-open';
          html = n ? `<span class="ms-num ms-n${n}">${n}</span>` : '';
        }
      } else if (flagged.has(i)) {
        html = SVG_FLAG;
      }
      if (i === boomIndex) cls += ' is-boom';
      if (newlySet && newlySet.has(i)) {
        cls += ' is-new';
        const [r, c] = pos(i);
        const d = origin != null ? Math.abs(r - or) + Math.abs(c - oc) : 0;
        btn.style.setProperty('--ms-delay', `${Math.min(d * 18, 300)}ms`);
      } else {
        btn.style.removeProperty('--ms-delay');
      }
      btn.className = cls;
      if (btn.dataset.html !== html) { btn.innerHTML = html; btn.dataset.html = html; }
    }
    diffEl.textContent = cfg.label;
    minesEl.textContent = Math.max(0, cfg.mines - flagged.size);
    timeEl.textContent = `${(currentMs() / 1000).toFixed(1)} 秒`;
  }

  /* ---------------- 规则层（原样保留，仅插入特效钩子） ---------------- */
  function startTimer() {
    started = true;
    startTime = Date.now();
    ticker = setInterval(() => { timeEl.textContent = `${(currentMs() / 1000).toFixed(1)} 秒`; }, 200);
  }
  /* 云存档节流：翻格/插旗不再逐次上传，累计若干步或间隔一段时间才存一次，
     切后台、暂停、切换难度、通关和踩雷时立即落盘或清档，避免每点一下消耗一次 Netlify 函数调用。 */
  const SAVE_INTERVAL_MS = 20000;
  const SAVE_STEP_BATCH = 8;
  let saveTimer = null;
  let lastSaveAt = 0;
  let dirtySteps = 0;

  function writeProgress() {
    clearTimeout(saveTimer);
    saveTimer = null;
    dirtySteps = 0;
    lastSaveAt = Date.now();
    if (over || !placed) return;
    void sdk.saveProgress('minesweeper', {
      difficulty, mines: [...mineSet], revealed: [...revealed], flagged: [...flagged], elapsed: currentMs(),
    });
  }
  function cancelPendingSave() {
    clearTimeout(saveTimer);
    saveTimer = null;
    dirtySteps = 0;
  }
  function flushSave() {
    clearTimeout(saveTimer);
    saveTimer = null;
    if (dirtySteps > 0) writeProgress();
  }
  function save() {
    if (over || !placed) return;
    dirtySteps += 1;
    const since = Date.now() - lastSaveAt;
    if (dirtySteps >= SAVE_STEP_BATCH || since >= SAVE_INTERVAL_MS) {
      writeProgress();
      return;
    }
    if (!saveTimer) {
      saveTimer = setTimeout(writeProgress, SAVE_INTERVAL_MS - since);
    }
  }
  function finish(win) {
    over = true;
    started = false;
    clearInterval(ticker);
    cancelPendingSave();
    const ms = Math.max(200, Math.round(currentMs()));
    if (win) {
      revealed = new Set([...Array(cfg.rows * cfg.cols).keys()].filter((i) => !mineSet.has(i)));
      msgEl.textContent = `通关！用时 ${(ms / 1000).toFixed(2)} 秒`;
      msgEl.className = 'game-message win';
      void sdk.submitResult({
        gameKey: 'minesweeper', boardKey: `minesweeper:${difficulty}`, metric: 'time', value: ms,
      });
      void sdk.saveProgress('minesweeper', null);
      celebrate();
      draw([...revealed], null);
    } else {
      msgEl.textContent = '踩到雷了，再试一次吧';
      msgEl.className = 'game-message lose';
      void sdk.saveProgress('minesweeper', null);
      shakeBoard();
      draw();
    }
  }
  function reveal(i) {
    if (over || revealed.has(i) || flagged.has(i)) return;
    if (!placed) { placeMines(i); startTimer(); }
    if (mineSet.has(i)) { boomIndex = i; finish(false); return; }
    const before = new Set(revealed);
    const stack = [i];
    while (stack.length) {
      const cur = stack.pop();
      if (revealed.has(cur) || flagged.has(cur) || mineSet.has(cur)) continue;
      revealed.add(cur);
      if (countNear(cur) === 0) neighbors(cur).forEach((n) => { if (!revealed.has(n)) stack.push(n); });
    }
    if (revealed.size >= cfg.rows * cfg.cols - cfg.mines) { finish(true); return; }
    draw([...revealed].filter((x) => !before.has(x)), i);
    save();
  }
  function toggleFlag(i) {
    if (over || revealed.has(i)) return;
    if (flagged.has(i)) flagged.delete(i); else flagged.add(i);
    draw();
    popCell(i);
    save();
  }
  function reset(nextDifficulty = difficulty, saved = null) {
    setFlagMode(false);
    clearInterval(ticker);
    cancelPendingSave();
    lastSaveAt = 0;
    difficulty = CONFIGS[nextDifficulty] ? nextDifficulty : 'easy';
    cfg = CONFIGS[difficulty];
    mineSet = new Set(saved && Array.isArray(saved.mines) ? saved.mines : []);
    placed = mineSet.size > 0;
    revealed = new Set(saved && Array.isArray(saved.revealed) ? saved.revealed : []);
    flagged = new Set(saved && Array.isArray(saved.flagged) ? saved.flagged : []);
    elapsed = saved && Number(saved.elapsed) ? Number(saved.elapsed) : 0;
    started = Boolean(saved && saved.elapsed);
    over = false;
    boomIndex = -1;
    startTime = Date.now();
    if (started) ticker = setInterval(() => { timeEl.textContent = `${(currentMs() / 1000).toFixed(1)} 秒`; }, 200);
    else started = false;
    msgEl.textContent = '首次点击保证安全；翻开所有非雷格子即通关。';
    msgEl.className = 'game-message';
    buildBoard();
    draw();
  }

  document.getElementById('g-restart').addEventListener('click', () => {
    cancelPendingSave();
    void sdk.saveProgress('minesweeper', null).then(() => reset(difficulty));
  });
  document.querySelectorAll('.game-board-tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      flushSave();
      const next = tab.dataset.board.split(':')[1];
      void sdk.loadProgress('minesweeper').then((saved) => {
        reset(next, saved && saved.difficulty === next ? saved : null);
      });
    });
  });
  window.addEventListener('visibilitychange', () => { if (document.hidden && started && !over) flushSave(); });

  void sdk.loadProgress('minesweeper').then((saved) => {
    if (saved && CONFIGS[saved.difficulty]) reset(saved.difficulty, saved);
    else reset('easy');
  });
})();
