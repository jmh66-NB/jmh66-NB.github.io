(() => {
  'use strict';
  const sdk = window.GameSdk.setup({
    gameKey: 'snake', title: '贪吃蛇', icon: '🐍',
    subtitle: '方向键 / WASD 控制，吃到食物加分，撞墙或撞到自己结束',
    boards: [{ key: 'snake', label: '贪吃蛇 · 经典', metric: 'score' }],
  });

  const stage = document.getElementById('game-stage');
  stage.innerHTML = `
    <div class="snake-game">
      <div class="game-info-row"><span>本局得分 <strong id="g-score">0</strong></span><span>长度 <strong id="g-len">3</strong></span></div>
      <div class="snake-wrap" id="g-wrap">
        <canvas id="g-canvas" class="game-canvas" width="400" height="400" aria-label="贪吃蛇棋盘"></canvas>
      </div>
      <div class="game-controls">
        <button id="g-start" class="game-btn primary" type="button">开始 / 暂停</button>
        <button id="g-restart" class="game-btn" type="button">重新开始</button>
      </div>
      <div class="game-dpad" aria-label="方向控制">
        <button class="up" data-dir="up" type="button">↑</button>
        <button class="left" data-dir="left" type="button">←</button>
        <button class="down" data-dir="down" type="button">↓</button>
        <button class="right" data-dir="right" type="button">→</button>
      </div>
      <p id="g-msg" class="game-message"></p>
    </div>`;

  const canvas = document.getElementById('g-canvas');
  const ctx = canvas.getContext('2d');
  const wrapEl = document.getElementById('g-wrap');
  const scoreEl = document.getElementById('g-score');
  const lenEl = document.getElementById('g-len');
  const msgEl = document.getElementById('g-msg');
  const reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const SIZE = 20;
  let snake = [];
  let prevSnake = [];
  let food = null;
  let dir = 'right';
  let queue = [];
  let score = 0;
  let timer = null;
  let running = false;
  let over = false;
  let submitted = 0;
  let bestKnown = null;

  /* ---------------- 表现层状态 ---------------- */
  let boardPx = 0;
  let dpr = 1;
  let stepAt = 0;
  let stepDuration = 150;
  let flashUntil = 0;
  let shakeTimer = null;
  let bursts = [];

  function placeFood() {
    const taken = new Set(snake.map((p) => `${p.x},${p.y}`));
    const free = [];
    for (let x = 0; x < SIZE; x += 1) for (let y = 0; y < SIZE; y += 1) {
      if (!taken.has(`${x},${y}`)) free.push({ x, y });
    }
    food = free.length ? free[Math.floor(Math.random() * free.length)] : null;
  }

  function resizeCanvas() {
    const w = Math.round(canvas.getBoundingClientRect().width);
    if (!w || (w === boardPx && dpr === (window.devicePixelRatio || 1))) return;
    boardPx = w;
    dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(w * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function spawnBurst(cell) {
    if (reducedMotion || !food) return;
    const cx = (food.x + 0.5) * cell;
    const cy = (food.y + 0.5) * cell;
    bursts.push({ kind: 'text', x: cx, y: cy, born: performance.now() });
    for (let i = 0; i < 8; i += 1) {
      const a = (Math.PI * 2 * i) / 8 + Math.random() * 0.3;
      const sp = cell * (1.6 + Math.random() * 1.2);
      bursts.push({
        kind: 'spark', x: cx, y: cy,
        vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
        born: performance.now(),
      });
    }
  }

  function shakeBoard() {
    if (reducedMotion) return;
    wrapEl.classList.remove('is-shake');
    void wrapEl.offsetWidth;
    wrapEl.classList.add('is-shake');
    clearTimeout(shakeTimer);
    shakeTimer = setTimeout(() => wrapEl.classList.remove('is-shake'), 300);
  }

  function roundRect(x, y, w, h, r) {
    const rad = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.arcTo(x + w, y, x + w, y + h, rad);
    ctx.arcTo(x + w, y + h, x, y + h, rad);
    ctx.arcTo(x, y + h, x, y, rad);
    ctx.arcTo(x, y, x + w, y, rad);
    ctx.closePath();
  }

  function drawBoard(size, cell) {
    const grass = ctx.createLinearGradient(0,0,size*.4,size);
    grass.addColorStop(0,'#123939');
    grass.addColorStop(1,'#082526');
    ctx.fillStyle = grass;
    ctx.fillRect(0, 0, size, size);

    ctx.fillStyle = 'rgba(111,231,166,.055)';
    for (let y = 0; y < SIZE; y += 1) {
      for (let x = 0; x < SIZE; x += 1) {
        if ((x + y) % 2 === 0) ctx.fillRect(x * cell, y * cell, cell, cell);
      }
    }
    ctx.strokeStyle = 'rgba(255, 255, 255, .045)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 1; i < SIZE; i += 1) {
      const p = Math.round(i * cell) + 0.5;
      ctx.moveTo(p, 0); ctx.lineTo(p, size);
      ctx.moveTo(0, p); ctx.lineTo(size, p);
    }
    ctx.stroke();
  }

  function drawApple(cx, cy, r, now) {
    const glow = ctx.createRadialGradient(cx,cy,r*.6,cx,cy,r*2.4);
    glow.addColorStop(0,'#ff875854');
    glow.addColorStop(1,'#ff875800');
    ctx.fillStyle = glow;
    ctx.fillRect(cx-r*2.4,cy-r*2.4,r*4.8,r*4.8);
    const pulse = reducedMotion ? 1 : 1 + 0.04 * Math.sin(now / 320);
    const rr = r * pulse;
    ctx.strokeStyle = '#7a4a22';
    ctx.lineWidth = Math.max(1.5, rr * 0.16);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx, cy - rr * 0.5);
    ctx.quadraticCurveTo(cx + rr * 0.15, cy - rr * 1.05, cx + rr * 0.45, cy - rr);
    ctx.stroke();

    ctx.fillStyle = '#3fae5a';
    ctx.beginPath();
    ctx.ellipse(cx + rr * 0.62, cy - rr * 0.88, rr * 0.46, rr * 0.22, -0.55, 0, Math.PI * 2);
    ctx.fill();

    const grad = ctx.createRadialGradient(cx - rr * 0.35, cy - rr * 0.35, rr * 0.15, cx, cy, rr * 1.05);
    grad.addColorStop(0, '#ff8a7a');
    grad.addColorStop(0.45, '#ef4444');
    grad.addColorStop(1, '#b91c1c');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, rr, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = 'rgba(255, 255, 255, .55)';
    ctx.beginPath();
    ctx.ellipse(cx - rr * 0.34, cy - rr * 0.36, rr * 0.22, rr * 0.13, -0.6, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawSnake(cell, t) {
    const n = snake.length;
    const prevLast = prevSnake.length ? prevSnake[prevSnake.length - 1] : null;
    const pad = Math.max(1, cell * 0.06);
    const points = [];
    for (let i = 0; i < n; i += 1) {
      const to = snake[i];
      const from = prevSnake[i] || prevLast || to;
      points.push({ x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t });
    }

    for (let i = n - 1; i >= 0; i -= 1) {
      const p = points[i];
      const k = n === 1 ? 0 : i / (n - 1);
      const hue = 77 + k * 65;
      const sat = 88 - k * 18;
      const light = 64 - k * 20;
      ctx.fillStyle = `hsl(${hue}, ${sat}%, ${light}%)`;
      roundRect(p.x * cell + pad, p.y * cell + pad, cell - pad * 2, cell - pad * 2, cell * 0.28);
      ctx.fill();
      if (i === 0) {
        ctx.fillStyle = 'rgba(255, 255, 255, .18)';
        roundRect(
          p.x * cell + pad * 2.2, p.y * cell + pad * 2,
          cell - pad * 4.4, (cell - pad * 2) * 0.28, cell * 0.14,
        );
        ctx.fill();
      }
    }

    const head = points[0];
    if (!head) return;
    const vx = dir === 'right' ? 1 : dir === 'left' ? -1 : 0;
    const vy = dir === 'down' ? 1 : dir === 'up' ? -1 : 0;
    const cx = (head.x + 0.5) * cell;
    const cy = (head.y + 0.5) * cell;
    const px = -vy;
    const py = vx;
    ctx.save();
    ctx.translate(cx,cy);
    ctx.rotate(Math.atan2(vy,vx));
    ctx.strokeStyle = '#ff7c94';
    ctx.lineWidth = cell*.075;
    ctx.beginPath();
    ctx.moveTo(cell*.42,0);
    ctx.lineTo(cell*.62,0);
    ctx.lineTo(cell*.7,cell*.09);
    ctx.moveTo(cell*.62,0);
    ctx.lineTo(cell*.7,-cell*.09);
    ctx.stroke();
    ctx.restore();
    const eyeOff = cell * 0.2;
    const fwd = cell * 0.13;
    for (let k = -1; k <= 1; k += 2) {
      const ex = cx + px * eyeOff * k + vx * fwd;
      const ey = cy + py * eyeOff * k + vy * fwd;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(ex, ey, cell * 0.135, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#10161f';
      ctx.beginPath();
      ctx.arc(ex + vx * cell * 0.045, ey + vy * cell * 0.045, cell * 0.068, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawBursts(now, cell) {
    if (!bursts.length) return;
    bursts = bursts.filter((b) => now - b.born < 420);
    for (const b of bursts) {
      const age = Math.min(1, (now - b.born) / 420);
      const alpha = 1 - age;
      ctx.globalAlpha = alpha;
      if (b.kind === 'text') {
        ctx.fillStyle = '#fde68a';
        ctx.font = `700 ${Math.max(12, Math.round(cell * 0.8))}px system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.fillText('+10', b.x, b.y - age * cell * 1.4);
      } else {
        ctx.fillStyle = '#fbbf24';
        ctx.beginPath();
        ctx.arc(b.x + b.vx * age * 0.35, b.y + b.vy * age * 0.35, Math.max(1.5, cell * 0.1 * (1 - age)), 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  }

  function draw(now) {
    resizeCanvas();
    if (!boardPx) return;
    const size = boardPx;
    const cell = size / SIZE;
    const t = running && !over && !reducedMotion
      ? Math.min(1, Math.max(0, (now - stepAt) / stepDuration))
      : 1;
    drawBoard(size, cell);
    if (food) drawApple((food.x + 0.5) * cell, (food.y + 0.5) * cell, cell * 0.39, now);
    drawSnake(cell, t);
    drawBursts(now, cell);
    if (flashUntil > now) {
      ctx.fillStyle = `rgba(248, 113, 113, ${((flashUntil - now) / 260) * 0.28})`;
      ctx.fillRect(0, 0, size, size);
    }
    requestAnimationFrame(draw);
  }

  function step() {
    prevSnake = snake.map((p) => ({ x: p.x, y: p.y }));
    stepAt = performance.now();
    if (queue.length) dir = queue.shift();
    const head = { x: snake[0].x, y: snake[0].y };
    if (dir === 'up') head.y -= 1;
    if (dir === 'down') head.y += 1;
    if (dir === 'left') head.x -= 1;
    if (dir === 'right') head.x += 1;
    const hitWall = head.x < 0 || head.y < 0 || head.x >= SIZE || head.y >= SIZE;
    const hitSelf = snake.slice(0, -1).some((p) => p.x === head.x && p.y === head.y);
    if (hitWall || hitSelf) { endGame(); return; }
    snake.unshift(head);
    if (food && head.x === food.x && head.y === food.y) {
      score += 10;
      spawnBurst(boardPx / SIZE);
      placeFood();
      if (score > submitted) {
        submitted = score;
        void sdk.submitResult({ gameKey: 'snake', boardKey: 'snake', metric: 'score', value: score });
      }
    } else snake.pop();
    scoreEl.textContent = score;
    lenEl.textContent = snake.length;
    scheduleSave();
    stepDuration = Math.max(70, 150 - Math.floor(score / 50) * 6);
    timer = setTimeout(step, stepDuration);
  }

  function scheduleSave() {
    clearTimeout(window.__snakeSave);
    window.__snakeSave = setTimeout(() => {
      if (!over && running) void sdk.saveProgress('snake', { snake, food, dir, score });
    }, 500);
  }

  function pause() {
    document.getElementById('g-start').textContent = '继续游戏';
    running = false;
    clearTimeout(timer);
    if (!over) void sdk.saveProgress('snake', { snake, food, dir, score });
    msgEl.textContent = '已暂停，进度已保存';
  }

  function start() {
    if (over) reset();
    document.getElementById('g-start').textContent = '暂停';
    running = true;
    msgEl.textContent = '';
    clearTimeout(timer);
    prevSnake = snake.map((p) => ({ x: p.x, y: p.y }));
    stepAt = performance.now();
    stepDuration = 150;
    timer = setTimeout(step, 150);
  }

  function endGame() {
    document.getElementById('g-start').textContent = '再来一局';
    over = true;
    running = false;
    clearTimeout(timer);
    flashUntil = performance.now() + 260;
    shakeBoard();
    msgEl.textContent = `游戏结束，本局得分 ${score}`;
    msgEl.className = 'game-message lose';
    void sdk.submitResult({ gameKey: 'snake', boardKey: 'snake', metric: 'score', value: score })
      .then((res) => {
        if (!res.guest && res.improved && (bestKnown == null || score > bestKnown)) {
          msgEl.textContent = `新纪录！本局 ${score} 分，鸡米花分 +${res.jimihuaPoints}`;
        }
      }).catch(() => {});
    void sdk.saveProgress('snake', null);
  }

  function reset(saved) {
    document.getElementById('g-start').textContent = saved ? '继续游戏' : '开始游戏';
    clearTimeout(timer);
    over = false;
    running = false;
    score = saved && Number(saved.score) ? Number(saved.score) : 0;
    submitted = score;
    queue = [];
    dir = (saved && saved.dir) || 'right';
    snake = saved && Array.isArray(saved.snake) && saved.snake.length >= 3
      ? saved.snake
      : [{ x: 8, y: 10 }, { x: 7, y: 10 }, { x: 6, y: 10 }];
    prevSnake = snake.map((p) => ({ x: p.x, y: p.y }));
    food = saved && saved.food ? saved.food : null;
    if (!food) placeFood();
    bursts = [];
    flashUntil = 0;
    msgEl.textContent = '';
    msgEl.className = 'game-message';
    scoreEl.textContent = score;
    lenEl.textContent = snake.length;
  }

  function turn(next) {
    const opposite = { up: 'down', down: 'up', left: 'right', right: 'left' };
    const last = queue.length ? queue[queue.length - 1] : dir;
    if (next === opposite[last]) return;
    if (queue.length < 2) queue.push(next);
  }

  const keys = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', w: 'up', s: 'down', a: 'left', d: 'right' };
  document.addEventListener('keydown', (event) => {
    if (event.key === ' ' && !['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName)) {
      event.preventDefault();
      if (running) pause(); else start();
      return;
    }
    const next = keys[event.key] || keys[event.key.toLowerCase()];
    if (next && !['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName)) {
      event.preventDefault();
      turn(next);
    }
  });
  document.querySelectorAll('[data-dir]').forEach((btn) => btn.addEventListener('click', () => turn(btn.dataset.dir)));
  document.getElementById('g-start').addEventListener('click', () => { if (running) pause(); else start(); });
  document.getElementById('g-restart').addEventListener('click', () => {
    void sdk.saveProgress('snake', null).then(() => { reset(); start(); });
  });
  window.addEventListener('visibilitychange', () => { if (document.hidden && running) pause(); });
  window.addEventListener('resize', resizeCanvas);
  if ('ResizeObserver' in window) new ResizeObserver(resizeCanvas).observe(canvas);

  /* 棋盘滑动手势（鼠标 / 触屏） */
  let tracking = false;
  let startX = 0;
  let startY = 0;
  canvas.addEventListener('pointerdown', (e) => {
    tracking = true;
    startX = e.clientX;
    startY = e.clientY;
  });
  canvas.addEventListener('pointerup', (e) => {
    if (!tracking) return;
    tracking = false;
    const dx = e.clientX - startX;
    const dy = e.clientY - startY;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 18) return;
    if (Math.abs(dx) > Math.abs(dy)) turn(dx > 0 ? 'right' : 'left');
    else turn(dy > 0 ? 'down' : 'up');
  });
  canvas.addEventListener('pointercancel', () => { tracking = false; });

  void sdk.getBest('snake', 'score').then((v) => { bestKnown = v; });
  void sdk.loadProgress('snake').then((saved) => reset(saved));
  requestAnimationFrame(draw);
})();
