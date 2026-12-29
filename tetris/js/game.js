(() => {
  'use strict';
  const sdk = window.GameSdk.setup({
    gameKey: 'tetris', title: '俄罗斯方块', icon: '🧱',
    subtitle: '左右移动、上键旋转、下键加速；消行越多得分越高',
    boards: [{ key: 'tetris', label: '俄罗斯方块 · 经典', metric: 'score' }],
  });

  const stage = document.getElementById('game-stage');
  stage.innerHTML = `
    <div class="tetris-game">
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
      <p id="g-msg" class="game-message">填满整行即可消除，游戏结束后成绩计入最高分榜。</p></div>`;

  const canvas = document.getElementById('g-canvas');
  const ctx = canvas.getContext('2d');
  const scoreEl = document.getElementById('g-score');
  const linesEl = document.getElementById('g-lines');
  const levelEl = document.getElementById('g-level');
  const msgEl = document.getElementById('g-msg');
  const COLS = 10; const ROWS = 20; const CELL = 24;
  const W = COLS * CELL; const H = ROWS * CELL;
  const SHAPES = [
    [[1,1,1,1]], [[1,1],[1,1]], [[0,1,0],[1,1,1]],
    [[1,0,0],[1,1,1]], [[0,0,1],[1,1,1]], [[1,1,0],[0,1,1]], [[0,1,1],[1,1,0]],
  ];
  const COLORS = ['#38bdf8', '#facc15', '#a855f7', '#fb923c', '#60a5fa', '#4ade80', '#f87171'];
  const reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let grid = [];
  let bag = [];
  let piece = null;
  let score = 0; let lines = 0; let submitted = 0;
  let timer = null; let running = false; let over = false;

  /* ---------------- 表现层状态（不参与规则） ---------------- */
  let particles = [];
  let floaters = [];
  let flashRows = [];
  let glowUntil = 0;
  let lastPieceSig = '';
  let hurtFlash = 0;
  let lastDraw = 0;
  let raf = null;
  let shakeTimer = null;

  /* ---------------- 规则层（原样保留） ---------------- */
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

  /* ---------------- 表现层工具与特效 ---------------- */
  function hexToRgb(hex) {
    const h = hex.replace('#', '');
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  }
  function shade(hex, f) {
    const out = hexToRgb(hex).map((v) => {
      const target = f > 0 ? 255 : 0;
      return Math.round(v + (target - v) * Math.abs(f));
    });
    return `rgb(${out.join(',')})`;
  }
  function rgba(hex, a) {
    const c = hexToRgb(hex);
    return `rgba(${c[0]},${c[1]},${c[2]},${a})`;
  }
  function rr(c, x, y, w, h, r) {
    const rad = Math.min(r, w / 2, h / 2);
    c.beginPath();
    c.moveTo(x + rad, y);
    c.arcTo(x + w, y, x + w, y + h, rad);
    c.arcTo(x + w, y + h, x, y + h, rad);
    c.arcTo(x, y + h, x, y, rad);
    c.arcTo(x, y, x + w, y, rad);
    c.closePath();
  }
  function drawBlock(c, x, y, size, color, alpha, glow) {
    if (alpha != null) c.globalAlpha = alpha;
    const pad = Math.max(0.9, size * 0.055);
    const bx = x + pad; const by = y + pad; const bs = size - pad * 2; const rad = bs * 0.17;
    const g = c.createLinearGradient(bx, by, bx + bs, by + bs);
    g.addColorStop(0, shade(color, 0.36));
    g.addColorStop(0.5, color);
    g.addColorStop(1, shade(color, -0.32));
    c.fillStyle = g;
    rr(c, bx, by, bs, bs, rad);
    c.fill();
    c.strokeStyle = 'rgba(0, 0, 0, .28)';
    c.lineWidth = 1;
    c.stroke();
    c.fillStyle = 'rgba(255, 255, 255, .30)';
    rr(c, bx + bs * 0.15, by + bs * 0.13, bs * 0.7, bs * 0.2, rad * 0.7);
    c.fill();
    if (glow > 0) {
      c.fillStyle = `rgba(255, 255, 255, ${glow * 0.35})`;
      rr(c, bx, by, bs, bs, rad);
      c.fill();
    }
    if (alpha != null) c.globalAlpha = 1;
  }
  function resizeCanvas() {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const dpr = window.devicePixelRatio || 1;
    const pw = Math.round(rect.width * dpr);
    const ph = Math.round(rect.height * dpr);
    if (canvas.width !== pw || canvas.height !== ph) {
      canvas.width = pw;
      canvas.height = ph;
    }
    ctx.setTransform(pw / W, 0, 0, ph / H, 0, 0);
  }
  function spawnParticles(x, y, count, colors) {
    if (reducedMotion) return;
    const cols = colors && colors.length ? colors : ['#ffffff'];
    for (let i = 0; i < count; i += 1) {
      const a = Math.random() * Math.PI * 2;
      const sp = 30 + Math.random() * 120;
      particles.push({
        x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 20,
        life: 0.3 + Math.random() * 0.3, maxLife: 0.6,
        size: 1.2 + Math.random() * 2.2,
        color: cols[Math.floor(Math.random() * cols.length)],
      });
    }
  }
  function addFloater(text, color) {
    if (reducedMotion) return;
    floaters.push({ text, color: color || '#ffe9b0', life: 1, maxLife: 1 });
  }
  function shakeBoard() {
    if (reducedMotion) return;
    canvas.classList.remove('is-shake');
    void canvas.offsetWidth;
    canvas.classList.add('is-shake');
    clearTimeout(shakeTimer);
    shakeTimer = setTimeout(() => canvas.classList.remove('is-shake'), 280);
  }
  function landEffect(p) {
    if (reducedMotion) return;
    const color = COLORS[p.type];
    p.shape.forEach((row, r) => row.forEach((v, c) => {
      if (v && p.y + r >= 0) spawnParticles((p.x + c) * CELL + CELL / 2, (p.y + r) * CELL + CELL / 2, 2, [color, '#ffffff']);
    }));
  }
  function triggerClear(rows, colorsList, gained, count) {
    if (reducedMotion) return;
    rows.forEach((r, i) => {
      flashRows.push({ row: r, life: 0.34, maxLife: 0.34 });
      const cols = (colorsList[i] || []).filter(Boolean);
      for (let k = 0; k < 6; k += 1) spawnParticles((k + 0.5) * (W / 6), r * CELL + CELL / 2, 3, cols);
    });
    const names = ['', '单行消除', '双行消除', '三行消除', 'TETRIS!'];
    addFloater(`${names[count] || '消除'}  +${gained}`, count === 4 ? '#fde68a' : '#ffe9b0');
    shakeBoard();
  }
  function stepEffects(dt) {
    for (let i = particles.length - 1; i >= 0; i -= 1) {
      const pt = particles[i];
      pt.life -= dt;
      if (pt.life <= 0) { particles.splice(i, 1); continue; }
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vx *= (1 - 2.2 * dt);
      pt.vy = pt.vy * (1 - 2.2 * dt) + 90 * dt;
    }
    for (let i = flashRows.length - 1; i >= 0; i -= 1) {
      flashRows[i].life -= dt;
      if (flashRows[i].life <= 0) flashRows.splice(i, 1);
    }
    for (let i = floaters.length - 1; i >= 0; i -= 1) {
      floaters[i].life -= dt;
      if (floaters[i].life <= 0) floaters.splice(i, 1);
    }
    if (hurtFlash > 0) hurtFlash = Math.max(0, hurtFlash - dt);
  }
  function detectPieceChange(now) {
    if (!piece) { lastPieceSig = ''; return; }
    const sig = `${piece.type}:${piece.x}:${piece.shape.map((r) => r.join('')).join('/')}`;
    if (sig !== lastPieceSig) { lastPieceSig = sig; glowUntil = now + 140; }
  }

  /* ---------------- 绘制（纯表现层，不读写规则状态） ---------------- */
  function draw(now) {
    resizeCanvas();
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#081120');
    bg.addColorStop(1, '#0b1729');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    ctx.strokeStyle = 'rgba(255, 255, 255, .045)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 1; i < COLS; i += 1) { ctx.moveTo(i * CELL + .5, 0); ctx.lineTo(i * CELL + .5, H); }
    for (let j = 1; j < ROWS; j += 1) { ctx.moveTo(0, j * CELL + .5); ctx.lineTo(W, j * CELL + .5); }
    ctx.stroke();

    for (let r = 0; r < ROWS; r += 1) for (let c = 0; c < COLS; c += 1) {
      const v = grid[r][c];
      if (v >= 0) drawBlock(ctx, c * CELL, r * CELL, CELL, COLORS[v], null, 0);
    }

    if (piece && running && !over) {
      let gy = piece.y;
      while (!collides(piece.shape, piece.x, gy + 1)) gy += 1;
      if (gy !== piece.y) {
        piece.shape.forEach((row, r) => row.forEach((v, c) => {
          if (!v || gy + r < 0) return;
          const x = (piece.x + c) * CELL; const y = (gy + r) * CELL;
          ctx.fillStyle = rgba(COLORS[piece.type], 0.13);
          rr(ctx, x + 2, y + 2, CELL - 4, CELL - 4, 4);
          ctx.fill();
          ctx.strokeStyle = rgba(COLORS[piece.type], 0.5);
          ctx.lineWidth = 1.4;
          ctx.stroke();
        }));
      }
    }

    const glow = now < glowUntil && !reducedMotion ? Math.max(0, (glowUntil - now) / 140) : 0;
    if (piece) piece.shape.forEach((row, r) => row.forEach((v, c) => {
      if (v && piece.y + r >= 0) drawBlock(ctx, (piece.x + c) * CELL, (piece.y + r) * CELL, CELL, COLORS[piece.type], null, glow);
    }));

    for (const f of flashRows) {
      const p = 1 - f.life / f.maxLife;
      ctx.fillStyle = `rgba(255, 255, 255, ${(0.2 + p * 0.72) * (1 - p)})`;
      ctx.fillRect(0, f.row * CELL, W, CELL);
    }

    for (const pt of particles) {
      ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    floaters.forEach((fl, i) => {
      const p = 1 - fl.life / fl.maxLife;
      ctx.globalAlpha = Math.min(1, fl.life / 0.3);
      ctx.fillStyle = fl.color;
      ctx.font = 'bold 15px "PingFang SC", "Microsoft YaHei", sans-serif';
      ctx.textAlign = 'center';
      ctx.shadowColor = 'rgba(0, 0, 0, .75)';
      ctx.shadowBlur = 8;
      ctx.fillText(fl.text, W / 2, H * 0.33 - p * 18 - i * 20);
      ctx.shadowBlur = 0;
    });
    ctx.globalAlpha = 1;

    if (hurtFlash > 0) {
      ctx.fillStyle = `rgba(239, 68, 68, ${hurtFlash * 0.5})`;
      ctx.fillRect(0, 0, W, H);
    }
  }
  function frame(now) {
    const dt = lastDraw ? Math.min(0.05, (now - lastDraw) / 1000) : 0;
    lastDraw = now;
    stepEffects(dt);
    detectPieceChange(now);
    draw(now);
    raf = requestAnimationFrame(frame);
  }

  /* ---------------- 规则层（原样保留，仅插入特效钩子） ---------------- */
  function merge() {
    piece.shape.forEach((row, r) => row.forEach((v, c) => {
      if (v && piece.y + r >= 0) grid[piece.y + r][piece.x + c] = piece.type;
    }));
    landEffect(piece);
    let cleared = 0;
    const clearedRows = [];
    const clearedColors = [];
    for (let r = ROWS - 1; r >= 0; r -= 1) {
      if (grid[r].every((v) => v !== -1)) {
        clearedRows.push(r);
        clearedColors.push(grid[r].map((v) => (v >= 0 ? COLORS[v] : null)));
        grid.splice(r, 1);
        grid.unshift(Array(COLS).fill(-1));
        cleared += 1;
        r += 1;
      }
    }
    if (cleared) {
      const scoreBefore = score;
      lines += cleared;
      score += [0, 100, 300, 500, 800][cleared] * (Math.floor(lines / 10) + 1);
      triggerClear(clearedRows, clearedColors, score - scoreBefore, cleared);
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
    scoreEl.textContent = score;
    linesEl.textContent = lines;
    levelEl.textContent = Math.floor(lines / 10) + 1;
    draw(performance.now());
  }
  function endGame() {
    over = true; running = false; clearTimeout(timer);
    hurtFlash = 0.5;
    shakeBoard();
    msgEl.textContent = `游戏结束，本局得分 ${score}，消除 ${lines} 行`;
    msgEl.className = 'game-message lose';
    void sdk.submitResult({ gameKey: 'tetris', boardKey: 'tetris', metric: 'score', value: score });
  }
  function reset() {
    clearTimeout(timer);
    grid = emptyGrid(); bag = []; piece = null;
    score = 0; lines = 0; submitted = 0; over = false; running = false;
    particles = []; floaters = []; flashRows = [];
    glowUntil = 0; lastPieceSig = ''; hurtFlash = 0;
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
  window.addEventListener('resize', resizeCanvas);
  if ('ResizeObserver' in window) new ResizeObserver(resizeCanvas).observe(canvas);
  reset();
  frame(performance.now());
})();
