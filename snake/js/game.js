(() => {
  'use strict';
  const sdk = window.GameSdk.setup({
    gameKey: 'snake', title: '贪吃蛇', icon: '🐍',
    subtitle: '方向键 / WASD 控制，吃到食物加分，撞墙或撞到自己结束',
    boards: [{ key: 'snake', label: '贪吃蛇 · 经典', metric: 'score' }],
  });

  const stage = document.getElementById('game-stage');
  stage.innerHTML = `
    <div class="game-info-row"><span>本局得分 <strong id="g-score">0</strong></span><span>长度 <strong id="g-len">3</strong></span></div>
    <canvas id="g-canvas" class="game-canvas" width="400" height="400" aria-label="贪吃蛇棋盘"></canvas>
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
    <p id="g-msg" class="game-message"></p>`;

  const canvas = document.getElementById('g-canvas');
  const ctx = canvas.getContext('2d');
  const scoreEl = document.getElementById('g-score');
  const lenEl = document.getElementById('g-len');
  const msgEl = document.getElementById('g-msg');
  const SIZE = 20;
  const CELL = canvas.width / SIZE;
  let snake = [];
  let food = null;
  let dir = 'right';
  let queue = [];
  let score = 0;
  let timer = null;
  let running = false;
  let over = false;
  let submitted = 0;
  let bestKnown = null;

  function placeFood() {
    const taken = new Set(snake.map((p) => `${p.x},${p.y}`));
    const free = [];
    for (let x = 0; x < SIZE; x += 1) for (let y = 0; y < SIZE; y += 1) {
      if (!taken.has(`${x},${y}`)) free.push({ x, y });
    }
    food = free.length ? free[Math.floor(Math.random() * free.length)] : null;
  }

  function draw() {
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = 'rgba(148,163,184,.10)';
    for (let i = 1; i < SIZE; i += 1) {
      ctx.beginPath(); ctx.moveTo(i * CELL, 0); ctx.lineTo(i * CELL, canvas.height); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, i * CELL); ctx.lineTo(canvas.width, i * CELL); ctx.stroke();
    }
    if (food) {
      ctx.fillStyle = '#f87171';
      ctx.beginPath();
      ctx.arc(food.x * CELL + CELL / 2, food.y * CELL + CELL / 2, CELL * 0.36, 0, Math.PI * 2);
      ctx.fill();
    }
    snake.forEach((part, index) => {
      ctx.fillStyle = index === 0 ? '#34d399' : '#10b981';
      ctx.fillRect(part.x * CELL + 1, part.y * CELL + 1, CELL - 2, CELL - 2);
    });
    scoreEl.textContent = score;
    lenEl.textContent = snake.length;
  }

  function step() {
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
      placeFood();
      if (score > submitted) {
        submitted = score;
        void sdk.submitResult({ gameKey: 'snake', boardKey: 'snake', metric: 'score', value: score });
      }
    } else snake.pop();
    draw();
    scheduleSave();
    timer = setTimeout(step, Math.max(70, 150 - Math.floor(score / 50) * 6));
  }

  function scheduleSave() {
    clearTimeout(window.__snakeSave);
    window.__snakeSave = setTimeout(() => {
      if (!over && running) void sdk.saveProgress('snake', { snake, food, dir, score });
    }, 500);
  }

  function pause() {
    running = false;
    clearTimeout(timer);
    if (!over) void sdk.saveProgress('snake', { snake, food, dir, score });
    msgEl.textContent = '已暂停，进度已保存';
  }

  function start() {
    if (over) reset();
    running = true;
    msgEl.textContent = '';
    clearTimeout(timer);
    timer = setTimeout(step, 150);
  }

  function endGame() {
    over = true;
    running = false;
    clearTimeout(timer);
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
    food = saved && saved.food ? saved.food : null;
    if (!food) placeFood();
    msgEl.textContent = '';
    msgEl.className = 'game-message';
    draw();
  }

  function turn(next) {
    const opposite = { up: 'down', down: 'up', left: 'right', right: 'left' };
    const last = queue.length ? queue[queue.length - 1] : dir;
    if (next === opposite[last]) return;
    if (queue.length < 2) queue.push(next);
  }

  const keys = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', w: 'up', s: 'down', a: 'left', d: 'right' };
  document.addEventListener('keydown', (event) => {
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

  void sdk.getBest('snake', 'score').then((v) => { bestKnown = v; });
  void sdk.loadProgress('snake').then((saved) => reset(saved));
})();
