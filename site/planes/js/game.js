(() => {
  'use strict';
  const {Flight, height:H, models, phases, core, difficulty} = Sortie;
  const {ship, disc, glow, round} = FleetArt;
  window.PlaneDifficulty = difficulty;
  const sdk = window.GameSdk.setup({
    gameKey: 'planes', title: '飞机大战', icon: '✈️',
    subtitle: '方向键 / WASD / 指针控制，自动开火，击落敌机得分',
    boards: [{ key:'planes', label:'飞机大战 · 经典', metric:'score' }],
  });
  const find = id => document.getElementById('g-'+id);
  document.getElementById('game-stage').innerHTML = `
    <div class="planes-game">
      <div class="game-info-row">
        <span>得分 <strong id="g-score">0</strong></span>
        <span>生命 <strong id="g-lives">3</strong></span>
        <span>波次 <strong id="g-wave"></strong></span>
        <div class="flight-tools">
          <button id="g-pulse" disabled>清弹 E</button>
          <button id="g-focus" aria-pressed="false">慢移</button><button id="g-toggle" hidden>暂停</button>
          <button id="g-full">全屏 F</button>
        </div>
      </div>
      <div class="planes-wrap" id="g-wrap">
        <canvas id="g-canvas" class="game-canvas" aria-label="飞机大战，拖动战机躲避红色弹幕"></canvas>
        <div class="flight-banner ready" id="g-banner">
          <small id="g-caption">ORBITAL STRIKE</small>
          <strong id="g-title">星际突围</strong>
          <button id="g-fly">立即出击</button>
        </div>
      </div>
      <div class="game-controls">
        <div class="hangar" role="group" aria-label="选择战机">
          ${Object.entries(models).map(([key,m]) =>
            `<button data-ship="${key}"><canvas width="100" height="100"></canvas>${m.name}<small>${m.weapon}</small></button>`
          ).join('')}
        </div>
        <button id="g-start" class="game-btn primary">开始游戏</button>
        <button id="g-restart" class="game-btn">重新开始</button>
      </div>
      <p id="g-msg" class="game-message"></p>
    </div>`;
  const canvas = find('canvas');
  const ctx = canvas.getContext('2d');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const keys = new Set();
  const hangar = document.querySelectorAll('[data-ship]');
  const intro = '困难模式弹幕随得分加密，2000 分后封顶。每轮最后 5 秒会读秒提示「旗舰来袭」，旗舰越往后、得分越高越抗打。击落一架得 10 分。';
  let W = 480;
  let type = 'pulse';
  let game = new Flight(W,type);
  let state = 'ready';
  let pointer = null;
  let precision = false;
  let last = 0;
  let raf;
  let stars = [];
  let sky;
  const label = (id,text) => {
    if (find(id).textContent !== String(text)) find(id).textContent = text;
  };

  function resize() {
    const box = canvas.getBoundingClientRect();
    if (!box.width || !box.height) return;
    const dpr = Math.min(devicePixelRatio || 1, 2);
    canvas.width = Math.round(box.width*dpr);
    canvas.height = Math.round(box.height*dpr);
    W = H*box.width/box.height;
    game.resize(W);
    pointer = null;
    ctx.setTransform(canvas.width/W,0,0,canvas.height/H,0,0);
    ctx.imageSmoothingQuality = 'high';
    sky = ctx.createLinearGradient(0,0,W*.35,H);
    sky.addColorStop(0,'#09122f');
    sky.addColorStop(.45,'#171747');
    sky.addColorStop(1,'#04162c');
    stars = Array.from({length:Math.floor(W*.3)},() => ({
      x:Math.random()*W, y:Math.random()*H, z:Math.random()*.85+.2,
    }));
    draw();
  }

  function text(str,x,y,color,size=16) {
    ctx.fillStyle = color;
    ctx.textAlign = 'center';
    ctx.font = `700 ${size}px system-ui`;
    ctx.fillText(str,x,y);
  }
  function circle(x,y,r,color,width=2) {
    ctx.beginPath();
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.arc(x,y,r,0,Math.PI*2);
    ctx.stroke();
  }
  /* 小飞机血条：宽度随机体尺寸缩放，绿→黄→红表示剩余耐久。
     旗舰改用画面顶部的大血条，这里不再重复画。 */
  function foeBar(e) {
    const w = Math.min(48,Math.max(20,e.r*1.7));
    const ratio = Math.max(0,e.hp/e.max);
    const x = e.x-w/2;
    const y = e.y-e.r-9;
    ctx.fillStyle = '#080c1ecc';
    ctx.fillRect(x-1,y-1,w+2,4.2);
    ctx.fillStyle = ratio > .66 ? '#79f7ad' : ratio > .33 ? '#ffd15c' : '#ff6b57';
    ctx.fillRect(x,y,w*ratio,2.2);
  }
  function background() {
    ctx.fillStyle = sky;
    ctx.fillRect(0,0,W,H);
    glow(ctx,W*.89,175,300,'#343385');
    glow(ctx,0,H-30,320,'#103869');
    const x = W*.83;
    const y = H*.25;
    const r = Math.min(99,W*.13);
    const surface = ctx.createLinearGradient(x-r,y-r,x+r*.4,y+r*.4);
    surface.addColorStop(0,'#6096dc');
    surface.addColorStop(.25,'#414386');
    surface.addColorStop(.8,'#1a1d52');
    surface.addColorStop(1,'#171e4d');
    disc(ctx,x,y,r,surface);
    ctx.strokeStyle = '#95aaff40';
    for (const ring of [1.48,1.58,1.64]) {
      ctx.lineWidth = ring === 1.58 ? 5 : 1;
      ctx.beginPath();
      ctx.ellipse(x,y,r*ring,r*.21,-.37,-.86,Math.PI+.86);
      ctx.stroke();
    }
    for (const star of stars) {
      const offset = reduce ? 0 : game.time*42*star.z;
      const sy = (star.y+offset)%H;
      ctx.fillStyle = star.z > .88 ? '#c3eaffaa' : '#94afff88';
      ctx.fillRect(star.x,sy,star.z*1.8,star.z*2.7);
    }
    if (state !== 'ready') return;
    const mid = W/2;
    glow(ctx,mid,353,195,'#2e6fbb');
    for (const rad of [95,106,145]) circle(mid,353,rad,'#a2deff36',1);
    for (const side of [1,-1]) {
      for (let i = 0; i < 3; i++) {
        const tx = mid + side*(W*.32-i*28);
        ship(ctx,['fighter','dart','bomber'][i],tx,114-i*40,.9-i*.12,0,true,side*.36);
      }
    }
    ship(ctx,type,mid,353,3.05,0);
  }
  function draw() {
    if (!sky) return;
    background();
    if (state === 'ready') return;
    const p = game.player;
    const t = game.time;
    for (const s of game.shots) {
      const style = type === 'lance' ? '#53ffb6' : type === 'fan' ? '#998dff' : '#40cdff';
      const len = type === 'lance' ? 29 : 15;
      ctx.fillStyle = style;
      ctx.fillRect(s.x-2.5,s.y-5,5,len);
      ctx.fillStyle = '#ebffff';
      ctx.fillRect(s.x-1,s.y-6,2,len-3);
    }
    for (const e of game.enemies) {
      ship(ctx,e.type,e.x,e.y,e.r/19,t,true);
      if (e.type !== 'boss') foeBar(e);
      if (e.pattern) {
        ctx.save();
        ctx.setLineDash([6,6]);
        ctx.strokeStyle = e.pattern.color+'c0';
        ctx.lineWidth = 1.6;
        const origin = e.y+e.r;
        for (const a of e.pattern.angles) {
          ctx.beginPath();
          ctx.moveTo(e.x,origin);
          ctx.lineTo(e.x+Math.cos(a)*108,origin+Math.sin(a)*108);
          ctx.stroke();
        }
        ctx.restore();
        glow(ctx,e.x,origin,16,'#ff7c53');
      }
      if (e.type === 'boss') {
        const w = Math.min(W*.55,345);
        text(e.hp < e.max/2 ? '旗舰 · 狂暴' : '旗舰 · 赤曜',W/2,22,'#ffdcba');
        ctx.fillStyle = '#463051';
        ctx.fillRect((W-w)/2,30,w,5);
        ctx.fillStyle = '#ff6550';
        ctx.fillRect((W-w)/2,30,w*e.hp/e.max,5);
        text('血量 '+Math.max(0,Math.ceil(e.hp))+' / '+e.max,W/2,48,'#ff9f88',13);
      }
    }
    for (const d of game.drops) {
      const power = d.kind === 'power';
      const color = power ? '#8bfff8' : '#8cffba';
      glow(ctx,d.x,d.y,29,color);
      disc(ctx,d.x,d.y,15,'#103056');
      circle(d.x,d.y,15,color);
      text(power ? '火' : '盾',d.x,d.y+5,color);
    }
    for (const f of game.fx) {
      const progress = f.age/.52;
      ctx.globalAlpha = 1-progress;
      if (!reduce) {
        circle(f.x,f.y,f.size*Math.sqrt(progress),f.color,3);
        if (f.size >= 30 && f.size <= 150) {
          for (let i = 0; i < 12; i++) {
            const angle = i*2.4;
            const distance = f.size*(i%3+1)*.7*progress;
            disc(ctx,f.x+Math.sin(angle)*distance,f.y+Math.cos(angle)*distance,2,f.color);
          }
        }
      }
      if (f.label) text(f.label,f.x,f.y-24-progress*34,'#fff');
    }
    ctx.globalAlpha = 1;
    if (game.shield || game.immunity) {
      const color = game.immunity ? '#ffffff' : '#5dffca';
      circle(p.x,p.y,32,color);
      disc(ctx,p.x,p.y,32,color+'30');
    }
    if (precision || keys.has('ShiftLeft') || keys.has('ShiftRight')) circle(p.x,p.y,36,'#aaffff80',1);
    ship(ctx,p.type,p.x,p.y,1.13,t,false,p.bank);
    for (const b of game.rounds) round(ctx,b);
    disc(ctx,p.x,p.y,core+2,'#041532');
    disc(ctx,p.x,p.y,core,'#fff');
    /* 旗舰倒计时：最后 5 秒在战场中部提示，读秒随秒数收缩的圆环一起动。 */
    const eta = game.bossIn();
    if (eta != null && eta <= 5) {
      const n = Math.max(1,Math.ceil(eta));
      const beat = 1-(eta-Math.floor(eta));
      const size = Math.min(26,W/16);
      const cy = H*.3;
      circle(W/2,cy+size,72+34*beat,'#ff8a5c4d',2);
      text('旗 舰 来 袭',W/2,cy,'#ffcf9a',size);
      text(String(n),W/2,cy+size*2,'#ff8a5c',Math.min(44,W/9));
    }
    if (game.power) text('火力强化 · '+Math.ceil(game.power)+'s',W/2,H-10,'#89ffff',14);
  }

  function hud() {
    label('lives',game.lives);
    const eta = game.bossIn();
    label('wave',game.wave+' · '+phases[game.phase]+(eta != null && eta <= 5 ? ' · 旗舰 '+Math.max(1,Math.ceil(eta))+'s' : ''));
    label('score',game.score);
    label('pulse',game.cooldown ? Math.ceil(game.cooldown)+' s' : '清弹 E');
    find('pulse').disabled = state !== 'playing' || !!game.cooldown;
    find('pulse').style.setProperty('--charge',Math.round(100-game.cooldown/12*100)+'%');
  }

  function change(next) {
    state = next;
    cancelAnimationFrame(raf);
    pointer = null;
    keys.clear();
    const active = next === 'playing';
    const paused = next === 'paused';
    const lost = next === 'over';
    const action = active ? '暂停' : paused ? '继续' : lost ? '再战' : '出击';
    find('banner').hidden = active;
    find('banner').classList.toggle('ready',next === 'ready');
    label('title',lost ? '战斗结束' : paused ? '已暂停' : '星际突围');
    label('caption',lost ? '击落 '+game.kills+' 架 · '+game.score+' 分' : paused ? 'STANDBY' : 'ORBITAL STRIKE');
    label('fly',next === 'ready' ? '立即出击' : action);
    find('toggle').hidden = !active && !paused;
    label('toggle',action);
    label('start',next === 'ready' ? '开始游戏' : action+'游戏');
    label('msg',lost ? '本次获得 '+game.score+' 分，可更换战机再次挑战。' :
      paused ? '已暂停，按空格继续。' : active ? '拾取「火」强化 10 秒，「盾」抵挡一次伤害。每轮最后迎战旗舰，轮次与得分越高它越肉。' : intro);
    for (const button of hangar) {
      button.disabled = active || paused;
      button.setAttribute('aria-pressed',button.dataset.ship === type);
    }
    hud();
    draw();
    if (active) {
      const field = canvas.closest('.play-field');
      if (!field.classList.contains('expanded')) field.scrollIntoView({block:'nearest',behavior:'instant'});
      last = performance.now();
      raf = requestAnimationFrame(loop);
    }
  }

  function loop(now) {
    if (state !== 'playing') return;
    let remaining = Math.min(.065,(now-last)/1000);
    last = now;
    const held = (...list) => list.some(code => keys.has(code));
    const focus = precision || held('ShiftLeft','ShiftRight');
    const before = game.score;
    // 小步推进碰撞，避免帧率下降时子弹穿过机芯。
    while (remaining > 0) {
      const dt = Math.min(remaining,1/100);
      let dx = held('ArrowRight','KeyD') - held('ArrowLeft','KeyA');
      let dy = held('ArrowDown','KeyS') - held('ArrowUp','KeyW');
      if (pointer && !dx && !dy) {
        dx = (pointer.x-game.player.x)/12;
        dy = (pointer.y-game.player.y)/12;
      }
      game.step(dt,dx,dy,focus);
      remaining -= dt;
    }
    if (game.score !== before) {
      void sdk.submitResult({gameKey:'planes',boardKey:'planes',metric:'score',value:game.score})
        .catch(() => label('msg','暂时无法同步成绩，可以继续游玩。'));
    }
    if (!game.lives) { change('over'); return; }
    hud();
    draw();
    raf = requestAnimationFrame(loop);
  }

  /* 开局：沿用当前战机直接进入战斗。 */
  function begin() {
    game = new Flight(W,type);
    change('playing');
  }
  /* 重新开始：先回到机库（ready），这样能换战机，再按「立即出击」进入战斗。 */
  function restart() {
    game = new Flight(W,type);
    change('ready');
    label('msg','已返回机库：可换一架战机，再点「立即出击」开始。');
  }
  function toggle() {
    if (state === 'playing') change('paused');
    else if (state === 'paused') change('playing');
    else if (state === 'over') restart();
    else begin();
  }
  function expand(on) {
    canvas.closest('.play-field').classList.toggle('expanded',on);
    label('full',on ? '退出' : '全屏 F');
    find('full').setAttribute('aria-pressed',on);
    resize();
  }
  async function fullscreen() {
    const field = canvas.closest('.play-field');
    if (document.fullscreenElement === field) {
      await document.exitFullscreen();
      return;
    }
    if (field.classList.contains('expanded')) { expand(false); return; }
    expand(true);
    try { await field.requestFullscreen?.(); } catch { /* 浏览器不支持时使用页内全屏 */ }
  }
  document.addEventListener('fullscreenchange',() => expand(!!document.fullscreenElement));
  find('full').onclick = fullscreen;
  find('focus').onclick = () => {
    precision = !precision;
    find('focus').setAttribute('aria-pressed',precision);
  };
  find('pulse').onclick = () => { game.pulse(); hud(); };
  find('restart').onclick = restart;
  for (const key of ['toggle','start','fly']) find(key).onclick = toggle;
  for (const button of hangar) {
    const key = button.dataset.ship;
    const preview = button.querySelector('canvas').getContext('2d');
    preview.imageSmoothingQuality = 'high';
    ship(preview,key,50,49,1.95,0);
    button.onclick = () => {
      type = key;
      game = new Flight(W,type);
      change('ready');
    };
  }

  function track(event) {
    if (state !== 'playing' || !event.isPrimary) return;
    if (event.pointerType !== 'mouse' && !canvas.hasPointerCapture(event.pointerId)) return;
    const rect = canvas.getBoundingClientRect();
    const offset = event.pointerType === 'touch' ? 45 : 0;
    pointer = {x:(event.clientX-rect.left)*W/rect.width, y:(event.clientY-rect.top-offset)*H/rect.height};
  }
  canvas.onpointerdown = event => {
    if (state !== 'playing' || !event.isPrimary) return;
    canvas.setPointerCapture(event.pointerId);
    track(event);
  };
  canvas.onpointermove = track;
  canvas.onlostpointercapture = () => { pointer = null; };
  window.addEventListener('keydown',event => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const key = event.code;
    if (key === 'Escape' && !document.fullscreenElement) { expand(false); return; }
    if (!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','KeyW','KeyA','KeyS','KeyD',
      'ShiftLeft','ShiftRight','KeyE','Space','KeyF'].includes(key)) return;
    event.preventDefault();
    if (event.repeat) return;
    if (key === 'Space') toggle();
    else if (key === 'KeyF') void fullscreen();
    else if (key === 'KeyE' && state === 'playing') find('pulse').click();
    else { keys.add(key); pointer = null; }
  });
  window.addEventListener('keyup',event => keys.delete(event.code));
  window.addEventListener('blur',() => { if (state === 'playing') change('paused'); });
  document.addEventListener('visibilitychange',() => {
    if (document.hidden && state === 'playing') change('paused');
  });
  new ResizeObserver(resize).observe(canvas);
  change('ready');
  resize();
  // 便于自动化测试推进关卡时间，不参与渲染逻辑。
  window.PlaneDebug = { flight: () => game };
  document.addEventListener('DOMContentLoaded',() => {
    document.querySelector('.planes-game .goal').textContent =
      '鼠标、拖动或 WASD / 方向键移动，自动射击。只需让白点躲开红弹。按住 Shift 慢移，E 清弹，空格暂停。每轮最后 5 秒读秒提示旗舰来袭，旗舰一轮比一轮更肉。';
    resize();
  });
})();
