(() => {
  'use strict';
  const sdk = window.GameSdk.setup({
    gameKey: 'tetris', title: '俄罗斯方块', icon: '🧱',
    subtitle: '左右移动、上键旋转、下键加速；消行越多得分越高',
    boards: [{ key: 'tetris', label: '俄罗斯方块 · 经典', metric: 'score' }],
  });

  const stage = document.getElementById('game-stage');
  stage.innerHTML = `
    <div class="game-info-row"><span>得分 <strong id="g-score">0</strong></span><span>消行 <strong id="g-lines">0</strong></span><span>等级 <strong id="g-level">1</strong></span></div>
    <canvas id="g-canvas" class="game-canvas" width="240" height="480" aria-label="俄罗斯方块棋盘"></canvas>
    <div class="game-controls">
      <button id="g-start" class="game-btn primary" type="button">开始 / 暂停</button>
      <button id="g-restart" class="game-btn" type="button">重新开始</button>
    </div>
    <div class="game-dpad" aria-label="方块控制">
      <button class="up" data-act="rotate" type="button">⟳</button>
      <button class="left" data-act="left" type="button">←</button>
      <button class="down" data-act="down" type="button">↓</button>
      <button class="right" data-act="right" type="button">→</button>
    </div>
    <p id="g-msg" class="game-message">填满整行即可消除，游戏结束后成绩计入最高分榜。</p>`;

  const canvas = document.getElementById('g-canvas');
  const ctx = canvas.getContext('2d');
  const scoreEl = document.getElementById('g-score');
  const linesEl = document.getElementById('g-lines');
  const levelEl = document.getElementById('g-level');
  const msgEl = document.getElementById('g-msg');
  const COLS = 10; const ROWS = 20; const CELL = 24;
  const SHAPES = [
    [[1,1,1,1]], [[1,1],[1,1]], [[0,1,0],[1,1,1]],
    [[1,0,0],[1,1,1]], [[0,0,1],[1,1,1]], [[1,1,0],[0,1,1]], [[0,1,1],[1,1,0]],
  ];
  const COLORS = ['#38bdf8', '#facc15', '#a855f7', '#fb923c', '#60a5fa', '#4ade80', '#f87171'];
  let grid = [];
  let bag = [];
  let piece = null;
  let score = 0; let lines = 0; let submitted = 0;
  let timer = null; let running = false; let over = false;

  function emptyGrid() { return Array.from({ length: ROWS }, () => Array(COLS).fill(-1)); }
  function nextType() {
    if (!bag.length) {
      bag = SHAPES.map((_, i) => i);
      for (let i = bag.length - 1; i > 0; i -= 1) {
        const j = Math.floor(Math.random() * (i + 1));
        [bag[i], bag[j]] = [bag[j], bag[i]];
      }
    }
    return bag.pop();
  }
  function spawn() {
    const type = nextType();
    piece = { type, shape: SHAPES[type].map((row) => [...row]), x: Math.floor((COLS - SHAPES[type][0].length) / 2), y: 0 };
    if (collides(piece.shape, piece.x, piece.y)) endGame();
  }
  function collides(shape, px, py) {
    for (let r = 0; r < shape.length; r += 1) for (let c = 0; c < shape[r].length; c += 1) {
      if (!shape[r][c]) continue;
      const x = px + c; const y = py + r;
      if (x < 0 || x >= COLS || y >= ROWS || (y >= 0 && grid[y][x] !== -1)) return true;
    }
    return false;
  }
  function rotate(shape) {
    const rows = shape.length; const cols = shape[0].length;
    return Array.from({ length: cols }, (_, r) => Array.from({ length: rows }, (_, c) => shape[rows - 1 - c][r]));
  }
  function merge() {
    piece.shape.forEach((row, r) => row.forEach((v, c) => {
      if (v && piece.y + r >= 0) grid[piece.y + r][piece.x + c] = piece.type;
    }));
    let cleared = 0;
    for (let r = ROWS - 1; r >= 0; r -= 1) {
      if (grid[r].every((v) => v !== -1)) {
        grid.splice(r, 1);
        grid.unshift(Array(COLS).fill(-1));
        cleared += 1;
        r += 1;
      }
    }
    if (cleared) {
      lines += cleared;
      score += [0, 100, 300, 500, 800][cleared] * (Math.floor(lines / 10) + 1);
      if (score > submitted) {
        submitted = score;
        void sdk.submitResult({ gameKey: 'tetris', boardKey: 'tetris', metric: 'score', value: score });
      }
    }
    spawn();
    render();
  }
  function step() {
    if (!running) return;
    if (!collides(piece.shape, piece.x, piece.y + 1)) { piece.y += 1; }
    else merge();
    if (running) timer = setTimeout(step, Math.max(90, 650 - Math.floor(lines / 10) * 60));
  }
  function act(action) {
    if (!running || over || !piece) return;
    if (action === 'left' && !collides(piece.shape, piece.x - 1, piece.y)) piece.x -= 1;
    if (action === 'right' && !collides(piece.shape, piece.x + 1, piece.y)) piece.x += 1;
    if (action === 'down') {
      if (!collides(piece.shape, piece.x, piece.y + 1)) piece.y += 1;
      else { merge(); return; }
    }
    if (action === 'rotate') {
      const next = rotate(piece.shape);
      for (const dx of [0, -1, 1, -2, 2]) {
        if (!collides(next, piece.x + dx, piece.y)) { piece.shape = next; piece.x += dx; break; }
      }
    }
    render();
  }
  function render() {
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    for (let r = 0; r < ROWS; r += 1) for (let c = 0; c < COLS; c += 1) {
      const v = grid[r][c];
      if (v >= 0) {
        ctx.fillStyle = COLORS[v];
        ctx.fillRect(c * CELL + 1, r * CELL + 1, CELL - 2, CELL - 2);
      }
    }
    if (piece) piece.shape.forEach((row, r) => row.forEach((v, c) => {
      if (v && piece.y + r >= 0) {
        ctx.fillStyle = COLORS[piece.type];
        ctx.fillRect((piece.x + c) * CELL + 1, (piece.y + r) * CELL + 1, CELL - 2, CELL - 2);
      }
    }));
    scoreEl.textContent = score;
    linesEl.textContent = lines;
    levelEl.textContent = Math.floor(lines / 10) + 1;
  }
  function endGame() {
    over = true; running = false; clearTimeout(timer);
    msgEl.textContent = `游戏结束，本局得分 ${score}，消除 ${lines} 行`;
    msgEl.className = 'game-message lose';
    void sdk.submitResult({ gameKey: 'tetris', boardKey: 'tetris', metric: 'score', value: score });
  }
  function reset() {
    clearTimeout(timer);
    grid = emptyGrid(); bag = []; piece = null;
    score = 0; lines = 0; submitted = 0; over = false; running = false;
    msgEl.textContent = '填满整行即可消除，游戏结束后成绩计入最高分榜。';
    msgEl.className = 'game-message';
    spawn(); render();
  }
  function toggle() {
    if (over) { reset(); }
    running = !running;
    if (running) timer = setTimeout(step, Math.max(90, 650 - Math.floor(lines / 10) * 60));
    else clearTimeout(timer);
  }

  const keyMap = { ArrowLeft: 'left', ArrowRight: 'right', ArrowDown: 'down', ArrowUp: 'rotate' };
  document.addEventListener('keydown', (e) => {
    const action = keyMap[e.key];
    if (action && !['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName)) {
      e.preventDefault(); act(action);
    }
  });
  document.querySelectorAll('[data-act]').forEach((b) => b.addEventListener('click', () => act(b.dataset.act)));
  document.getElementById('g-start').addEventListener('click', toggle);
  document.getElementById('g-restart').addEventListener('click', reset);
  window.addEventListener('visibilitychange', () => { if (document.hidden && running) toggle(); });
  reset();
})();
