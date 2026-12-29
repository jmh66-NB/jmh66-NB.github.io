(() => {
  'use strict';
  const sdk = window.GameSdk.setup({
    gameKey: 'planes', title: '飞机大战', icon: '✈️',
    subtitle: '方向键 / WASD / 指针控制，自动开火，击落敌机得分',
    boards: [{ key: 'planes', label: '飞机大战 · 经典', metric: 'score' }],
  });

  const stage = document.getElementById('game-stage');
  stage.innerHTML = `
    <div class="planes-game">
      <div class="game-info-row"><span>得分 <strong id="g-score">0</strong></span><span>生命 <strong id="g-lives">3</strong></span></div>
      <div class="planes-wrap" id="g-wrap">
        <canvas id="g-canvas" class="game-canvas" width="360" height="540" aria-label="飞机大战画面"></canvas>
      </div>
      <div class="game-controls"><button id="g-start" class="game-btn primary" type="button">开始 / 暂停</button><button id="g-restart" class="game-btn" type="button">重新开始</button></div>
      <p id="g-msg" class="game-message">困难模式弹幕：敌机摇摆突进、追踪散射；击落一架仍得 10 分。</p>
    </div>`;

  const canvas = document.getElementById('g-canvas');
  const ctx = canvas.getContext('2d');
  const wrapEl = document.getElementById('g-wrap');
  const scoreEl = document.getElementById('g-score');
  const livesEl = document.getElementById('g-lives');
  const msgEl = document.getElementById('g-msg');
  const W = 360; const H = 540;
  const S = W / 480; // 精细绘制的设计坐标 480x640 与逻辑坐标 360x540 的缩放比
  const reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* 困难模式动画参数：取自参考文件的 hard 档，只驱动表现层节奏，不改计分口径与榜单端口 */
  const HARD = { spawnBase: 0.72, spawnMin: 0.26, speedMul: 1.14, fireMul: 0.72 };
  const ENEMY_DEFS = {
    scout:   { r: 13, speed: 118, fire: 0,   sway: 26, swaySpeed: 1.6 },
    fighter: { r: 17, speed: 84,  fire: 1.9, sway: 52, swaySpeed: 1.1 },
    bomber:  { r: 24, speed: 56,  fire: 2.6, sway: 0,  swaySpeed: 0 },
  };

  let player = { x: W / 2, y: H - 46, w: 26, h: 30 };
  let bullets = []; let enemies = []; let enemyBullets = [];
  let score = 0; let lives = 3; let frame = 0; let raf = null;
  let running = false; let over = false; let submitted = 0;
  const keys = new Set();

  /* ---------------- 表现层状态 ---------------- */
  let stars = [];
  let particles = [];
  let rings = [];
  let floaters = [];
  let hurtFlash = 0;
  let invulnUntil = 0;
  let shakeTimer = null;
  let target = null;
  let lastTs = 0;
  let gameTime = 0;
  let spawnTimer = 0;

  function rand(a, b) { return a + Math.random() * (b - a); }

  function resizeCanvas() {
    const rect = canvas.getBoundingClientRect();
    const w = Math.round(rect.width);
    if (!w) return;
    const dpr = window.devicePixelRatio || 1;
    const pw = Math.round(w * dpr);
    const ph = Math.round(rect.height * dpr);
    if (canvas.width === pw && canvas.height === ph) return;
    canvas.width = pw;
    canvas.height = ph;
    ctx.setTransform(pw / W, 0, 0, ph / H, 0, 0);
  }

  function initStars() {
    stars = [];
    for (let i = 0; i < 64; i += 1) {
      const layer = Math.random();
      stars.push({
        x: Math.random() * W, y: Math.random() * H,
        z: 0.35 + layer * 0.75,
        size: (0.7 + layer * 1.5) * S,
        alpha: 0.25 + layer * 0.55,
      });
    }
  }

  function updateStars(dt) {
    if (reducedMotion) return;
    for (const s of stars) {
      s.y += (18 + s.z * 68) * dt;
      if (s.y > H + 2) { s.y = -2; s.x = Math.random() * W; }
    }
  }

  function explode(x, y, count, colors) {
    if (reducedMotion) return;
    const cols = colors || ['#fbbf24', '#fb923c', '#f87171', '#ffffff'];
    for (let i = 0; i < count; i += 1) {
      const a = Math.random() * Math.PI * 2;
      const sp = rand(30, 190) * S;
      particles.push({
        x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
        life: rand(0.22, 0.52), maxLife: 0.52,
        size: rand(1.3, 3.0) * S,
        color: cols[Math.floor(Math.random() * cols.length)],
      });
    }
    rings.push({ x, y, r: 3 * S, maxR: (count > 16 ? 42 : 24) * S, life: 0.3, maxLife: 0.3, color: cols[0] });
  }

  function addFloater(x, y, text, color) {
    if (reducedMotion) return;
    floaters.push({ x, y, text, color: color || '#fde68a', life: 0.8, maxLife: 0.8 });
  }

  function shakeBoard() {
    if (reducedMotion) return;
    wrapEl.classList.remove('is-shake');
    void wrapEl.offsetWidth;
    wrapEl.classList.add('is-shake');
    clearTimeout(shakeTimer);
    shakeTimer = setTimeout(() => wrapEl.classList.remove('is-shake'), 280);
  }

  function drawBackground() {
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#07111f');
    bg.addColorStop(0.55, '#0a1a2e');
    bg.addColorStop(1, '#0b1526');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);
    for (const s of stars) {
      ctx.globalAlpha = s.alpha;
      ctx.fillStyle = '#cbd5e1';
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawPlayerPlane(p, now) {
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.scale(S, S);
    if (!reducedMotion) {
      const len = 13 + Math.random() * 8 + Math.sin(now / 100) * 2;
      const fg = ctx.createLinearGradient(0, 13, 0, 13 + len);
      fg.addColorStop(0, 'rgba(255, 231, 140, .95)');
      fg.addColorStop(0.45, 'rgba(255, 150, 50, .85)');
      fg.addColorStop(1, 'rgba(255, 80, 30, 0)');
      ctx.fillStyle = fg;
      ctx.beginPath();
      ctx.moveTo(-6, 13); ctx.lineTo(6, 13); ctx.lineTo(0, 13 + len); ctx.closePath();
      ctx.fill();
    }
    ctx.fillStyle = '#1d4ed8';
    ctx.beginPath(); ctx.moveTo(-8, 6); ctx.lineTo(-23, 15); ctx.lineTo(-21, 20); ctx.lineTo(-6, 14); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(8, 6); ctx.lineTo(23, 15); ctx.lineTo(21, 20); ctx.lineTo(6, 14); ctx.closePath(); ctx.fill();

    const wg = ctx.createLinearGradient(-26, 0, 26, 0);
    wg.addColorStop(0, '#60a5fa'); wg.addColorStop(0.5, '#bfdbfe'); wg.addColorStop(1, '#60a5fa');
    ctx.fillStyle = wg;
    ctx.beginPath();
    ctx.moveTo(0, -3); ctx.lineTo(27, 12); ctx.lineTo(21, 18); ctx.lineTo(0, 12);
    ctx.lineTo(-21, 18); ctx.lineTo(-27, 12); ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(-19, 11.5, 8, 2.4);
    ctx.fillRect(11, 11.5, 8, 2.4);

    const bg = ctx.createLinearGradient(-7, 0, 7, 0);
    bg.addColorStop(0, '#bfdbfe'); bg.addColorStop(0.5, '#ffffff'); bg.addColorStop(1, '#bfdbfe');
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.moveTo(0, -24);
    ctx.quadraticCurveTo(7, -12, 7, 6);
    ctx.lineTo(5, 17); ctx.lineTo(-5, 17); ctx.lineTo(-7, 6);
    ctx.quadraticCurveTo(-7, -12, 0, -24);
    ctx.closePath(); ctx.fill();

    const cg = ctx.createLinearGradient(0, -16, 0, -1);
    cg.addColorStop(0, '#7dd3fc'); cg.addColorStop(1, '#0369a1');
    ctx.fillStyle = cg;
    ctx.beginPath(); ctx.ellipse(0, -8, 4.6, 8, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, .6)';
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(0, -9, 3.2, Math.PI * 1.1, Math.PI * 1.9); ctx.stroke();
    ctx.restore();
  }

  function drawEnemy(e) {
    ctx.save();
    ctx.translate(e.x, e.y);
    ctx.scale(S, S);
    const r = (e.w / 2) / S;
    const flash = e.flash > 0;
    if (e.look === 'fighter') {
      ctx.fillStyle = flash ? '#ffffff' : '#6d28d9';
      ctx.beginPath(); ctx.moveTo(0, r * 0.5); ctx.lineTo(r * 1.1, -r * 0.25); ctx.lineTo(r * 0.9, -r * 0.75);
      ctx.lineTo(0, -r * 0.35); ctx.lineTo(-r * 0.9, -r * 0.75); ctx.lineTo(-r * 1.1, -r * 0.25); ctx.closePath(); ctx.fill();
      ctx.fillStyle = flash ? '#ffffff' : '#a78bfa';
      ctx.beginPath(); ctx.moveTo(0, r * 1.15); ctx.quadraticCurveTo(r * 0.5, r * 0.2, r * 0.42, -r * 0.85);
      ctx.lineTo(-r * 0.42, -r * 0.85); ctx.quadraticCurveTo(-r * 0.5, r * 0.2, 0, r * 1.15); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#f472b6';
      ctx.beginPath(); ctx.ellipse(0, r * 0.15, r * 0.2, r * 0.34, 0, 0, Math.PI * 2); ctx.fill();
    } else if (e.look === 'bomber') {
      ctx.fillStyle = flash ? '#ffffff' : '#7f1d1d';
      ctx.beginPath();
      ctx.moveTo(0, r * 0.6); ctx.lineTo(r * 1.25, r * 0.1); ctx.lineTo(r * 1.2, -r * 0.45); ctx.lineTo(r * 0.4, -r * 0.55);
      ctx.lineTo(r * 0.35, -r * 0.95); ctx.lineTo(-r * 0.35, -r * 0.95); ctx.lineTo(-r * 0.4, -r * 0.55);
      ctx.lineTo(-r * 1.2, -r * 0.45); ctx.lineTo(-r * 1.25, r * 0.1); ctx.closePath(); ctx.fill();
      ctx.fillStyle = flash ? '#ffffff' : '#dc2626';
      ctx.beginPath();
      ctx.moveTo(0, r * 1.2); ctx.quadraticCurveTo(r * 0.55, r * 0.3, r * 0.5, -r * 0.7);
      ctx.lineTo(-r * 0.5, -r * 0.7); ctx.quadraticCurveTo(-r * 0.55, r * 0.3, 0, r * 1.2); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#fbbf24';
      ctx.beginPath(); ctx.ellipse(0, r * 0.35, r * 0.26, r * 0.4, 0, 0, Math.PI * 2); ctx.fill();
    } else {
      ctx.fillStyle = flash ? '#ffffff' : '#b91c1c';
      ctx.beginPath(); ctx.moveTo(0, r * 1.05); ctx.lineTo(r, -r * 0.55);
      ctx.lineTo(0, -r * 0.1); ctx.lineTo(-r, -r * 0.55); ctx.closePath(); ctx.fill();
      ctx.fillStyle = flash ? '#ffffff' : '#fb923c';
      ctx.beginPath(); ctx.moveTo(0, r * 1.1); ctx.lineTo(r * 0.42, -r * 0.2);
      ctx.lineTo(0, -r * 0.95); ctx.lineTo(-r * 0.42, -r * 0.2); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#fde68a';
      ctx.beginPath(); ctx.arc(0, r * 0.1, r * 0.24, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }

  function drawEffects() {
    for (const pt of particles) {
      const a = Math.max(0, pt.life / pt.maxLife);
      ctx.globalAlpha = a;
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.size * (0.5 + a * 0.6), 0, Math.PI * 2);
      ctx.fill();
    }
    for (const rg of rings) {
      const ra = Math.max(0, rg.life / rg.maxLife);
      ctx.globalAlpha = ra * 0.8;
      ctx.strokeStyle = rg.color;
      ctx.lineWidth = 2 * S;
      ctx.beginPath();
      ctx.arc(rg.x, rg.y, rg.r, 0, Math.PI * 2);
      ctx.stroke();
    }
    for (const fl of floaters) {
      ctx.globalAlpha = Math.max(0, fl.life / fl.maxLife);
      ctx.fillStyle = fl.color;
      ctx.font = `bold ${Math.round(14 * S)}px "PingFang SC", "Microsoft YaHei", sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText(fl.text, fl.x, fl.y);
    }
    ctx.globalAlpha = 1;
  }

  function draw(now) {
    resizeCanvas();
    drawBackground();
    for (const e of enemies) drawEnemy(e);
    for (const b of enemyBullets) {
      const r = (b.w || 6) * 0.7;
      const eg = ctx.createRadialGradient(b.x, b.y, 0.5, b.x, b.y, r + 2);
      eg.addColorStop(0, '#ffffff');
      eg.addColorStop(0.45, '#fb7185');
      eg.addColorStop(1, 'rgba(244, 63, 94, 0)');
      ctx.fillStyle = eg;
      ctx.beginPath();
      ctx.arc(b.x, b.y, r + 2, 0, Math.PI * 2);
      ctx.fill();
    }
    if (player && !over) {
      const blink = now < invulnUntil && Math.floor(now / 90) % 2 === 0;
      ctx.globalAlpha = blink ? 0.45 : 1;
      drawPlayerPlane(player, now);
      ctx.globalAlpha = 1;
    }
    for (const b of bullets) {
      const pg = ctx.createLinearGradient(b.x - 4, 0, b.x + 4, 0);
      pg.addColorStop(0, 'rgba(56, 189, 248, 0)');
      pg.addColorStop(0.5, '#e0f2fe');
      pg.addColorStop(1, 'rgba(56, 189, 248, 0)');
      ctx.fillStyle = pg;
      ctx.beginPath();
      ctx.ellipse(b.x, b.y, 4 * S, 10 * S, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    drawEffects();
    if (hurtFlash > 0) {
      ctx.fillStyle = `rgba(239, 68, 68, ${hurtFlash * 0.55})`;
      ctx.fillRect(0, 0, W, H);
    }
  }

  function stepEffects(dt) {
    updateStars(dt);
    if (hurtFlash > 0) hurtFlash = Math.max(0, hurtFlash - dt);
    for (let i = particles.length - 1; i >= 0; i -= 1) {
      const pt = particles[i];
      pt.life -= dt;
      if (pt.life <= 0) { particles.splice(i, 1); continue; }
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vx *= (1 - 2.2 * dt);
      pt.vy *= (1 - 2.2 * dt);
    }
    for (let i = rings.length - 1; i >= 0; i -= 1) {
      const rg = rings[i];
      rg.life -= dt;
      if (rg.life <= 0) { rings.splice(i, 1); continue; }
      rg.r = rg.maxR * (1 - rg.life / rg.maxLife);
    }
    for (let i = floaters.length - 1; i >= 0; i -= 1) {
      const fl = floaters[i];
      fl.life -= dt;
      if (fl.life <= 0) { floaters.splice(i, 1); continue; }
      fl.y -= 22 * dt;
    }
  }

  function reset() {
    cancelAnimationFrame(raf);
    player = { x: W / 2, y: H - 46, w: 26, h: 30 };
    bullets = []; enemies = []; enemyBullets = [];
    particles = []; rings = []; floaters = [];
    hurtFlash = 0; invulnUntil = 0; target = null; lastTs = 0;
    gameTime = 0; spawnTimer = 0;
    score = 0; lives = 3; frame = 0; submitted = 0; over = false; running = false;
    msgEl.textContent = '困难模式弹幕：敌机摇摆突进、追踪散射；击落一架仍得 10 分。';
    msgEl.className = 'game-message';
    draw(performance.now());
  }

  /* 玩家自动开火：帧节奏保持不变，计分与碰撞口径不动 */
  function autoFire() {
    if (frame % 12 === 0) bullets.push({ x: player.x, y: player.y - 18, vy: -7, w: 4, h: 12 });
  }

  /* 敌机机型按存活时长分级，随等级提升出现更多大型机（视觉分布，不改变每架 10 分） */
  function pickEnemyLook() {
    const lvl = 1 + Math.floor(gameTime / 25);
    const roll = Math.random();
    if (lvl <= 1) return roll < 0.85 ? 'scout' : 'fighter';
    if (lvl === 2) return roll < 0.62 ? 'scout' : (roll < 0.92 ? 'fighter' : 'bomber');
    if (lvl === 3) return roll < 0.5 ? 'scout' : (roll < 0.82 ? 'fighter' : 'bomber');
    return roll < 0.42 ? 'scout' : (roll < 0.75 ? 'fighter' : 'bomber');
  }

  function spawnEnemy() {
    const look = pickEnemyLook();
    const def = ENEMY_DEFS[look];
    const x = rand(24, W - 24);
    enemies.push({
      x, baseX: x, y: -24, w: 26, h: 26, // 碰撞体积沿用原值，保证击落一架 = 10 分不变
      vy: def.speed * S * HARD.speedMul * (1 + gameTime * 0.006),
      look, flash: 0,
      sway: def.sway * S * 0.55, // 摇摆幅度按 360 宽画布缩放
      swaySpeed: def.swaySpeed,
      phase: Math.random() * Math.PI * 2,
      age: 0,
      fireInterval: def.fire > 0 ? def.fire * HARD.fireMul * rand(0.85, 1.15) : 0,
      fireTimer: def.fire > 0 ? def.fire * HARD.fireMul * rand(0.5, 1.0) : 0,
    });
  }

  /* 追踪弹 + 大型机三连散射，是困难模式最显眼的弹幕动画 */
  function enemyShoot(e) {
    const ang = Math.atan2(player.y - e.y, player.x - e.x);
    const sp = (e.look === 'bomber' ? 168 : 190) * S;
    const angles = e.look === 'bomber' ? [ang - 0.24, ang, ang + 0.24] : [ang];
    for (const a of angles) {
      enemyBullets.push({
        x: e.x + Math.cos(a) * (e.w * 0.2),
        y: e.y + Math.sin(a) * (e.w * 0.2) + 4,
        vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
        w: 6, h: 10,
      });
    }
  }

  /* 困难模式生成节奏：时间驱动，间隔随等级缩短 */
  function stepSpawner(dt) {
    spawnTimer -= dt;
    if (spawnTimer > 0 || enemies.length >= 8) return;
    spawnEnemy();
    const lvl = 1 + Math.floor(gameTime / 25);
    const base = Math.max(HARD.spawnMin, HARD.spawnBase - (lvl - 1) * 0.06);
    spawnTimer = base * rand(0.8, 1.2);
  }

  function stepEnemies(dt) {
    for (const e of enemies) {
      e.age += dt;
      e.y += e.vy * dt;
      if (e.sway) {
        const swayX = Math.sin(e.age * e.swaySpeed + e.phase) * e.sway * Math.min(1, e.age * 1.4);
        e.x = Math.max(e.w / 2, Math.min(W - e.w / 2, e.baseX + swayX));
      }
      if (e.flash > 0) e.flash -= dt;
      if (e.fireInterval > 0) {
        e.fireTimer -= dt;
        if (e.fireTimer <= 0 && e.y > 10 && e.y < H * 0.72) {
          enemyShoot(e);
          e.fireTimer = e.fireInterval * rand(0.85, 1.15);
        }
      }
    }
  }

  function hit(a, b) {
    return Math.abs(a.x - b.x) < (a.w + b.w) / 2 && Math.abs(a.y - b.y) < (a.h + b.h) / 2;
  }

  function endGame(now) {
    over = true; running = false; cancelAnimationFrame(raf);
    explode(player.x, player.y, 24, ['#60a5fa', '#fbbf24', '#f87171', '#ffffff']);
    shakeBoard();
    msgEl.textContent = `被击落了，本局得分 ${score}`;
    msgEl.className = 'game-message lose';
    void sdk.submitResult({ gameKey: 'planes', boardKey: 'planes', metric: 'score', value: score });
    draw(now);
  }

  function loop(now) {
    if (!running) return;
    const dt = lastTs ? Math.min(0.05, (now - lastTs) / 1000) : 0;
    lastTs = now;
    frame += 1;
    gameTime += dt;
    stepEffects(dt);
    const speed = 4.5;
    if (keys.has('ArrowLeft') || keys.has('a')) { player.x -= speed; target = null; }
    if (keys.has('ArrowRight') || keys.has('d')) { player.x += speed; target = null; }
    if (keys.has('ArrowUp') || keys.has('w')) { player.y -= speed; target = null; }
    if (keys.has('ArrowDown') || keys.has('s')) { player.y += speed; target = null; }
    if (target) {
      const k = Math.min(1, dt * 18);
      player.x += (target.x - player.x) * k;
      player.y += (target.y - player.y) * k;
    }
    player.x = Math.max(16, Math.min(W - 16, player.x));
    player.y = Math.max(30, Math.min(H - 20, player.y));
    autoFire();
    stepSpawner(dt);
    stepEnemies(dt);
    bullets.forEach((b) => { b.y += b.vy; });
    enemyBullets.forEach((b) => { b.x += b.vx * dt; b.y += b.vy * dt; });

    bullets = bullets.filter((b) => b.y > -10);
    enemyBullets = enemyBullets.filter((b) =>
      b.y > -14 && b.y < H + 14 && b.x > -14 && b.x < W + 14);
    enemies = enemies.filter((e) => e.y < H + 30);

    bullets.forEach((b) => {
      const idx = enemies.findIndex((e) => hit(e, b));
      if (idx >= 0) {
        const e = enemies[idx];
        enemies.splice(idx, 1);
        b.y = -99;
        score += 10;
        const isBomber = e.look === 'bomber';
        explode(
          e.x, e.y,
          isBomber ? 26 : (e.look === 'fighter' ? 16 : 10),
          isBomber
            ? ['#f87171', '#fbbf24', '#ffffff', '#fb923c']
            : ['#fbbf24', '#fb923c', '#fca5a5', '#ffffff']
        );
        addFloater(e.x, e.y - 6, '+10', isBomber ? '#fca5a5' : '#fde68a');
        if (score > submitted) {
          submitted = score;
          void sdk.submitResult({ gameKey: 'planes', boardKey: 'planes', metric: 'score', value: score });
        }
      }
    });

    if (enemies.some((e) => hit(e, player)) || enemyBullets.some((b) => hit({ ...b, w: 8, h: 12 }, player))) {
      lives -= 1;
      hurtFlash = 0.32;
      invulnUntil = now + 1800;
      explode(player.x, player.y, 18, ['#60a5fa', '#93c5fd', '#fbbf24']);
      shakeBoard();
      enemies = []; enemyBullets = [];
      if (lives <= 0) { endGame(now); return; }
      player.y = H - 46;
    }
    scoreEl.textContent = score;
    livesEl.textContent = lives;
    draw(now);
    raf = requestAnimationFrame(loop);
  }

  function toggle() {
    if (over) reset();
    running = !running;
    if (running) { msgEl.textContent = ''; lastTs = 0; raf = requestAnimationFrame(loop); }
    else { cancelAnimationFrame(raf); msgEl.textContent = '已暂停'; }
  }

  document.addEventListener('keydown', (e) => {
    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'w', 'a', 's', 'd'].includes(e.key)) {
      keys.add(e.key);
      if (!['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName)) e.preventDefault();
    }
    if (e.key === ' ' && !['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName)) {
      e.preventDefault();
      toggle();
    }
  });
  document.addEventListener('keyup', (e) => keys.delete(e.key));
  function movePointer(e) {
    if (!running) return;
    const rect = canvas.getBoundingClientRect();
    target = {
      x: (e.clientX - rect.left) * W / rect.width,
      y: (e.clientY - rect.top) * H / rect.height,
    };
  }
  canvas.addEventListener('pointermove', movePointer);
  canvas.addEventListener('pointerdown', movePointer);
  document.getElementById('g-start').addEventListener('click', toggle);
  document.getElementById('g-restart').addEventListener('click', () => { reset(); toggle(); });
  window.addEventListener('visibilitychange', () => { if (document.hidden && running) toggle(); });
  window.addEventListener('resize', resizeCanvas);
  if ('ResizeObserver' in window) new ResizeObserver(resizeCanvas).observe(canvas);

  initStars();
  reset();
})();
