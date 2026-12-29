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
    <div class="game-info-row"><span>难度 <strong id="g-diff">初级</strong></span><span>剩余雷数 <strong id="g-mines">10</strong></span><span>用时 <strong id="g-time">0.0 秒</strong></span></div>
    <div id="g-board" class="game-grid-board"></div>
    <div class="game-controls"><button id="g-restart" class="game-btn primary" type="button">重新开始</button></div>
    <p id="g-msg" class="game-message">首次点击保证安全；翻开所有非雷格子即通关，用时越少排名越高。</p>`;

  const boardEl = document.getElementById('g-board');
  const diffEl = document.getElementById('g-diff');
  const minesEl = document.getElementById('g-mines');
  const timeEl = document.getElementById('g-time');
  const msgEl = document.getElementById('g-msg');
  let difficulty = 'easy';
  let cfg = CONFIGS[difficulty];
  let mineSet = new Set();
  let revealed = new Set();
  let flagged = new Set();
  let started = false;
  let placed = false;
  let over = false;
  let startTime = 0;
  let elapsed = 0;
  let ticker = null;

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

  function draw() {
    const cellSize = cfg.cols > 20 ? 'min(95vw, 640px)' : cfg.cols > 12 ? 'min(86vw, 440px)' : 'min(80vw, 380px)';
    boardEl.style.gridTemplateColumns = `repeat(${cfg.cols}, 1fr)`;
    boardEl.style.maxWidth = cellSize;
    boardEl.innerHTML = '';
    for (let i = 0; i < cfg.rows * cfg.cols; i += 1) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'game-cell';
      btn.style.fontSize = cfg.cols > 20 ? '11px' : '14px';
      btn.style.aspectRatio = cfg.cols > 20 ? '1 / 1' : '1';
      btn.style.cursor = 'pointer';
      if (revealed.has(i)) {
        if (mineSet.has(i)) {
          btn.textContent = '💥';
          btn.style.background = '#ef4444';
        } else {
          const n = countNear(i);
          btn.textContent = n || '';
          btn.style.background = 'rgba(120,130,160,.10)';
          const colors = ['', '#3b82f6', '#10b981', '#ef4444', '#6366f1', '#f59e0b', '#0e90a3', '#111827', '#6b7280'];
          btn.style.color = colors[n] || 'var(--text)';
        }
      } else {
        btn.textContent = flagged.has(i) ? '🚩' : '';
        btn.style.background = 'rgba(99,102,241,.18)';
      }
      btn.addEventListener('click', () => reveal(i));
      btn.addEventListener('contextmenu', (e) => { e.preventDefault(); toggleFlag(i); });
      boardEl.appendChild(btn);
    }
    diffEl.textContent = cfg.label;
    minesEl.textContent = Math.max(0, cfg.mines - flagged.size);
    timeEl.textContent = `${(currentMs() / 1000).toFixed(1)} 秒`;
  }

  function startTimer() {
    started = true;
    startTime = Date.now();
    ticker = setInterval(() => { timeEl.textContent = `${(currentMs() / 1000).toFixed(1)} 秒`; }, 200);
  }

  function save() {
    if (over || !placed) return;
    void sdk.saveProgress('minesweeper', {
      difficulty, mines: [...mineSet], revealed: [...revealed], flagged: [...flagged], elapsed: currentMs(),
    });
  }

  function finish(win) {
    over = true;
    started = false;
    clearInterval(ticker);
    const ms = Math.max(200, Math.round(currentMs()));
    if (win) {
      revealed = new Set([...Array(cfg.rows * cfg.cols).keys()].filter((i) => !mineSet.has(i)));
      msgEl.textContent = `通关！用时 ${(ms / 1000).toFixed(2)} 秒`;
      msgEl.className = 'game-message win';
      void sdk.submitResult({
        gameKey: 'minesweeper', boardKey: `minesweeper:${difficulty}`, metric: 'time', value: ms,
      });
      void sdk.saveProgress('minesweeper', null);
    } else {
      msgEl.textContent = '踩到雷了，再试一次吧';
      msgEl.className = 'game-message lose';
      void sdk.saveProgress('minesweeper', null);
    }
    draw();
  }

  function reveal(i) {
    if (over || revealed.has(i) || flagged.has(i)) return;
    if (!placed) { placeMines(i); startTimer(); }
    if (mineSet.has(i)) { finish(false); return; }
    const stack = [i];
    while (stack.length) {
      const cur = stack.pop();
      if (revealed.has(cur) || flagged.has(cur) || mineSet.has(cur)) continue;
      revealed.add(cur);
      if (countNear(cur) === 0) neighbors(cur).forEach((n) => { if (!revealed.has(n)) stack.push(n); });
    }
    if (revealed.size >= cfg.rows * cfg.cols - cfg.mines) { finish(true); return; }
    draw();
    save();
  }

  function toggleFlag(i) {
    if (over || revealed.has(i)) return;
    if (flagged.has(i)) flagged.delete(i); else flagged.add(i);
    draw();
    save();
  }

  function reset(nextDifficulty = difficulty, saved = null) {
    clearInterval(ticker);
    difficulty = CONFIGS[nextDifficulty] ? nextDifficulty : 'easy';
    cfg = CONFIGS[difficulty];
    mineSet = new Set(saved && Array.isArray(saved.mines) ? saved.mines : []);
    placed = mineSet.size > 0;
    revealed = new Set(saved && Array.isArray(saved.revealed) ? saved.revealed : []);
    flagged = new Set(saved && Array.isArray(saved.flagged) ? saved.flagged : []);
    elapsed = saved && Number(saved.elapsed) ? Number(saved.elapsed) : 0;
    started = Boolean(saved && saved.elapsed);
    over = false;
    startTime = Date.now();
    if (started) ticker = setInterval(() => { timeEl.textContent = `${(currentMs() / 1000).toFixed(1)} 秒`; }, 200);
    else started = false;
    msgEl.textContent = '首次点击保证安全；翻开所有非雷格子即通关。';
    msgEl.className = 'game-message';
    draw();
  }

  document.getElementById('g-restart').addEventListener('click', () => {
    void sdk.saveProgress('minesweeper', null).then(() => reset(difficulty));
  });
  document.querySelectorAll('.game-board-tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      const next = tab.dataset.board.split(':')[1];
      void sdk.loadProgress('minesweeper').then((saved) => {
        reset(next, saved && saved.difficulty === next ? saved : null);
      });
    });
  });
  window.addEventListener('visibilitychange', () => { if (document.hidden && started && !over) save(); });

  void sdk.loadProgress('minesweeper').then((saved) => {
    if (saved && CONFIGS[saved.difficulty]) reset(saved.difficulty, saved);
    else reset('easy');
  });
})();
