(() => {
  'use strict';
  const sdk = window.GameSdk.setup({
    gameKey: 'tetris', title: '俄罗斯方块', icon: '🧱',
    boards: [{ key: 'tetris', label: '俄罗斯方块 · 经典', metric: 'score' }],
  });
  const $ = id => document.getElementById(id);
  const game = document.querySelector('.tetris-game');
  document.querySelector('.game-back').textContent = '← 鸡米花游戏网';
  $('best').append(document.querySelector('.game-best-box'));
  $('progress').innerHTML = '<i></i>'.repeat(10);
  const canvas = $('g-canvas'), ctx = canvas.getContext('2d');
  const {Round, cells, COLS, ROWS} = BlockRules;
  const CELL = 30, W = COLS * CELL, H = ROWS * CELL;
  const COLORS = ['#31dafa','#ffd44a','#b377ff','#ff9650','#548aff','#4ce4a3','#ff6285'];
  const names = ['长条','正方形','T 形','J 形','L 形','Z 形','S 形'];
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let round, state, previous, lastDraw, lastSubmitted;
  let elapsed = 0, bestCombo = 0, rotateUntil = 0;
  function duration() {
    return [Math.floor(elapsed/60000),Math.floor(elapsed/1000)%60].map(v=>String(v).padStart(2,'0')).join(':');
  }
  let particles = [], floaters = [], flashRows = [];
  const pressed = new Map();
  const queue = Array.from($('queue').children);

  // 用像素字形显示开局提示，避免依赖外部字体。
  const letters = [
    [30,17,17,30,20,18,17], [31,16,16,30,16,16,31], [14,17,17,31,17,17,17],
    [30,17,17,17,17,17,30], [17,17,10,4,4,4,4],
  ];
  let path = '';
  letters.forEach((glyph,i) => glyph.forEach((bits,y) => {
    for (let x = 0; x < 5; x++) {
      if (bits & (16 >> x)) path += 'M' + (x*6+i*41) + ' ' + y*6 + 'h6v6h-6z';
    }
  }));
  $('ready').innerHTML = '<path d="' + path + '"/>';

  function drawBlock(c, x, y, size, color) {
    const u = size / 16;
    c.save();
    c.translate(x,y);
    c.scale(u,u);
    c.fillStyle = color;
    c.fillRect(.5,.5,15,15);
    c.fillStyle = '#190d5480';
    c.fillRect(.5,13,15,2.5);
    c.fillRect(13,.5,2.5,12.5);
    c.fillStyle = '#ffffff75';
    c.fillRect(.5,.5,15,1.5);
    c.fillRect(.5,2,1.5,11);
    c.fillStyle = '#ffffff42';
    c.fillRect(3,3,9,9);
    c.fillStyle = '#ffffffad';
    c.fillRect(3,3,4,1.5);
    c.fillRect(3,4.5,1.5,1.5);
    c.restore();
  }
  function preview(el, type) {
    const c = el.getContext('2d');
    c.clearRect(0,0,184,96);
    if (type == null) { el.setAttribute('aria-label','空'); return; }
    el.setAttribute('aria-label',names[type]);
    const coords = cells({type, turn:0});
    const w = Math.max(...coords.map(([x]) => x)) + 1;
    for (const [x,y] of coords) {
      drawBlock(c,92+(x-w/2)*42, type === 0 ? 27 : 6+y*42,42,COLORS[type]);
    }
  }
  function resizeCanvas() {
    const width = Math.round(canvas.getBoundingClientRect().width * Math.max(1,window.devicePixelRatio));
    if (!width) return;
    canvas.width = width;
    canvas.height = 2 * width;
    ctx.setTransform(width/W,0,0,width/W,0,0);
    draw(performance.now());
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
  }
  function clearEffect(result) {
    const {cleared, points, landed} = result;
    if (reducedMotion) return;
    for (const [x,y] of cells(landed)) {
      spawnParticles((landed.x+x+.5)*CELL,(landed.y+y+.5)*CELL,3,[COLORS[landed.type],'#fff']);
    }
    if (!cleared.length) return;
    for (const {row,y} of cleared) {
      flashRows.push({row:y,life:.34,maxLife:.34});
      row.forEach((type,x) => spawnParticles((x+.5)*CELL,(y+.5)*CELL,3,[COLORS[type]]));
    }
    const chain = round.combo > 1 ? '  ' + round.combo + ' 连击' : '';
    addFloater(['','单消','双消','三消','四消'][cleared.length] + '  +' + points + chain);
    if (floaters.length > 3) floaters.shift();
  }
  function paintPiece(p, ghost = false) {
    const color = COLORS[p.type];
    for (const [dx,dy] of cells(p)) {
      const x = (p.x+dx)*CELL, y = (p.y+dy)*CELL;
      if (ghost) {
        ctx.fillStyle = color+'26';
        ctx.fillRect(x+2,y+2,26,26);
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.5;
        ctx.setLineDash([4,2]);
        ctx.strokeRect(x+2,y+2,26,26);
        ctx.setLineDash([]);
      } else drawBlock(ctx,x,y,CELL,color);
    }
  }
  function draw(now) {
    const bg = ctx.createLinearGradient(0,0,0,H);
    bg.addColorStop(0,'#101338');
    bg.addColorStop(1,'#090b24');
    ctx.fillStyle = bg;
    ctx.fillRect(0,0,W,H);
    ctx.strokeStyle = '#9aa7fd20';
    ctx.lineWidth = .8;
    ctx.beginPath();
    for (let i=1; i<COLS; i++) { ctx.moveTo(i*CELL,0); ctx.lineTo(i*CELL,H); }
    for (let i=1; i<ROWS; i++) { ctx.moveTo(0,i*CELL); ctx.lineTo(W,i*CELL); }
    ctx.stroke();
    if (state === 'ready') {
      // 封面堆叠只作装饰，开局使用空棋盘。
      ['4........3','44.....633','244.666653','222..45555','114444.222','110000.323'].forEach((row,y) => {
        [...row].forEach((v,x) => {
          if (v !== '.') drawBlock(ctx,x*CELL,(14+y)*CELL,CELL,COLORS[+v]);
        });
      });
      ctx.save();
      const offset = reducedMotion ? 0 : Math.sin(now/550)*5;
      ctx.translate(round.piece.type === 0 || round.piece.type === 1 ? 0 : CELL/2, (round.piece.type === 0 ? 78 : 93)+offset);
      ctx.shadowBlur = 14;
      ctx.shadowColor = COLORS[round.piece.type]+'85';
      paintPiece(round.piece);
      ctx.restore();
      return;
    }
    round.grid.forEach((row,y) => row.forEach((v,x) => {
      if (v >= 0) drawBlock(ctx,x*CELL,y*CELL,CELL,COLORS[v]);
    }));
    if (!round.over) {
      if (!round.grounded) paintPiece(round.landing(),true);
      ctx.save();
      if (now < rotateUntil) { ctx.shadowColor = COLORS[round.piece.type]; ctx.shadowBlur = 12; }
      paintPiece(round.piece);
      ctx.restore();
    }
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
  }
  function stats() {
    $('g-score').textContent = round.score;
    bestCombo = Math.max(bestCombo,round.combo);
    $('chain').textContent = bestCombo;
    $('clock').textContent = duration();
    $('g-lines').textContent = round.lines;
    $('g-level').textContent = round.level;
    $('level-tip').textContent = '再消 ' + (10-round.lines%10) + ' 行升级';
    Array.from($('progress').children).forEach((el,i) => el.classList.toggle('lit',i<round.lines%10));
    queue.forEach((el,i) => preview(el, round.queue[i]));
    preview($('hold'), round.held);
    $('empty').hidden = round.held !== null;
    $('hold-tip').textContent = round.usedHold ? '本块已暂存' : round.held === null ? '按 C 暂存' : '按 C 交换';
    game.querySelector('.reserve').disabled = state !== 'playing' || round.usedHold;
  }
  function change(next) {
    state = game.dataset.state = next;
    pressed.clear();
    const playing = state === 'playing', ready = state === 'ready', confirm = state === 'confirm';
    game.querySelector('.cover').hidden = playing;
    $('pause').disabled = !playing && state !== 'paused';
    $('pause').querySelector('span').textContent = state === 'paused' ? '继续' : '暂停';
    $('pause').querySelector('path').setAttribute('d', state === 'paused' ? 'M5 3l11 7-11 7z' : 'M6 4v12M14 4v12');
    $('cancel').hidden = !confirm;
    $('enter-tip').hidden = confirm;
    $('ready').toggleAttribute('hidden', !ready);
    $('state-title').hidden = ready;
    $('state-title').textContent = {paused:'已暂停',over:'游戏结束',confirm:'重新开始？'}[state] || '';
    $('g-msg').textContent = state === 'over' ? round.score+' 分 · '+round.lines+' 行 · '+duration() :
      confirm ? '将结束当前对局' : '';
    $('g-start').textContent = {ready:'开始游戏',paused:'继续游戏',over:'再来一局',confirm:'确认重开'}[state] || '';
    $('g-restart').disabled = confirm;
    stats();
    draw(performance.now());
  }
  function reset(next = 'ready') {
    round = new Round();
    particles = []; floaters = []; flashRows = [];
    lastSubmitted = 0;
    elapsed = bestCombo = rotateUntil = 0;
    change(next);
  }
  function toggle() {
    if (state === 'over' || state === 'confirm') reset('playing');
    else change(state === 'playing' ? 'paused' : 'playing');
  }
  function finishMove(result) {
    if (result) {
      clearEffect(result);
      stats();
    }
    if (round.score > lastSubmitted) {
      lastSubmitted = round.score;
      const current = round;
      sdk.submitResult({gameKey:'tetris',boardKey:'tetris',metric:'score',value:round.score})
        .catch(() => { if (current === round) lastSubmitted = 0; });
    }
    if (round.over) change('over');
  }
  function act(action) {
    if (state !== 'playing') return;
    switch (action) {
      case 'left': round.move(-1); break;
      case 'right': round.move(1); break;
      case 'down': round.down(); break;
      case 'rotate':
      case 'reverse':
        if ((round.rotate(action === 'rotate' ? 1 : -1) || round.piece.type === 1) && !reducedMotion) {
          rotateUntil = performance.now() + 105;
        }
        break;
      case 'hold':
        if (round.hold()) { stats(); finishMove(); }
        break;
      case 'drop': finishMove(round.drop()); break;
    }
  }
  // 横向移动与软降使用自己的重复间隔，旋转、暂存和落底只在按下时触发。
  const mapping = new Map(Object.entries({
    ArrowLeft:'left', KeyA:'left', ArrowRight:'right', KeyD:'right',
    ArrowUp:'rotate', KeyW:'rotate', ArrowDown:'down', KeyS:'down',
    KeyZ:'reverse', Space:'drop', KeyC:'hold',
  }));
  function press(id, action) {
    if (state !== 'playing') return;
    act(action);
    if (['left','right','down'].includes(action)) {
      pressed.set(id,{action,wait:action === 'down' ? 50 : 155});
    }
  }
  function repeat(ms) {
    const held = Array.from(pressed.values());
    const horizontal = held.filter(k => k.action !== 'down').pop();
    const down = held.find(k => k.action === 'down');
    for (const key of [horizontal,down]) {
      if (!key) continue;
      key.wait -= ms;
      while (key.wait <= 0) {
        act(key.action);
        key.wait += key.action === 'down' ? 38 : 50;
      }
    }
  }
  document.addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing ||
        e.target.closest('input,textarea,select,[contenteditable]')) return;
    const code = e.code || (/^[a-z]$/i.test(e.key) ? 'Key'+e.key.toUpperCase() : e.key);
    if (code === 'Escape' || code === 'KeyP') {
      if (e.repeat) return;
      if (state === 'confirm') change(previous);
      else if (state === 'playing' || state === 'paused') toggle();
      return;
    }
    if (code === 'Enter' && state !== 'playing' && !e.target.closest('button,a,summary')) {
      e.preventDefault();
      if (!e.repeat) toggle();
      return;
    }
    if (state !== 'playing' || !mapping.has(code)) return;
    e.preventDefault();
    if (!e.repeat) press(code, mapping.get(code));
  });
  document.addEventListener('keyup',e => pressed.delete(e.code || e.key));
  $('game-stage').addEventListener('click',e => {
    if (e.button !== 0 || e.target.closest('button,a,.cover')) return;
    if (e.target === canvas || e.pointerType === 'mouse') act('rotate');
  });
  for (const button of game.querySelectorAll('[data-act]')) {
    const action = button.dataset.act;
    if (['left','right','down'].includes(action)) {
      button.addEventListener('pointerdown',e => {
        if (e.button !== 0) return;
        button.setPointerCapture(e.pointerId);
        press(e.pointerId,action);
      });
      for (const type of ['pointerup','pointercancel','lostpointercapture']) {
        button.addEventListener(type,e => pressed.delete(e.pointerId));
      }
      button.addEventListener('click',e => { if (!e.detail) act(action); });
    } else button.addEventListener('click',() => act(action));
  }
  $('g-start').addEventListener('click',toggle);
  $('pause').addEventListener('click',toggle);
  $('g-restart').addEventListener('click',() => {
    if (state === 'ready' || state === 'over') reset();
    else { previous = state; change('confirm'); }
  });
  $('cancel').addEventListener('click',() => change(previous));
  function pauseWhenAway() {
    pressed.clear();
    if (state === 'playing') change('paused');
    if (state === 'confirm') previous = 'paused';
  }
  window.addEventListener('blur',pauseWhenAway);
  document.addEventListener('visibilitychange',() => { if (document.hidden) pauseWhenAway(); });
  function frame(now) {
    const ms = Math.max(0, Math.min(100,now-lastDraw || 0));
    lastDraw = now;
    if (state === 'playing') {
      const seconds = Math.floor(elapsed/1000);
      elapsed += ms;
      if (Math.floor(elapsed/1000) !== seconds) $('clock').textContent = duration();
      repeat(ms);
      const result = round.tick(ms);
      if (result || round.over) finishMove(result);
      stepEffects(ms/1000);
      draw(now);
    } else if (state === 'ready' && !reducedMotion) draw(now);
    requestAnimationFrame(frame);
  }
  reset();
  window.addEventListener('resize',resizeCanvas);
  if ('ResizeObserver' in window) new ResizeObserver(resizeCanvas).observe(canvas);
  resizeCanvas();
  requestAnimationFrame(frame);
})();
