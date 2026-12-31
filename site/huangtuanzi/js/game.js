/* 奶龙干饭记 · 站点版（简单 / 困难双模式）
 *  - 顶栏 / 我的最佳 / 本项前十榜 由 GameSdk 渲染
 *  - 每档难度各有独立得分榜：huangtuanzi:easy / huangtuanzi:hard（score，越大越好）
 *  - 两档只改变节奏、容错与辣椒密度，美食分值、连击加成等计分口径完全一致
 *  - 游客只写 sessionStorage，不发榜请求
 */
(function () {
  'use strict';

  var GAME_KEY = 'huangtuanzi';
  var METRIC = 'score';
  var MODE_ORDER = ['easy', 'hard'];

  /* 两档难度参数集中在这里：想调松紧只需要改这一处 */
  var MODES = {
    easy: {
      key: 'easy', label: '简单', boardKey: 'huangtuanzi:easy',
      lives: 4, moveSpeed: 355, weightMul: 0.85,
      baseSpeed: 122, speedGrow: 1.15, speedGrowMax: 95,
      spawnStart: 1.02, spawnMin: 0.62, spawnDecay: 0.0032,
      chiliBase: 0.035, chiliGrow: 0.045,
      vegBase: 0.055, vegGrow: 0.02,
      drumBase: 0.05, drumGrow: 0.03,
      desc: '4 颗爱心 · 下落较慢 · 辣椒更少',
    },
    hard: {
      key: 'hard', label: '困难', boardKey: 'huangtuanzi:hard',
      lives: 3, moveSpeed: 335, weightMul: 1.25,
      baseSpeed: 176, speedGrow: 2.45, speedGrowMax: 160,
      spawnStart: 0.70, spawnMin: 0.36, spawnDecay: 0.0052,
      chiliBase: 0.11, chiliGrow: 0.10,
      vegBase: 0.08, vegGrow: 0.04,
      drumBase: 0.06, drumGrow: 0.04,
      desc: '3 颗爱心 · 下落更快 · 辣椒更密 · 吃胖更快',
    },
  };
  var mode = 'easy';

  var sdk = window.GameSdk.setup({
    gameKey: GAME_KEY,
    title: '奶龙干饭记',
    subtitle: 'EAT · GROW · DODGE',
    boards: MODE_ORDER.map(function (key) {
      return { key: MODES[key].boardKey, label: '奶龙干饭记 · ' + MODES[key].label, metric: METRIC };
    }),
    metric: METRIC
  });

  var stage = document.getElementById('game-stage');
  if (stage) {
    stage.innerHTML = `
      <div class="htz-game">
        <div class="htz-console">
          <div class="htz-hud">
            <div class="htz-stat"><span>分数</span><b id="score">0</b></div>
            <div class="htz-stat"><span>连击</span><b id="combo">0</b></div>
            <div class="htz-stat"><span>爱心</span><b id="hearts">❤❤❤❤</b></div>
            <div class="htz-stat"><span>体型</span><b id="shape" class="htz-gold">小胃口</b></div>
          </div>
          <div class="htz-modes">
            <div class="htz-mode-group" id="modeBar" role="radiogroup" aria-label="游戏难度">
              <button class="htz-mode is-active" type="button" data-mode="easy" role="radio" aria-checked="true">简单</button>
              <button class="htz-mode" type="button" data-mode="hard" role="radio" aria-checked="false">困难</button>
            </div>
            <span class="htz-mode-desc" id="modeDesc"></span>
          </div>
          <div class="htz-screen" id="canvasWrap">
            <canvas id="game" aria-label="奶龙干饭记游戏画面"></canvas>
            <div class="htz-overlay" id="overlay">
              <div class="htz-card">
                <div class="htz-avatar"><img class="htz-overlay-icon" id="ovIcon" alt="奶龙" src="./assets/pose2.png"></div>
                <div class="htz-overlay-title" id="ovTitle">奶龙干饭记</div>
                <p class="htz-overlay-sub" id="ovSub"></p>
                <button class="htz-btn htz-primary" id="ovBtn" type="button">开始干饭</button>
              </div>
            </div>
          </div>
          <div class="htz-actions">
            <button class="htz-btn htz-ghost" id="btnPause" type="button">暂停</button>
            <button class="htz-btn htz-ghost htz-icon" id="btnSound" type="button" aria-pressed="true" aria-label="音效开关">🔊</button>
          </div>
        </div>
        <p class="htz-tips">
          <b>电脑</b>：← → / A D 或按住鼠标左右拖动 · <b>手机</b>：按住屏幕左右拖动<br>
          吃美食越吃越胖（好接但躲不动）· 漏掉美食会断连击 · 被辣椒辣到掉一颗心
        </p>
      </div>`;
  }

  var desktopMq = window.matchMedia('(min-width: 900px)');
  // 窄屏保持 480×720 竖屏场地；宽屏把场地横向拉宽成 720×720，横向可玩空间更大
  var WORLD_W_NARROW = 480, WORLD_W_WIDE = 720;
  var W = desktopMq.matches ? WORLD_W_WIDE : WORLD_W_NARROW, H = 720, GROUND = 650;

  var ITEM = {
    bun:       { name: '包子',   points: 1,  weight: 1,  r: 23, sp: 0.92, good: true },
    donut:     { name: '甜甜圈', points: 2,  weight: 2,  r: 24, sp: 1.00, good: true },
    onigiri:   { name: '饭团',   points: 2,  weight: 2,  r: 24, sp: 1.00, good: true },
    burger:    { name: '汉堡',   points: 3,  weight: 3,  r: 26, sp: 1.04, good: true },
    cake:      { name: '蛋糕',   points: 3,  weight: 3,  r: 26, sp: 1.00, good: true },
    drumstick: { name: '鸡腿',   points: 4,  weight: 4,  r: 25, sp: 1.08, good: true },
    veggie:    { name: '西兰花', points: -2, weight: -5, r: 25, sp: 1.00, good: false, hazard: 'shrink' },
    chili:     { name: '辣椒',   points: 0,  weight: 0,  r: 23, sp: 1.16, good: false, hazard: 'hurt' }
  };
  var CRUMB = { bun: '#f6e7c8', donut: '#ff9ec4', onigiri: '#f3ead6', burger: '#e8b25e', cake: '#ffb6cf', drumstick: '#e0923f', veggie: '#5fbf5c', chili: '#ff5a4a' };

  var canvas = document.getElementById('game');
  var ctx = canvas.getContext('2d');
  var wrapEl = document.getElementById('canvasWrap');
  var scoreEl = document.getElementById('score');
  var comboEl = document.getElementById('combo');
  var heartsEl = document.getElementById('hearts');
  var shapeEl = document.getElementById('shape');
  var overlay = document.getElementById('overlay');
  var avatarEl = document.querySelector('.htz-avatar');
  var ovIcon = document.getElementById('ovIcon');
  var ovTitle = document.getElementById('ovTitle');
  var ovSub = document.getElementById('ovSub');
  var ovBtn = document.getElementById('ovBtn');
  var btnPause = document.getElementById('btnPause');
  var btnSound = document.getElementById('btnSound');
  var modeDescEl = document.getElementById('modeDesc');
  var modeButtons = Array.prototype.slice.call(document.querySelectorAll('.htz-mode'));

  /* ===== 原图角色贴图（三张参考图抠图，随页面一起放在 ./assets/） ===== */
  var POSE_URL = {
    eat: './assets/pose1.png',   // 扎马步举手
    stand: './assets/pose2.png', // 侧身捧肚站立
    hurt: './assets/pose3.png',  // 抱臂
    cry: './assets/cry.png'      // 辣哭擦泪（生命归零结算）
  };
  var SPR = {};
  function loadPose(key, url, w, h) {
    var img = new Image();
    var rec = { img: img, w: w, h: h, tint: null };
    SPR[key] = rec;
    img.onload = function () {
      // 被辣到的泛红版本（原图 + 红色叠加，只落在人物不透明区域内）
      try {
        var c = document.createElement('canvas');
        c.width = img.naturalWidth; c.height = img.naturalHeight;
        var x = c.getContext('2d');
        x.drawImage(img, 0, 0);
        x.globalCompositeOperation = 'source-atop';
        x.fillStyle = 'rgba(255, 58, 40, 0.55)';
        x.fillRect(0, 0, c.width, c.height);
        rec.tint = c;
      } catch (e) { rec.tint = null; }
    };
    img.src = url;
  }
  // 逻辑像素显示尺寸（体型 1.0 时）：按头部宽度对齐三张原图的比例
  loadPose('eat', POSE_URL.eat, 173.6, 210);     // 原图 219x265 → 高 210
  loadPose('stand', POSE_URL.stand, 110.7, 204); // 原图 133x245 → 高 204
  loadPose('hurt', POSE_URL.hurt, 126.3, 183);   // 原图 185x268 → 高 183（半身照，头部同比例）
  var OVERLAY_ICON = { stand: POSE_URL.stand, hurt: POSE_URL.hurt, cry: POSE_URL.cry };
  function setOverlayIcon(key) { ovIcon.src = OVERLAY_ICON[key] || POSE_URL.stand; }

  var dpr = Math.min(window.devicePixelRatio || 1, 3);

  /* ===== 状态 ===== */
  var state = 'ready'; // ready | playing | paused | over
  var time = 0;
  var elapsed = 0;
  var score = 0, combo = 0, maxCombo = 0, lives = 3, weight = 0;
  var best = 0;
  var submittedScore = -1;
  var lastSubmitAt = 0;
  var items = [];
  var particles = [];
  var spawnTimer = 0;
  var ambientTimer = 0;
  var shake = 0;
  var redFlash = 0;
  var soundOn = true;
  var audioCtx = null;
  var keys = { left: false, right: false };
  var player = { x: W / 2, vx: 0, targetX: null, dir: 1, scale: 1, chew: 0, hurt: 0, step: 0, dust: 0 };
  var bokeh = [];
  for (var bi = 0; bi < 16; bi++) {
    bokeh.push({ x: Math.random() * W, y: Math.random() * GROUND, r: 8 + Math.random() * 30, sp: 6 + Math.random() * 14, a: 0.03 + Math.random() * 0.05, ph: Math.random() * 6.28 });
  }
  var twinkles = [];
  for (var ti = 0; ti < 9; ti++) {
    twinkles.push({ x: 24 + Math.random() * (W - 48), y: 64 + Math.random() * 360, s: 9 + Math.random() * 11, ph: Math.random() * 6.28, sp: 1.1 + Math.random() * 1.8 });
  }
  var steams = [];
  for (var sti = 0; sti < 5; sti++) {
    steams.push({ x: W * (sti + 0.5) / 5 + (Math.random() * 20 - 10), ph: Math.random() * 6.28, sp: 0.26 + Math.random() * 0.16, size: 26 + Math.random() * 22 });
  }

  /* ===== 上榜提交 ===== */
  function flushScore(isFinal) {
    if (score <= 0) return;
    if (score <= submittedScore) return;
    var now = Date.now();
    if (!isFinal && now - lastSubmitAt < 4000) return;
    submittedScore = score;
    lastSubmitAt = now;
    var submitMode = mode;
    var submitBoard = MODES[submitMode].boardKey;
    void sdk.submitResult({ gameKey: GAME_KEY, boardKey: submitBoard, metric: METRIC, value: score })
      .then(function (res) {
        // 玩法切换难度后忽略旧难度的回调，避免把新难度的最佳成绩写乱
        if (submitMode !== mode) return;
        if (!res || res.guest) return;
        if (res.stat && typeof res.stat.bestValue === 'number' && res.stat.bestValue > best) {
          best = res.stat.bestValue;
          updateHUD();
        }
        if (isFinal && res.improved) {
          ovSub.innerHTML += '<span class="htz-rule htz-rule-record record">本局进入个人最佳 · 鸡米花分 +' + res.jimihuaPoints + '</span>';
        }
      })
      .catch(function () {});
  }

  /* ===== 音效 ===== */
  function initAudio() {
    if (audioCtx) { if (audioCtx.state === 'suspended') audioCtx.resume().catch(function () {}); return; }
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (AC) audioCtx = new AC();
    } catch (e) { audioCtx = null; }
  }
  function beep(freq, dur, type, vol) {
    if (!soundOn || !audioCtx) return;
    try {
      var t0 = audioCtx.currentTime;
      var o = audioCtx.createOscillator();
      var g = audioCtx.createGain();
      o.type = type || 'sine';
      o.frequency.setValueAtTime(freq, t0);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(vol || 0.05, t0 + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      o.connect(g); g.connect(audioCtx.destination);
      o.start(t0); o.stop(t0 + dur + 0.03);
    } catch (e) {}
  }
  function melody(freqs, gap, type, vol) {
    if (!soundOn || !audioCtx) return;
    for (var i = 0; i < freqs.length; i++) {
      (function (f, delay) {
        window.setTimeout(function () { beep(f, 0.12, type || 'triangle', vol || 0.05); }, delay);
      })(freqs[i], i * gap);
    }
  }

  /* ===== 背景美术：静态底图烘焙一次，柔光精灵复用 ===== */
  var backdrop = document.createElement('canvas');
  var bctx = backdrop.getContext('2d');
  var SPRITE = {};

  function makeSprite(size, paint) {
    var c = document.createElement('canvas');
    c.width = c.height = size;
    paint(c.getContext('2d'), size);
    return c;
  }
  function buildSprites() {
    SPRITE.bokehGold = makeSprite(128, function (x, s) {
      var g = x.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
      g.addColorStop(0, 'rgba(255, 226, 164, .95)');
      g.addColorStop(0.5, 'rgba(255, 190, 120, .42)');
      g.addColorStop(1, 'rgba(255, 170, 110, 0)');
      x.fillStyle = g; x.fillRect(0, 0, s, s);
    });
    SPRITE.bokehRose = makeSprite(128, function (x, s) {
      var g = x.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
      g.addColorStop(0, 'rgba(255, 176, 190, .9)');
      g.addColorStop(0.5, 'rgba(240, 120, 150, .38)');
      g.addColorStop(1, 'rgba(230, 110, 150, 0)');
      x.fillStyle = g; x.fillRect(0, 0, s, s);
    });
    SPRITE.star = makeSprite(64, function (x, s) {
      var c = s / 2;
      var g = x.createRadialGradient(c, c, 0, c, c, c);
      g.addColorStop(0, 'rgba(255, 250, 230, .95)');
      g.addColorStop(0.4, 'rgba(255, 225, 160, .45)');
      g.addColorStop(1, 'rgba(255, 210, 140, 0)');
      x.fillStyle = g; x.fillRect(0, 0, s, s);
      x.fillStyle = 'rgba(255, 255, 246, .95)';
      x.beginPath();
      x.moveTo(c, c - 26);
      x.quadraticCurveTo(c + 3.5, c - 3.5, c + 26, c);
      x.quadraticCurveTo(c + 3.5, c + 3.5, c, c + 26);
      x.quadraticCurveTo(c - 3.5, c + 3.5, c - 26, c);
      x.quadraticCurveTo(c - 3.5, c - 3.5, c, c - 26);
      x.fill();
    });
    SPRITE.soft = makeSprite(96, function (x, s) {
      var g = x.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
      g.addColorStop(0, 'rgba(255, 244, 226, .9)');
      g.addColorStop(0.5, 'rgba(255, 244, 226, .35)');
      g.addColorStop(1, 'rgba(255, 244, 226, 0)');
      x.fillStyle = g; x.fillRect(0, 0, s, s);
    });
  }

  // 悬垂的小灯串：中间下垂的悬链线 + 暖色灯泡
  function drawString(x, y0, sag, gap, colors, offset) {
    x.strokeStyle = 'rgba(255, 222, 170, .22)';
    x.lineWidth = 1.2;
    x.beginPath();
    for (var px = -8; px <= W + 8; px += 6) {
      var t = (px - W / 2) / (W / 2);
      var py = y0 + sag * (1 - t * t);
      if (px === -8) x.moveTo(px, py); else x.lineTo(px, py);
    }
    x.stroke();
    var n = Math.floor(W / gap);
    for (var i = 0; i <= n; i++) {
      var bx = (i + 0.5) * (W / (n + 1)) + offset;
      if (bx < 12 || bx > W - 12) continue;
      var tt = (bx - W / 2) / (W / 2);
      var by = y0 + sag * (1 - tt * tt) + 5;
      var col = colors[i % colors.length];
      var halo = x.createRadialGradient(bx, by, 0, bx, by, 16);
      halo.addColorStop(0, 'rgba(' + col[0] + ',' + col[1] + ',' + col[2] + ',.5)');
      halo.addColorStop(0.45, 'rgba(' + col[0] + ',' + col[1] + ',' + col[2] + ',.16)');
      halo.addColorStop(1, 'rgba(' + col[0] + ',' + col[1] + ',' + col[2] + ',0)');
      x.fillStyle = halo;
      x.beginPath(); x.arc(bx, by, 16, 0, Math.PI * 2); x.fill();
      x.fillStyle = 'rgb(' + Math.min(255, col[0] + 30) + ',' + Math.min(255, col[1] + 30) + ',' + Math.min(255, col[2] + 30) + ')';
      x.beginPath(); x.arc(bx, by, 3.6, 0, Math.PI * 2); x.fill();
      x.fillStyle = 'rgba(255, 255, 255, .75)';
      x.beginPath(); x.arc(bx - 1.1, by - 1.3, 1.1, 0, Math.PI * 2); x.fill();
    }
  }

  function buildBackdrop() {
    backdrop.width = Math.round(W * dpr);
    backdrop.height = Math.round(H * dpr);
    var x = bctx;
    x.setTransform(dpr, 0, 0, dpr, 0, 0);
    x.clearRect(0, 0, W, H);

    // 夜色底幕：靛蓝夜空过渡到暖紫，再被台面的暖光托起
    var sky = x.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, '#14173a');
    sky.addColorStop(0.32, '#221a46');
    sky.addColorStop(0.56, '#3a2148');
    sky.addColorStop(0.78, '#5d2c46');
    sky.addColorStop(0.9, '#7e3b40');
    sky.addColorStop(1, '#3a1c2a');
    x.fillStyle = sky;
    x.fillRect(0, 0, W, H);

    // 台后暖光
    var warm = x.createRadialGradient(W / 2, GROUND + 20, 20, W / 2, GROUND + 20, 460);
    warm.addColorStop(0, 'rgba(255, 170, 90, .42)');
    warm.addColorStop(0.45, 'rgba(255, 140, 90, .16)');
    warm.addColorStop(1, 'rgba(255, 130, 90, 0)');
    x.fillStyle = warm;
    x.fillRect(0, 0, W, H);

    // 顶灯柔光
    var topGlow = x.createRadialGradient(W / 2, -30, 10, W / 2, -30, 300);
    topGlow.addColorStop(0, 'rgba(255, 226, 180, .22)');
    topGlow.addColorStop(1, 'rgba(255, 226, 180, 0)');
    x.fillStyle = topGlow;
    x.fillRect(0, 0, W, 340);

    // 层叠光束：用多层低透明度梯形叠出柔边追光
    for (var bi2 = 0; bi2 < 5; bi2++) {
      var spread = 46 + bi2 * 26;
      var foot = 150 + bi2 * 34;
      var beam = x.createLinearGradient(0, 0, 0, GROUND);
      beam.addColorStop(0, 'rgba(255, 220, 160, .035)');
      beam.addColorStop(0.7, 'rgba(255, 200, 140, .022)');
      beam.addColorStop(1, 'rgba(255, 190, 130, 0)');
      x.fillStyle = beam;
      x.beginPath();
      x.moveTo(W / 2 - spread, -10);
      x.lineTo(W / 2 + spread, -10);
      x.lineTo(W / 2 + foot, GROUND);
      x.lineTo(W / 2 - foot, GROUND);
      x.closePath();
      x.fill();
    }

    // 远处星点
    for (var si = 0; si < 34; si++) {
      var sx = Math.random() * W, sy = Math.random() * 430;
      var sa = 0.18 + Math.random() * 0.5;
      x.fillStyle = 'rgba(255, 236, 200, ' + sa.toFixed(2) + ')';
      x.beginPath();
      x.arc(sx, sy, 0.6 + Math.random() * 1.1, 0, Math.PI * 2);
      x.fill();
    }

    // 两串小灯
    drawString(x, 18, 22, 44, [[255, 208, 120], [255, 150, 150], [150, 232, 190], [255, 178, 110]], 0);
    drawString(x, 46, 16, 62, [[255, 178, 110], [255, 150, 170], [255, 214, 130]], 22);

    // 木质台面
    var rim = x.createLinearGradient(0, 0, W, 0);
    rim.addColorStop(0, 'rgba(255, 216, 150, 0)');
    rim.addColorStop(0.16, 'rgba(255, 216, 150, .62)');
    rim.addColorStop(0.84, 'rgba(255, 216, 150, .62)');
    rim.addColorStop(1, 'rgba(255, 216, 150, 0)');
    x.fillStyle = rim;
    x.fillRect(0, GROUND + 6, W, 2);

    var wood = x.createLinearGradient(0, GROUND + 8, 0, H);
    wood.addColorStop(0, '#4c2a3b');
    wood.addColorStop(0.3, '#331c2d');
    wood.addColorStop(1, '#190e1b');
    x.fillStyle = wood;
    x.fillRect(0, GROUND + 8, W, H - GROUND - 8);

    x.strokeStyle = 'rgba(255, 205, 150, .055)';
    x.lineWidth = 1;
    for (var gy = GROUND + 17; gy < H; gy += 9) {
      x.beginPath();
      x.moveTo(0, gy);
      x.lineTo(W, gy + 2);
      x.stroke();
    }

    var sheen = x.createLinearGradient(0, GROUND + 8, 0, GROUND + 30);
    sheen.addColorStop(0, 'rgba(255, 170, 110, .20)');
    sheen.addColorStop(1, 'rgba(255, 170, 110, 0)');
    x.fillStyle = sheen;
    x.fillRect(0, GROUND + 8, W, 22);

    // 暗角
    var vig = x.createRadialGradient(W / 2, H * 0.46, H * 0.26, W / 2, H * 0.5, H * 0.8);
    vig.addColorStop(0, 'rgba(8, 6, 22, 0)');
    vig.addColorStop(1, 'rgba(8, 6, 22, .55)');
    x.fillStyle = vig;
    x.fillRect(0, 0, W, H);
  }

  /* ===== 布局 ===== */
  function resize() {
    var gameEl = document.querySelector('.htz-game');
    var consoleEl = document.querySelector('.htz-console');
    if (!gameEl || !consoleEl) return;
    var desktop = desktopMq.matches;

    // 跨过宽/窄断点时切换场地宽度，把已有物件按比例映射到新场地
    var wantW = desktop ? WORLD_W_WIDE : WORLD_W_NARROW;
    if (wantW !== W) {
      var k = wantW / W;
      W = wantW;
      player.x = Math.max(90, Math.min(W - 90, player.x * k));
      player.targetX = null;
      for (var wi = 0; wi < items.length; wi++) {
        items[wi].x = Math.max(items[wi].r, Math.min(W - items[wi].r, items[wi].x * k));
      }
      for (var wj = 0; wj < particles.length; wj++) particles[wj].x *= k;
      for (var wb = 0; wb < bokeh.length; wb++) bokeh[wb].x = Math.random() * W;
      for (var wt = 0; wt < twinkles.length; wt++) twinkles[wt].x = 24 + Math.random() * (W - 48);
      for (var ws = 0; ws < steams.length; ws++) steams[ws].x = W * (ws + 0.5) / steams.length + (Math.random() * 20 - 10);
    }
    var cs = window.getComputedStyle(consoleEl);
    var padX = (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0);
    var padY = (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0);
    var borderX = (parseFloat(cs.borderLeftWidth) || 0) + (parseFloat(cs.borderRightWidth) || 0);
    var borderY = (parseFloat(cs.borderTopWidth) || 0) + (parseFloat(cs.borderBottomWidth) || 0);
    var colGap = parseFloat(cs.columnGap) || 0;
    var panelW = desktop ? (parseFloat(cs.getPropertyValue('--htz-panel')) || 0) : 0;
    var availW = Math.floor(gameEl.clientWidth - padX - borderX - (desktop ? panelW + colGap : 0));
    var w;
    if (desktop) {
      // 宽屏：画布在左列，整页刚好收进一屏，画布吃满剩余高度
      var docTop = consoleEl.getBoundingClientRect().top + window.pageYOffset;
      var stageEl = document.getElementById('game-stage');
      var pageEl = document.querySelector('.game-page');
      var tipsEl = document.querySelector('.htz-tips');
      var stagePadB = stageEl ? (parseFloat(window.getComputedStyle(stageEl).paddingBottom) || 0) : 0;
      var pagePadB = pageEl ? (parseFloat(window.getComputedStyle(pageEl).paddingBottom) || 0) : 0;
      var tipsH = tipsEl ? tipsEl.offsetHeight + 8 : 0;
      var availH = window.innerHeight - docTop - (padY + borderY) - stagePadB - pagePadB - tipsH - 4;
      w = Math.min(availW, Math.floor(availH * W / H));
    } else {
      // 窄屏：宽度优先，画布贴着屏幕宽度铺满
      w = Math.min(availW, 460);
    }
    w = Math.max(220, Math.floor(w));
    var h = Math.round(w * H / W);
    wrapEl.style.width = w + 'px';
    wrapEl.style.height = h + 'px';
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    buildBackdrop();
  }

  /* ===== HUD ===== */
  var hudPrev = { score: -1, combo: -1, lives: -1 };
  function popEl(el) {
    if (!el || !el.classList) return;
    el.classList.remove('is-pop');
    void el.offsetWidth;
    el.classList.add('is-pop');
  }
  function updateHUD() {
    scoreEl.textContent = String(score);
    comboEl.textContent = String(combo);
    var maxLives = MODES[mode].lives;
    var full = Math.max(0, Math.min(lives, maxLives));
    var empty = Math.max(0, maxLives - full);
    heartsEl.textContent = new Array(full + 1).join('❤') + new Array(empty + 1).join('♡');
    if (shapeEl) shapeEl.textContent = weightTitle(weight);
    if (hudPrev.score >= 0 && hudPrev.score !== score) popEl(scoreEl);
    if (hudPrev.combo >= 0 && combo > hudPrev.combo) popEl(comboEl);
    if (hudPrev.lives >= 0 && hudPrev.lives !== lives) popEl(heartsEl);
    hudPrev.score = score; hudPrev.combo = combo; hudPrev.lives = lives;
  }

  function updateModeUI() {
    modeButtons.forEach(function (btn) {
      var on = btn.dataset.mode === mode;
      btn.classList.toggle('is-active', on);
      btn.setAttribute('aria-checked', String(on));
      btn.disabled = (state === 'playing' || state === 'paused');
    });
    if (modeDescEl) modeDescEl.textContent = MODES[mode].desc;
  }

  function setPauseBtn() {
    btnPause.textContent = state === 'paused' ? '继续' : '暂停';
    btnPause.disabled = (state === 'ready' || state === 'over');
    updateModeUI();
  }

  /* ===== 粒子 ===== */
  function addText(x, y, text, color, size) {
    particles.push({ kind: 'text', x: x, y: y, vx: 0, vy: -62, life: 0.95, max: 0.95, text: text, color: color, size: size || 20 });
  }
  function addCrumbs(x, y, color, n) {
    for (var i = 0; i < (n || 8); i++) {
      var a = Math.random() * Math.PI * 2, sp = 60 + Math.random() * 170;
      particles.push({ kind: 'dot', x: x, y: y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 90, life: 0.55 + Math.random() * 0.3, max: 0.8, color: color, size: 2.5 + Math.random() * 4 });
    }
  }
  function addRing(x, y, r0, r1, color) {
    particles.push({ kind: 'ring', x: x, y: y, vx: 0, vy: 0, life: 0.45, max: 0.45, r0: r0, r1: r1, color: color });
  }
  function addStars(x, y, n) {
    for (var i = 0; i < (n || 6); i++) {
      var a = Math.random() * Math.PI * 2, sp = 50 + Math.random() * 150;
      particles.push({ kind: 'star', x: x, y: y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 50, life: 0.45 + Math.random() * 0.4, max: 0.85, size: 11 + Math.random() * 13 });
    }
  }

  /* ===== 道具 ===== */
  function pickType() {
    var m = MODES[mode];
    var t = Math.min(1, elapsed / 75);
    var r = Math.random();
    var chiliW = m.chiliBase + m.chiliGrow * t;
    var vegW = m.vegBase + m.vegGrow * t;
    var drumW = m.drumBase + m.drumGrow * t;
    if (r < chiliW) return 'chili';
    if (r < chiliW + vegW) return 'veggie';
    if (r < chiliW + vegW + drumW) return 'drumstick';
    var foods = ['bun', 'bun', 'donut', 'onigiri', 'burger', 'cake'];
    return foods[(Math.random() * foods.length) | 0];
  }
  function makeItem(type, x, y, vy, ambient) {
    var d = ITEM[type];
    return {
      type: type, x: x, baseX: x, y: y, vy: vy, r: d.r,
      rot: (Math.random() * 0.5 - 0.25),
      rotV: (Math.random() * 1.2 - 0.6) * (type === 'donut' ? 1.7 : 0.55),
      swayAmp: Math.random() < 0.5 ? 0 : 6 + Math.random() * 10,
      ph: Math.random() * 6.28,
      ambient: !!ambient
    };
  }
  function spawnItem() {
    var type = pickType();
    var r = ITEM[type].r;
    var x = 36 + r + Math.random() * (W - 72 - r * 2);
    var m = MODES[mode];
    var speed = (m.baseSpeed + Math.min(m.speedGrowMax, elapsed * m.speedGrow)) * ITEM[type].sp;
    items.push(makeItem(type, x, -r - 12, speed, false));
  }
  function spawnAmbient() {
    var foods = ['bun', 'donut', 'onigiri', 'burger', 'cake', 'drumstick'];
    var type = foods[(Math.random() * foods.length) | 0];
    var r = ITEM[type].r;
    var x = 40 + r + Math.random() * (W - 80 - r * 2);
    items.push(makeItem(type, x, -r - 10, 62 + Math.random() * 50, true));
  }
  function moveItems(dt) {
    for (var i = items.length - 1; i >= 0; i--) {
      var it = items[i];
      it.y += it.vy * dt;
      it.rot += it.rotV * dt;
      if (it.swayAmp) it.x = it.baseX + Math.sin(time * 1.5 + it.ph) * it.swayAmp;
      if (it.y - it.r > H + 24) {
        if (!it.ambient && state === 'playing' && ITEM[it.type].good && combo > 0) {
          combo = 0;
          updateHUD();
        }
        items.splice(i, 1);
      }
    }
  }

  /* ===== 对局控制 ===== */
  function resetGame() {
    score = 0; combo = 0; maxCombo = 0; lives = MODES[mode].lives; weight = 0;
    elapsed = 0; spawnTimer = 0.55; shake = 0; redFlash = 0;
    submittedScore = -1; lastSubmitAt = 0;
    items = []; particles = [];
    player.x = W / 2; player.vx = 0; player.targetX = null; player.dir = 1;
    player.scale = 1; player.chew = 0; player.hurt = 0; player.step = 0; player.dust = 0;
    keys.left = false; keys.right = false;
    hudPrev.score = -1; hudPrev.combo = -1; hudPrev.lives = -1;
    avatarEl.classList.remove('is-crying');
    updateHUD();
  }

  function startGame() {
    initAudio();
    resetGame();
    state = 'playing';
    overlay.classList.add('is-hidden');
    setPauseBtn();
    updateHUD();
    beep(520, 0.08, 'triangle', 0.05);
    beep(700, 0.1, 'triangle', 0.05);
  }

  function pauseGame() {
    if (state !== 'playing') return;
    state = 'paused';
    keys.left = false; keys.right = false;
    setPauseBtn();
    setOverlayIcon('stand');
    ovTitle.textContent = '暂停中';
    ovSub.innerHTML = '<span class="htz-rule htz-rule-mode">难度：<b>' + MODES[mode].label + '</b> · 喘口气，美食还在天上等着呢</span>'
      + '<span class="htz-rule htz-rule-mode">当前分数 <b>' + score + '</b> · 连击 <b>' + combo + '</b></span>';
    ovBtn.textContent = '继续干饭';
    overlay.classList.remove('is-hidden');
    flushScore(false);
  }
  function resumeGame() {
    if (state !== 'paused') return;
    state = 'playing';
    overlay.classList.add('is-hidden');
    setPauseBtn();
  }
  function togglePause() {
    if (state === 'playing') pauseGame();
    else if (state === 'paused') resumeGame();
  }

  function weightTitle(w) {
    if (w < 6) return '小胃口';
    if (w < 15) return '干饭新星';
    if (w < 26) return '干饭达人';
    return '干饭之神';
  }

  function gameOver() {
    state = 'over';
    keys.left = false; keys.right = false;
    var isNew = score > best;
    if (isNew) best = score;
    updateHUD();
    setPauseBtn();
    setOverlayIcon('cry');
    avatarEl.classList.add('is-crying');
    ovTitle.textContent = '被辣哭啦！';
    ovSub.innerHTML = '<span class="htz-rule htz-rule-mode">难度：<b>' + MODES[mode].label + '</b> · 得分 <b>' + score + '</b> · 最高连击 <b>' + maxCombo + '</b></span>'
      + '<span class="htz-rule htz-rule-mode">体型：<b>' + weightTitle(weight) + '</b> · 本难度最佳 <b>' + best + '</b></span>'
      + (isNew && score > 0 ? '<span class="htz-rule htz-rule-record record">🎉 新纪录！</span>' : '');
    ovBtn.textContent = '再来一局';
    overlay.classList.remove('is-hidden');
    melody([520, 430, 350, 250], 110, 'triangle', 0.055);
    flushScore(true);
  }

  function updatePlayerScale() {
    player.scale = 1 + Math.min(0.55, weight * 0.02);
  }

  function collect(it) {
    var d = ITEM[it.type];
    if (d.hazard === 'shrink') {
      combo = 0;
      score = Math.max(0, score + d.points);
      weight = Math.max(0, weight + d.weight * MODES[mode].weightMul);
      player.chew = 0.35;
      addCrumbs(it.x, it.y, CRUMB[it.type], 8);
      addRing(it.x, it.y, 16, 48, '#8fe08a');
      addText(it.x, it.y - 12, '变瘦了 ' + d.points, '#8fe08a', 19);
      beep(240, 0.16, 'sine', 0.055);
      updatePlayerScale();
      updateHUD();
      return;
    }
    if (d.hazard === 'hurt') {
      combo = 0;
      lives--;
      player.hurt = 0.8;
      shake = 0.55;
      redFlash = 0.4;
      addCrumbs(it.x, it.y, CRUMB[it.type], 12);
      addRing(it.x, it.y, 18, 68, '#ff8a7a');
      addText(it.x, it.y - 12, '好辣！', '#ff8a7a', 22);
      beep(130, 0.22, 'sawtooth', 0.06);
      beep(80, 0.25, 'square', 0.04);
      updateHUD();
      if (lives <= 0) gameOver();
      return;
    }
    // 美食
    combo++;
    if (combo > maxCombo) maxCombo = combo;
    var bonus = Math.min(5, Math.floor(combo / 4));
    var pts = d.points + bonus;
    score += pts;
    weight += d.weight * MODES[mode].weightMul;
    player.chew = 0.55;
    addCrumbs(it.x, it.y, CRUMB[it.type], 7);
    addStars(it.x, it.y, 3);
    addText(it.x, it.y - 12, '+' + pts, '#ffe08a', 22);
    if (combo % 5 === 0) {
      addText(player.x, GROUND - 262 * player.scale, '连击 ×' + combo + '!', '#ffd76a', 25);
      addRing(player.x, GROUND - 120 * player.scale, 34 * player.scale, 104 * player.scale, '#ffd76a');
      addStars(player.x, GROUND - 150 * player.scale, 9);
      melody([660, 880, 1040], 70, 'triangle', 0.055);
    } else {
      beep(420 + Math.min(combo, 12) * 28, 0.07, 'triangle', 0.06);
    }
    updatePlayerScale();
    updateHUD();
    flushScore(false);
  }

  /* ===== 更新 ===== */
  function update(dt) {
    time += dt;
    // 背景光斑
    for (var b = 0; b < bokeh.length; b++) {
      var bo = bokeh[b];
      bo.y -= bo.sp * dt;
      if (bo.y < -bo.r) { bo.y = GROUND + bo.r; bo.x = Math.random() * W; }
    }
    // 粒子
    for (var i = particles.length - 1; i >= 0; i--) {
      var p = particles[i];
      p.life -= dt;
      if (p.life <= 0) { particles.splice(i, 1); continue; }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.kind === 'dot') p.vy += 620 * dt;
      else if (p.kind === 'star') { p.vy += 150 * dt; p.vx *= Math.pow(0.2, dt); }
      else if (p.kind === 'puff') { p.vx *= Math.pow(0.15, dt); p.vy *= Math.pow(0.4, dt); }
    }
    if (shake > 0) shake = Math.max(0, shake - dt * 2.2);
    if (redFlash > 0) redFlash = Math.max(0, redFlash - dt * 1.6);
    if (player.chew > 0) player.chew = Math.max(0, player.chew - dt);
    if (player.hurt > 0) player.hurt = Math.max(0, player.hurt - dt);

    if (state === 'ready' || state === 'over') {
      ambientTimer -= dt;
      if (ambientTimer <= 0) { ambientTimer = 0.8; if (items.length < 7) spawnAmbient(); }
      moveItems(dt);
      return;
    }
    if (state !== 'playing') return;

    elapsed += dt;
    var s = player.scale;
    // 场地变宽后横向移动速度同比例放大，保持横穿全场的手感一致
    var maxSpeed = MODES[mode].moveSpeed * (W / WORLD_W_NARROW) * (1 - 0.24 * Math.min(1, (s - 1) / 0.55));

    // 移动
    if (player.targetX != null) {
      var dx = player.targetX - player.x;
      var step = dx * Math.min(1, dt * 12);
      var maxStep = maxSpeed * 1.7 * dt;
      if (Math.abs(step) > maxStep) step = (dx > 0 ? 1 : -1) * maxStep;
      player.x += step;
      player.vx = step / dt;
    } else {
      var dir = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
      if (dir !== 0) {
        player.vx += (dir * maxSpeed - player.vx) * Math.min(1, dt * 11);
      } else {
        player.vx *= Math.pow(0.0004, dt);
      }
      player.x += player.vx * dt;
    }
    var margin = Math.min(104, 80 * s);
    if (player.x < margin) { player.x = margin; if (player.vx < 0) player.vx = 0; }
    if (player.x > W - margin) { player.x = W - margin; if (player.vx > 0) player.vx = 0; }
    if (Math.abs(player.vx) > 30) {
      player.dir = player.vx > 0 ? 1 : -1;
      player.step += dt * Math.abs(player.vx) * 0.055;
      player.dust -= dt;
      if (player.dust <= 0) {
        player.dust = 0.085;
        particles.push({ kind: 'puff', x: player.x - player.dir * 24 * s, y: GROUND - 2, vx: -player.dir * (20 + Math.random() * 26), vy: -12 - Math.random() * 10, life: 0.42, max: 0.42, size: 7 + Math.random() * 5 });
      }
    }

    // 生成
    spawnTimer -= dt;
    if (spawnTimer <= 0) {
      spawnItem();
      var m = MODES[mode];
      var interval = Math.max(m.spawnMin, m.spawnStart - elapsed * m.spawnDecay);
      spawnTimer = interval * (0.8 + Math.random() * 0.4);
    }
    moveItems(dt);

    // 碰撞
    var cx = player.x, cy = GROUND - 90 * s;
    var rx = 82 * s, ry = 92 * s;
    for (var j = items.length - 1; j >= 0; j--) {
      var it = items[j];
      if (it.ambient) continue;
      if (it.y > GROUND + 10) continue;
      var ndx = (it.x - cx) / (rx + it.r * 0.3);
      var ndy = (it.y - cy) / (ry + it.r * 0.3);
      if (ndx * ndx + ndy * ndy <= 1) {
        items.splice(j, 1);
        collect(it);
        if (state !== 'playing') return;
      }
    }
  }

  /* ===== 玩家绘制 ===== */
  function rr(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function drawShadow(s) {
    ctx.save();
    ctx.scale(1, 0.22);
    var sg = ctx.createRadialGradient(0, 0, 8 * s, 0, 0, 96 * s);
    sg.addColorStop(0, 'rgba(0,0,0,.55)');
    sg.addColorStop(0.65, 'rgba(0,0,0,.26)');
    sg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.beginPath();
    ctx.arc(0, 20, 96 * s, 0, Math.PI * 2);
    ctx.fillStyle = sg;
    ctx.fill();
    ctx.restore();
  }

  // 角色：三张原图贴图
  //  - 站立 / 移动：图2（侧身捧肚，原图面朝左，向右走时水平翻转）
  //  - 吃东西：图1（扎马步举手，蹦跳）
  //  - 被辣到：图3（抱臂，抖动 + 泛红）
  function drawPlayer() {
    var s = player.scale;
    var moving = Math.abs(player.vx) > 30;
    var waddle = moving ? Math.sin(player.step) : 0;
    var chewing = player.chew > 0;
    var hurt = player.hurt > 0;
    var breathe = Math.sin(time * 2.2);

    var sp = hurt ? SPR.hurt : (chewing ? SPR.eat : SPR.stand);
    var flip = 1;
    if (sp === SPR.stand) flip = player.dir >= 0 ? -1 : 1;

    ctx.save();
    ctx.translate(player.x, GROUND);
    // 脚下暖光池
    ctx.save();
    ctx.translate(0, 10);
    ctx.scale(1, 0.3);
    var pool = ctx.createRadialGradient(0, 0, 6, 0, 0, 132 * s);
    pool.addColorStop(0, 'rgba(255, 208, 132, .38)');
    pool.addColorStop(0.55, 'rgba(255, 180, 110, .14)');
    pool.addColorStop(1, 'rgba(255, 170, 100, 0)');
    ctx.fillStyle = pool;
    ctx.beginPath();
    ctx.arc(0, 0, 132 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    drawShadow(s);

    // 挤压 / 拉伸：呼吸、移动起伏、吃东西跳动
    var sy = 1 + breathe * 0.012;
    var bob = 0;
    var rot = 0;
    if (hurt) {
      rot = Math.sin(time * 42) * 0.04;
      bob = -Math.abs(Math.sin(time * 21)) * 4 * s + 2;
      sy += -0.02;
    } else if (chewing) {
      var hop = Math.abs(Math.sin(time * 22));
      bob = -hop * 12 * s;
      sy += -hop * 0.035;
    } else if (moving) {
      bob = -Math.abs(waddle) * 6 * s;
      rot = -waddle * 0.045 * flip;
      sy += -Math.abs(waddle) * 0.025;
    }
    var sx = 1 + (1 - sy) * 0.8;

    if (sp && sp.img.complete && sp.img.naturalWidth) {
      ctx.save();
      ctx.translate(0, bob);
      ctx.rotate(rot);
      ctx.scale(sx * flip * s, sy * s);
      // 半身照（抱臂）底部有渐隐，往下压一点避免切口露出地面线
      var yAdj = (sp === SPR.hurt) ? 14 : 2;
      ctx.drawImage(sp.img, -sp.w / 2, -sp.h + yAdj, sp.w, sp.h);
      if (hurt && sp.tint) {
        var k = 0.35 + 0.3 * Math.sin(time * 24);
        ctx.globalAlpha = Math.max(0, k);
        ctx.drawImage(sp.tint, -sp.w / 2, -sp.h + yAdj, sp.w, sp.h);
        ctx.globalAlpha = 1;
      }
      ctx.restore();
    }
    // 吃东西时头顶冒星星
    if (chewing && SPRITE.star) {
      var twk = 0.35 + 0.65 * Math.abs(Math.sin(time * 14));
      ctx.globalAlpha = twk;
      ctx.drawImage(SPRITE.star, -58 * s, -170 * s, 26, 26);
      ctx.drawImage(SPRITE.star, 36 * s, -188 * s, 20, 20);
      ctx.globalAlpha = 1;
    }
    ctx.restore();
  }

  /* ===== 道具绘制（局部坐标，半径 24 的规格） ===== */
  function drawBun() {
    var g = ctx.createRadialGradient(-7, -10, 2, 0, 0, 26);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.55, '#fdf3e0');
    g.addColorStop(1, '#e2cda6');
    ctx.beginPath(); ctx.arc(0, 1, 22, 0, Math.PI * 2);
    ctx.fillStyle = g; ctx.fill();
    ctx.lineWidth = 1.6; ctx.strokeStyle = 'rgba(150,110,60,.55)'; ctx.stroke();
    ctx.strokeStyle = 'rgba(150,110,60,.62)';
    ctx.lineWidth = 1.5;
    for (var k = -2; k <= 2; k++) {
      if (k === 0) continue;
      ctx.beginPath();
      ctx.moveTo(0, -19);
      ctx.quadraticCurveTo(k * 6, -18, k * 10.5, -11 - Math.abs(k) * 1.2);
      ctx.stroke();
    }
    ctx.beginPath(); ctx.arc(0, -19, 4, 0, Math.PI * 2);
    ctx.fillStyle = '#f8ecd2'; ctx.fill();
    ctx.strokeStyle = 'rgba(150,110,60,.6)'; ctx.lineWidth = 1.4; ctx.stroke();
  }

  function drawDonut() {
    ctx.beginPath();
    ctx.arc(0, 0, 24, 0, Math.PI * 2);
    ctx.moveTo(8.5, 0);
    ctx.arc(0, 0, 8.5, 0, Math.PI * 2, true);
    var g = ctx.createRadialGradient(-8, -9, 4, 0, 0, 26);
    g.addColorStop(0, '#f8d192');
    g.addColorStop(0.7, '#e3a658');
    g.addColorStop(1, '#c98a3f');
    ctx.fillStyle = g;
    ctx.fill('evenodd');

    ctx.beginPath();
    ctx.arc(0, 0, 22.5, 0, Math.PI * 2);
    ctx.moveTo(9.5, 0);
    ctx.arc(0, 0, 9.5, 0, Math.PI * 2, true);
    var gi = ctx.createLinearGradient(0, -23, 0, 22);
    gi.addColorStop(0, '#ffb0d4');
    gi.addColorStop(1, '#f5699f');
    ctx.fillStyle = gi;
    ctx.fill('evenodd');

    var cols = ['#fff2a8', '#8fe6ff', '#b9ffa8', '#ffffff'];
    for (var i = 0; i < 10; i++) {
      var a = i * 0.628 + 0.3;
      ctx.save();
      ctx.translate(Math.cos(a) * 15.6, Math.sin(a) * 15.6);
      ctx.rotate(a + 1.1);
      ctx.fillStyle = cols[i % 4];
      ctx.fillRect(-3.4, -1.1, 6.8, 2.2);
      ctx.restore();
    }
  }

  function drawOnigiri() {
    ctx.beginPath();
    ctx.moveTo(0, -23);
    ctx.quadraticCurveTo(6, -23, 9.5, -16);
    ctx.lineTo(22.5, 8);
    ctx.quadraticCurveTo(25.5, 16, 17, 16.5);
    ctx.lineTo(-17, 16.5);
    ctx.quadraticCurveTo(-25.5, 16, -22.5, 8);
    ctx.lineTo(-9.5, -16);
    ctx.quadraticCurveTo(-6, -23, 0, -23);
    ctx.closePath();
    var g = ctx.createLinearGradient(0, -23, 0, 17);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(1, '#eee3cd');
    ctx.fillStyle = g; ctx.fill();
    ctx.lineWidth = 1.4; ctx.strokeStyle = 'rgba(140,120,90,.5)'; ctx.stroke();

    ctx.fillStyle = '#1e3a2e';
    rr(-11, 4, 22, 13.5, 3); ctx.fill();

    ctx.fillStyle = '#f7e8c8';
    var seeds = [[-8, -9], [5, -7], [9, -13], [-2, -3], [9, 0], [-12, 2]];
    for (var i = 0; i < seeds.length; i++) {
      ctx.beginPath();
      ctx.ellipse(seeds[i][0], seeds[i][1], 1.5, 0.9, 0.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawBurger() {
    ctx.fillStyle = '#eeb668';
    rr(-20, 11, 40, 11, 5); ctx.fill();
    ctx.strokeStyle = 'rgba(130,85,30,.45)'; ctx.lineWidth = 1.2; ctx.stroke();

    ctx.fillStyle = '#8a4d2b';
    rr(-22, 4.5, 44, 8.5, 4); ctx.fill();

    ctx.fillStyle = '#ffcf45';
    ctx.beginPath();
    ctx.moveTo(-22, 1.5); ctx.lineTo(22, 1.5);
    ctx.lineTo(22, 5.5); ctx.lineTo(11, 5.5); ctx.lineTo(6, 10); ctx.lineTo(1, 5.5);
    ctx.lineTo(-22, 5.5);
    ctx.closePath(); ctx.fill();

    ctx.fillStyle = '#6cc24f';
    ctx.beginPath();
    ctx.moveTo(-23, -1);
    ctx.quadraticCurveTo(-19, 3.5, -14, 0.5);
    ctx.quadraticCurveTo(-9, 4.5, -4, 0.5);
    ctx.quadraticCurveTo(1, 4.5, 6, 0.5);
    ctx.quadraticCurveTo(11, 4.5, 16, 0.5);
    ctx.quadraticCurveTo(21, 3.5, 23, -1);
    ctx.closePath(); ctx.fill();

    var g = ctx.createRadialGradient(-8, -16, 2, 0, -8, 28);
    g.addColorStop(0, '#fbd08b');
    g.addColorStop(1, '#d9963c');
    ctx.beginPath();
    ctx.moveTo(-23, -2);
    ctx.quadraticCurveTo(-24, -22, 0, -23);
    ctx.quadraticCurveTo(24, -22, 23, -2);
    ctx.closePath();
    ctx.fillStyle = g; ctx.fill();
    ctx.strokeStyle = 'rgba(120,70,20,.45)'; ctx.lineWidth = 1.2; ctx.stroke();

    ctx.fillStyle = '#fff3d6';
    var ses = [[-9, -14], [-1, -17], [7, -13], [12, -8], [-14, -8], [2, -8]];
    for (var i = 0; i < ses.length; i++) {
      ctx.beginPath();
      ctx.ellipse(ses[i][0], ses[i][1], 2, 1.1, 0.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawCake() {
    ctx.fillStyle = '#ffe6bd';
    rr(-21, -4, 42, 25, 4); ctx.fill();
    ctx.fillStyle = '#ffb1c9';
    ctx.fillRect(-20, 5.5, 40, 4.5);
    ctx.strokeStyle = 'rgba(140,90,40,.4)'; ctx.lineWidth = 1.2;
    rr(-21, -4, 42, 25, 4); ctx.stroke();

    var g = ctx.createLinearGradient(0, -22, 0, -1);
    g.addColorStop(0, '#fff4f8');
    g.addColorStop(1, '#ffb6cf');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(-23, -3);
    ctx.quadraticCurveTo(-24, -21, 0, -22);
    ctx.quadraticCurveTo(24, -21, 23, -3);
    ctx.lineTo(23, -2);
    ctx.quadraticCurveTo(17.25, 4, 11.5, -2);
    ctx.quadraticCurveTo(5.75, 4, 0, -2);
    ctx.quadraticCurveTo(-5.75, 4, -11.5, -2);
    ctx.quadraticCurveTo(-17.25, 4, -23, -2);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(200,90,130,.45)'; ctx.lineWidth = 1.1; ctx.stroke();

    // 草莓
    ctx.beginPath(); ctx.arc(0, -23, 7, 0, Math.PI * 2);
    ctx.fillStyle = '#f24a4a'; ctx.fill();
    ctx.fillStyle = '#ffd9d9';
    ctx.beginPath(); ctx.arc(-2.5, -25, 1.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#49a84c';
    ctx.beginPath(); ctx.ellipse(-4, -30, 4.5, 2.2, -0.5, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(4, -30, 4.5, 2.2, 0.5, 0, Math.PI * 2); ctx.fill();
  }

  function drawDrumstick() {
    ctx.save();
    ctx.rotate(-0.6);
    ctx.fillStyle = '#fff6e2';
    rr(-26, -4.5, 20, 9, 4.5); ctx.fill();
    ctx.beginPath(); ctx.arc(-26, -5.5, 5, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(-26, 5.5, 5, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(150,110,60,.45)'; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.arc(-26, -5.5, 5, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.arc(-26, 5.5, 5, 0, Math.PI * 2); ctx.stroke();

    var g = ctx.createRadialGradient(4, -6, 2, 2, 0, 22);
    g.addColorStop(0, '#f4b05c');
    g.addColorStop(0.6, '#d78432');
    g.addColorStop(1, '#a85a1e');
    ctx.beginPath(); ctx.ellipse(4, 0, 18.5, 15, 0, 0, Math.PI * 2);
    ctx.fillStyle = g; ctx.fill();
    ctx.strokeStyle = 'rgba(110,55,10,.5)'; ctx.lineWidth = 1.3; ctx.stroke();
    ctx.fillStyle = 'rgba(255,235,190,.6)';
    ctx.beginPath(); ctx.ellipse(0, -6.5, 6.5, 3, -0.4, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  function drawVeggie() {
    ctx.fillStyle = '#cfe6a2';
    rr(-7, 0, 14, 22, 5); ctx.fill();
    ctx.strokeStyle = 'rgba(80,120,50,.4)'; ctx.lineWidth = 1.2; ctx.stroke();

    var blobs = [[-13, -6, 11], [0, -12, 13], [13, -6, 11], [-7, 1, 9], [7, 1, 9]];
    ctx.fillStyle = '#3f9e46';
    for (var i = 0; i < blobs.length; i++) {
      ctx.beginPath(); ctx.arc(blobs[i][0], blobs[i][1], blobs[i][2], 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = '#56b95a';
    var hi = [[-14, -9, 6.5], [0, -15, 8], [12, -9, 6.5]];
    for (i = 0; i < hi.length; i++) {
      ctx.beginPath(); ctx.arc(hi[i][0], hi[i][1], hi[i][2], 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = '#7ad67a';
    var dots = [[-16, -11, 2.6], [0, -17, 3], [-2, -13, 2], [12, -11, 2.6]];
    for (i = 0; i < dots.length; i++) {
      ctx.beginPath(); ctx.arc(dots[i][0], dots[i][1], dots[i][2], 0, Math.PI * 2); ctx.fill();
    }
  }

  function drawChili() {
    var g = ctx.createLinearGradient(-10, -14, 10, 20);
    g.addColorStop(0, '#ff7a5c');
    g.addColorStop(0.55, '#ec3a2c');
    g.addColorStop(1, '#a81a14');
    ctx.beginPath();
    ctx.moveTo(2, -14);
    ctx.bezierCurveTo(19, -12, 20, 6, 4, 16);
    ctx.bezierCurveTo(-2, 20, -7, 22, -13, 24);
    ctx.bezierCurveTo(-10, 12, -14, -6, -2, -15);
    ctx.closePath();
    ctx.fillStyle = g; ctx.fill();
    ctx.strokeStyle = 'rgba(110,15,10,.55)'; ctx.lineWidth = 1.3; ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(6, -8);
    ctx.quadraticCurveTo(11, -2, 8, 6);
    ctx.strokeStyle = 'rgba(255,220,200,.75)';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.stroke();

    ctx.fillStyle = '#3f9a45';
    ctx.beginPath();
    ctx.moveTo(-3, -14);
    ctx.quadraticCurveTo(2, -22, 12, -22);
    ctx.quadraticCurveTo(8, -16, 4, -12);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#2f7a36';
    ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.moveTo(4, -20); ctx.quadraticCurveTo(10, -22, 13, -26); ctx.stroke();
  }

  function drawItem(it) {
    var d = ITEM[it.type];
    ctx.save();
    ctx.translate(it.x, it.y);
    ctx.rotate(it.rot);
    // 危险道具：脉动警示圈 + 光晕
    if (d.hazard) {
      var pulse = 0.5 + 0.5 * Math.sin(time * 6.5 + it.ph);
      ctx.beginPath();
      ctx.arc(0, 0, it.r * (1.16 + 0.1 * pulse), 0, Math.PI * 2);
      ctx.strokeStyle = d.hazard === 'hurt'
        ? 'rgba(255, 96, 82, ' + (0.3 + 0.35 * pulse).toFixed(3) + ')'
        : 'rgba(130, 232, 140, ' + (0.26 + 0.3 * pulse).toFixed(3) + ')';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    // 轻投影
    ctx.save();
    ctx.translate(2, 4);
    ctx.scale(1, 0.9);
    ctx.beginPath();
    ctx.arc(0, 0, it.r * 0.92, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(0,0,0,.28)';
    ctx.fill();
    ctx.restore();
    ctx.save();
    ctx.scale(it.r / 24, it.r / 24);
    if (d.hazard) {
      ctx.shadowColor = d.hazard === 'hurt' ? 'rgba(255, 82, 66, .85)' : 'rgba(120, 230, 130, .75)';
      ctx.shadowBlur = 12 + 6 * Math.sin(time * 6.5 + it.ph);
    }
    switch (it.type) {
      case 'bun': drawBun(); break;
      case 'donut': drawDonut(); break;
      case 'onigiri': drawOnigiri(); break;
      case 'burger': drawBurger(); break;
      case 'cake': drawCake(); break;
      case 'drumstick': drawDrumstick(); break;
      case 'veggie': drawVeggie(); break;
      case 'chili': drawChili(); break;
    }
    ctx.restore();
    ctx.restore();
  }

  /* ===== 渲染 ===== */
  function render() {
    ctx.clearRect(0, 0, W, H);

    // 静态底图（夜色、灯串、光束、木台）
    ctx.drawImage(backdrop, 0, 0, W, H);

    // 光斑
    for (var b = 0; b < bokeh.length; b++) {
      var bo = bokeh[b];
      var bs = bo.r * 2.6;
      ctx.globalAlpha = Math.max(0, Math.min(1, bo.a * 2.4 * (0.72 + 0.28 * Math.sin(time * 0.9 + bo.ph))));
      ctx.drawImage(b % 3 === 1 ? SPRITE.bokehRose : SPRITE.bokehGold, bo.x - bs / 2, bo.y - bs / 2, bs, bs);
    }
    // 闪烁星芒
    for (var tw = 0; tw < twinkles.length; tw++) {
      var t2 = twinkles[tw];
      ctx.globalAlpha = (0.18 + 0.82 * Math.abs(Math.sin(time * t2.sp + t2.ph))) * 0.62;
      ctx.drawImage(SPRITE.star, t2.x - t2.s / 2, t2.y - t2.s / 2, t2.s, t2.s);
    }
    // 台面蒸汽
    for (var sm = 0; sm < steams.length; sm++) {
      var sm2 = steams[sm];
      var cyc = ((time * sm2.sp + sm2.ph) % 1 + 1) % 1;
      var sy2 = GROUND - 6 - cyc * 150;
      var ss = sm2.size * (0.7 + cyc * 0.9);
      ctx.globalAlpha = Math.sin(cyc * Math.PI) * 0.11;
      ctx.drawImage(SPRITE.soft, sm2.x - ss / 2 + Math.sin(time * 0.8 + sm2.ph) * 10, sy2 - ss / 2, ss, ss);
    }
    ctx.globalAlpha = 1;

    ctx.save();
    if (shake > 0) {
      ctx.translate((Math.random() - 0.5) * 18 * shake, (Math.random() - 0.5) * 18 * shake);
    }

    // 道具
    for (var i = 0; i < items.length; i++) drawItem(items[i]);

    // 玩家
    drawPlayer();

    // 粒子
    for (var p = 0; p < particles.length; p++) {
      var pt = particles[p];
      var a = Math.max(0, Math.min(1, pt.life / pt.max));
      if (pt.kind === 'dot') {
        ctx.globalAlpha = a;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.size * (0.5 + 0.5 * a), 0, Math.PI * 2);
        ctx.fillStyle = pt.color;
        ctx.fill();
      } else if (pt.kind === 'ring') {
        ctx.globalAlpha = a * 0.85;
        ctx.strokeStyle = pt.color;
        ctx.lineWidth = 3.5 * a + 0.5;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.r0 + (pt.r1 - pt.r0) * (1 - Math.pow(1 - (1 - a), 2)), 0, Math.PI * 2);
        ctx.stroke();
      } else if (pt.kind === 'star') {
        ctx.globalAlpha = a;
        var sz = pt.size * (0.55 + 0.45 * a);
        ctx.drawImage(SPRITE.star, pt.x - sz / 2, pt.y - sz / 2, sz, sz);
      } else if (pt.kind === 'puff') {
        var pz = pt.size * (1.7 - a * 0.7);
        ctx.globalAlpha = a * 0.32;
        ctx.drawImage(SPRITE.soft, pt.x - pz, pt.y - pz, pz * 2, pz * 2);
      } else {
        var age = pt.max - pt.life;
        var pop = age < 0.12 ? 0.55 + (age / 0.12) * 0.62 : 1.17 - Math.min(0.17, (age - 0.12) * 0.9);
        ctx.save();
        ctx.translate(pt.x, pt.y);
        ctx.scale(pop, pop);
        ctx.globalAlpha = pt.life < 0.22 ? pt.life / 0.22 : 1;
        ctx.font = '800 ' + pt.size + 'px "PingFang SC","Microsoft YaHei","Segoe UI",sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineJoin = 'round';
        ctx.lineWidth = Math.max(4, pt.size * 0.24);
        ctx.strokeStyle = 'rgba(16, 10, 30, .9)';
        ctx.strokeText(pt.text, 0, 0);
        var tg = ctx.createLinearGradient(0, -pt.size * 0.62, 0, pt.size * 0.62);
        tg.addColorStop(0, '#ffffff');
        tg.addColorStop(0.5, pt.color);
        tg.addColorStop(1, pt.color);
        ctx.fillStyle = tg;
        ctx.fillText(pt.text, 0, 0);
        ctx.restore();
      }
    }
    ctx.globalAlpha = 1;
    ctx.restore();

    // 辣到闪红
    if (redFlash > 0) {
      ctx.fillStyle = 'rgba(255, 66, 54, ' + (redFlash * 0.5).toFixed(3) + ')';
      ctx.fillRect(0, 0, W, H);
      var rf = ctx.createRadialGradient(W / 2, H / 2, H * 0.2, W / 2, H / 2, H * 0.72);
      rf.addColorStop(0, 'rgba(255, 60, 50, 0)');
      rf.addColorStop(1, 'rgba(255, 60, 50, ' + (redFlash * 0.55).toFixed(3) + ')');
      ctx.fillStyle = rf;
      ctx.fillRect(0, 0, W, H);
    }
  }

  /* ===== 主循环 ===== */
  var lastT = 0;
  function frame(t) {
    if (!lastT) lastT = t;
    var dt = Math.min(0.05, (t - lastT) / 1000);
    lastT = t;
    update(dt);
    render();
    window.requestAnimationFrame(frame);
  }

  /* ===== 输入 ===== */
  function logicalX(clientX) {
    var rect = canvas.getBoundingClientRect();
    if (!rect.width) return W / 2;
    return (clientX - rect.left) * W / rect.width;
  }

  canvas.addEventListener('pointerdown', function (e) {
    if (state !== 'playing') return;
    e.preventDefault();
    try { canvas.setPointerCapture(e.pointerId); } catch (err) {}
    player.targetX = logicalX(e.clientX);
  });
  canvas.addEventListener('pointermove', function (e) {
    if (state !== 'playing' || player.targetX == null) return;
    e.preventDefault();
    player.targetX = logicalX(e.clientX);
  });

  window.addEventListener('keydown', function (e) {
    var k = e.key;
    if (k === 'ArrowLeft' || k === 'ArrowRight' || k === ' ' || k === 'Spacebar') e.preventDefault();
    if (k === 'ArrowLeft' || k === 'a' || k === 'A') { keys.left = true; player.targetX = null; }
    else if (k === 'ArrowRight' || k === 'd' || k === 'D') { keys.right = true; player.targetX = null; }
    else if (k === 'p' || k === 'P' || k === 'Escape') {
      if (!e.repeat) togglePause();
    } else if (k === 'Enter' || k === ' ' || k === 'Spacebar') {
      if (e.repeat) return;
      if (state === 'ready' || state === 'over') startGame();
      else if (state === 'paused') resumeGame();
      else if (state === 'playing' && (k === ' ' || k === 'Spacebar')) pauseGame();
    }
  });
  window.addEventListener('keyup', function (e) {
    var k = e.key;
    if (k === 'ArrowLeft' || k === 'a' || k === 'A') keys.left = false;
    if (k === 'ArrowRight' || k === 'd' || k === 'D') keys.right = false;
  });

  /* ===== 控件 ===== */
  ovBtn.addEventListener('click', function () {
    if (state === 'paused') { resumeGame(); return; }
    startGame();
  });
  btnPause.addEventListener('click', togglePause);
  btnSound.addEventListener('click', function () {
    soundOn = !soundOn;
    btnSound.textContent = soundOn ? '🔊' : '🔇';
    btnSound.setAttribute('aria-pressed', String(soundOn));
    if (soundOn) { initAudio(); beep(620, 0.08, 'triangle', 0.05); }
  });
  document.addEventListener('visibilitychange', function () {
    if (document.hidden && state === 'playing') pauseGame();
  });
  window.addEventListener('resize', resize);

  /* ===== 难度切换 ===== */
  function modeRulesHtml(key) {
    if (key === 'hard') {
      return '<b>困难模式</b>：3 颗爱心 · 下落更快 · 辣椒更密 · 吃胖更快';
    }
    return '<b>简单模式</b>：4 颗爱心 · 下落较慢 · 辣椒更少';
  }

  function refreshModeBest() {
    best = 0;
    void sdk.getBest(MODES[mode].boardKey).then(function (value) {
      if (typeof value === 'number' && value > best) best = value;
    }).catch(function () {});
  }

  function syncBoardTab() {
    var tabs = document.querySelectorAll('.game-board-tab');
    for (var i = 0; i < tabs.length; i++) {
      if (tabs[i].dataset.board === MODES[mode].boardKey) {
        if (!tabs[i].classList.contains('is-active')) tabs[i].click();
        return;
      }
    }
  }

  function showReady() {
    state = 'ready';
    resetGame();
    setOverlayIcon('stand');
    ovTitle.textContent = '奶龙干饭记';
    ovSub.innerHTML =
      '<span class="htz-rule htz-rule-mode">' + modeRulesHtml(mode) + '</span>'
      + '<span class="htz-rule"><i>🍔</i><span><b class="food">美食</b> 加分长胖，好接但跑不快</span></span>'
      + '<span class="htz-rule"><i>🌶️</i><span><b class="chili">辣椒</b> 掉一颗心，掉光就结束</span></span>'
      + '<span class="htz-rule"><i>🥦</i><span><b class="veg">西兰花</b> 变瘦扣分、断连击</span></span>'
      + '<span class="htz-rule htz-rule-note">漏掉美食会断连击 · 连吃有连击加成</span>';
    ovBtn.textContent = '开始干饭 · ' + MODES[mode].label;
    overlay.classList.remove('is-hidden');
    setPauseBtn();
    updateHUD();
  }

  function setMode(next, opts) {
    if (!MODES[next] || next === mode) return;
    if (state === 'playing' || state === 'paused') return;
    mode = next;
    refreshModeBest();
    showReady();
    if (!(opts && opts.fromTab)) syncBoardTab();
    void sdk.refresh();
  }

  modeButtons.forEach(function (btn) {
    btn.addEventListener('click', function () {
      if (state === 'playing' || state === 'paused') return;
      setMode(btn.dataset.mode);
    });
  });

  // 底部的榜单标签与难度按钮联动：点榜单标签也能切换难度与对应榜单
  document.addEventListener('click', function (e) {
    var tab = e.target && e.target.closest ? e.target.closest('.game-board-tab') : null;
    if (!tab) return;
    var key = tab.dataset.board || '';
    if (key.indexOf('huangtuanzi:') !== 0) return;
    if (state === 'playing' || state === 'paused') {
      if (key !== MODES[mode].boardKey) syncBoardTab();
      return;
    }
    var next = key.slice('huangtuanzi:'.length);
    if (next !== mode) setMode(next, { fromTab: true });
  });

  // 只读状态与配置，供调参与回归测试使用，不参与成绩上报
  window.Huangtuanzi = Object.freeze({
    config: MODES,
    modeOrder: MODE_ORDER.slice(),
    snapshot: function () {
      var c = MODES[mode];
      return {
        mode: mode, boardKey: c.boardKey, boardLabel: '奶龙干饭记 · ' + c.label,
        state: state, score: score, combo: combo, lives: lives, maxLives: c.lives,
        weight: weight, best: best, elapsed: elapsed,
      };
    },
  });

  /* ===== 启动 ===== */
  buildSprites();
  resize();
  refreshModeBest();
  showReady();
  window.addEventListener('load', resize);

  window.requestAnimationFrame(frame);
})();
