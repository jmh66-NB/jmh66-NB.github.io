(() => {
  'use strict';
  const sdk = window.GameSdk.setup({
    gameKey: 'planes', title: '飞机大战', icon: '✈️',
    subtitle: '方向键 / WASD / 指针控制，自动开火，击落敌机得分',
    boards: [{ key: 'planes', label: '飞机大战 · 经典', metric: 'score' }],
  });

  const stage = document.getElementById('game-stage');
  stage.innerHTML = `
    <div class="game-info-row"><span>得分 <strong id="g-score">0</strong></span><span>生命 <strong id="g-lives">3</strong></span></div>
    <canvas id="g-canvas" class="game-canvas" width="360" height="540" aria-label="飞机大战画面"></canvas>
    <div class="game-controls"><button id="g-start" class="game-btn primary" type="button">开始 / 暂停</button><button id="g-restart" class="game-btn" type="button">重新开始</button></div>
    <p id="g-msg" class="game-message">移动躲避敌机与子弹，击落一架敌机得 10 分。</p>`;

  const canvas = document.getElementById('g-canvas');
  const ctx = canvas.getContext('2d');
  const scoreEl = document.getElementById('g-score');
  const livesEl = document.getElementById('g-lives');
  const msgEl = document.getElementById('g-msg');
  const W = canvas.width; const H = canvas.height;
  let player = { x: W / 2, y: H - 46, w: 26, h: 30 };
  let bullets = []; let enemies = []; let enemyBullets = [];
  let score = 0; let lives = 3; let frame = 0; let raf = null;
  let running = false; let over = false; let submitted = 0;
  const keys = new Set();

  function reset() {
    cancelAnimationFrame(raf);
    player = { x: W / 2, y: H - 46, w: 26, h: 30 };
    bullets = []; enemies = []; enemyBullets = [];
    score = 0; lives = 3; frame = 0; submitted = 0; over = false; running = false;
    msgEl.textContent = '移动躲避敌机与子弹，击落一架敌机得 10 分。';
    msgEl.className = 'game-message';
    render();
  }

  function fire() {
    if (frame % 12 === 0) bullets.push({ x: player.x, y: player.y - 18, vy: -7 });
    if (frame % 80 === 0 && enemies.length < 8) {
      enemies.push({
        x: 24 + Math.random() * (W - 48), y: -24, w: 26, h: 26,
        vy: 1.6 + Math.random() * 1.6 + Math.min(score / 600, 2),
      });
    }
    if (frame % 65 === 0 && enemies.length) {
      const e = enemies[Math.floor(Math.random() * enemies.length)];
      enemyBullets.push({ x: e.x, y: e.y + 14, vy: 3.4 });
    }
  }

  function hit(a, b) {
    return Math.abs(a.x - b.x) < (a.w + b.w) / 2 && Math.abs(a.y - b.y) < (a.h + b.h) / 2;
  }

  function endGame() {
    over = true; running = false; cancelAnimationFrame(raf);
    msgEl.textContent = `被击落了，本局得分 ${score}`;
    msgEl.className = 'game-message lose';
    void sdk.submitResult({ gameKey: 'planes', boardKey: 'planes', metric: 'score', value: score });
    render();
  }

  function loop() {
    if (!running) return;
    frame += 1;
    const speed = 4.5;
    if (keys.has('ArrowLeft') || keys.has('a')) player.x -= speed;
    if (keys.has('ArrowRight') || keys.has('d')) player.x += speed;
    if (keys.has('ArrowUp') || keys.has('w')) player.y -= speed;
    if (keys.has('ArrowDown') || keys.has('s')) player.y += speed;
    player.x = Math.max(16, Math.min(W - 16, player.x));
    player.y = Math.max(30, Math.min(H - 20, player.y));
    fire();
    bullets.forEach((b) => { b.y += b.vy; });
    enemyBullets.forEach((b) => { b.y += b.vy; });
    enemies.forEach((e) => { e.y += e.vy; });

    bullets = bullets.filter((b) => b.y > -10);
    enemyBullets = enemyBullets.filter((b) => b.y < H + 10);
    enemies = enemies.filter((e) => e.y < H + 30);

    bullets.forEach((b) => {
      const idx = enemies.findIndex((e) => hit(e, b));
      if (idx >= 0) {
        enemies.splice(idx, 1);
        b.y = -99;
        score += 10;
        if (score > submitted) {
          submitted = score;
          void sdk.submitResult({ gameKey: 'planes', boardKey: 'planes', metric: 'score', value: score });
        }
      }
    });

    if (enemies.some((e) => hit(e, player)) || enemyBullets.some((b) => hit({ ...b, w: 8, h: 12 }, player))) {
      lives -= 1;
      enemies = []; enemyBullets = [];
      if (lives <= 0) { endGame(); return; }
      player.y = H - 46;
    }
    render();
    raf = requestAnimationFrame(loop);
  }

  function render() {
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(148,163,184,.06)';
    for (let y = (frame * 2) % 40; y < H; y += 40) ctx.fillRect(0, y, W, 1);
    bullets.forEach((b) => { ctx.fillStyle = '#38bdf8'; ctx.fillRect(b.x - 2, b.y - 8, 4, 12); });
    enemyBullets.forEach((b) => { ctx.fillStyle = '#fb7185'; ctx.fillRect(b.x - 3, b.y - 5, 6, 10); });
    enemies.forEach((e) => {
      ctx.fillStyle = '#f87171';
      ctx.beginPath(); ctx.moveTo(e.x, e.y + 14); ctx.lineTo(e.x - 13, e.y - 12); ctx.lineTo(e.x + 13, e.y - 12); ctx.closePath(); ctx.fill();
    });
    ctx.fillStyle = '#34d399';
    ctx.beginPath();
    ctx.moveTo(player.x, player.y - 16);
    ctx.lineTo(player.x - 14, player.y + 14);
    ctx.lineTo(player.x + 14, player.y + 14);
    ctx.closePath(); ctx.fill();
    scoreEl.textContent = score;
    livesEl.textContent = lives;
  }

  function toggle() {
    if (over) reset();
    running = !running;
    if (running) { msgEl.textContent = ''; raf = requestAnimationFrame(loop); }
    else { cancelAnimationFrame(raf); msgEl.textContent = '已暂停'; }
  }

  document.addEventListener('keydown', (e) => {
    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'w', 'a', 's', 'd'].includes(e.key)) {
      keys.add(e.key);
      if (!['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName)) e.preventDefault();
    }
  });
  document.addEventListener('keyup', (e) => keys.delete(e.key));
  function movePointer(e) {
    if (!running) return;
    const rect = canvas.getBoundingClientRect();
    const scaleX = W / rect.width; const scaleY = H / rect.height;
    player.x = (e.clientX - rect.left) * scaleX;
    player.y = (e.clientY - rect.top) * scaleY;
  }
  canvas.addEventListener('pointermove', movePointer);
  canvas.addEventListener('pointerdown', movePointer);
  document.getElementById('g-start').addEventListener('click', toggle);
  document.getElementById('g-restart').addEventListener('click', () => { reset(); toggle(); });
  window.addEventListener('visibilitychange', () => { if (document.hidden && running) toggle(); });
  reset();
})();
