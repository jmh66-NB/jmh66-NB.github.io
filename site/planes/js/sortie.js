const Sortie = (() => {
  'use strict';
  const HARD = { spawnBase: 0.72, spawnMin: 0.26 };

  // 保留原计分难度曲线，发射前另做距离、弹量和弹间距限制。
  const DIFFICULTY = Object.freeze({
    scorePerLevel: 50,        // 每 50 分（5 架敌机）升一级
    maxLevel: 40,             // 40 级封顶 => 阈值 2000 分
    maxEnemiesBase: 8,        // 0 级场上敌机上限
    maxEnemiesCap: 28,        // 封顶时场上敌机上限
    spawnMin: HARD.spawnMin,  // 封顶时生成间隔
    fireMulMin: 0.5,          // 封顶时开火间隔倍率（频率翻倍）
    speedFactorCap: 1.32,     // 封顶时下落速度倍率
    shotPairsPerLevels: 4,    // 每 4 级（200 分）增加一对扇形弹
    shotPairsCap: 3,          // 最多 3 对 => fighter 7 发、bomber 9 发
  });

  function difficultyParams(currentScore) {
    const level = Math.min(DIFFICULTY.maxLevel, Math.floor(Math.max(0, currentScore) / DIFFICULTY.scorePerLevel));
    const t = level / DIFFICULTY.maxLevel; // 0..1 难度进度，1 即阈值
    return {
      level,
      capped: level >= DIFFICULTY.maxLevel,
      threshold: DIFFICULTY.maxLevel * DIFFICULTY.scorePerLevel,
      maxEnemies: Math.round(DIFFICULTY.maxEnemiesBase + t * (DIFFICULTY.maxEnemiesCap - DIFFICULTY.maxEnemiesBase)),
      spawnInterval: Math.max(DIFFICULTY.spawnMin, HARD.spawnBase - t * (HARD.spawnBase - DIFFICULTY.spawnMin)),
      fireMul: Math.max(DIFFICULTY.fireMulMin, 1 - t * (1 - DIFFICULTY.fireMulMin)),
      speedFactor: 1 + t * (DIFFICULTY.speedFactorCap - 1),
      // 攻击数量：每 4 级多一对对称扇形弹，600 分达到 3 对后不再增加
      shotPairs: Math.min(DIFFICULTY.shotPairsCap, Math.floor(level / DIFFICULTY.shotPairsPerLevels)),
    };
  }
  /* 每次开火的角度偏移：bomber 自带三连，其余按 shotPairs 对称追加 */
  function shotOffsets(look, shotPairs) {
    const offsets = look === 'bomber' ? [-0.24, 0, 0.24] : [0];
    for (let i = 1; i <= shotPairs; i += 1) {
      const d = 0.24 + i * 0.14;
      offsets.push(-d, d);
    }
    return offsets;
  }

  const height = 640;
  const models = {
    pulse: { name:'苍隼', weapon:'双枪', interval:.12, speed:360 },
    fan: { name:'绯翼', weapon:'散射', interval:.20, speed:335 },
    lance: { name:'极光', weapon:'贯穿', interval:.155, speed:390 },
  };
  const foes = {
    scout:   {r:15, speed:133, hp:1, delay:0, sway:16},
    fighter: {r:19, speed:83, hp:2, delay:2.7, sway:55},
    dart:    {r:16, speed:101, hp:2, delay:2.5, sway:85},
    bomber:  {r:25, speed:60, hp:5, delay:3.4, sway:25},
    boss:    {r:58, speed:68, hp:78, delay:1.38, sway:0},
  };
  /* 旗舰血量：第一只就比原先更抗打，之后同时受「轮次」和「累计得分」推动变厚。
     轮次加成按 waveStep 线性累加；得分加成按当前总分线性折算（每 scorePerHp 分 +1 点，
     约合一架小队机的血量），并用 hpCap 兜底，避免超长对局里单只旗舰无限膨胀。 */
  const BOSS = Object.freeze({
    baseHp: 150,     // 第 1 只旗舰的裸血量（原 78）
    waveStep: 48,    // 每推进一轮波次追加的血量
    scorePerHp: 20,  // 累计得分每涨 20 分，再追加 1 点血量
    hpCap: 1200,     // 单只旗舰血量上限
  });
  function bossHp(wave, score) {
    const raw = BOSS.baseHp
      + Math.max(0, wave - 1) * BOSS.waveStep
      + Math.floor(Math.max(0, score) / BOSS.scorePerHp);
    return Math.min(BOSS.hpCap, raw);
  }
  const clamp = (x,lo,hi) => Math.max(lo,Math.min(hi,x));
  const near = (a,b,r) => (a.x-b.x)**2 + (a.y-b.y)**2 <= r*r;
  const phases = ['前哨','侧袭','重装','旗舰'];
  const core = 4;
  /* 一轮分三段推进（前哨/侧袭/重装），每段 PHASE_SECONDS 秒，末尾进入旗舰战。 */
  const PHASE_SECONDS = 11;
  const BOSS_PHASE = 3;
  class Flight {
    constructor(width, type) {
      this.width = width;
      this.player = {x:width/2, y:height-75, type, bank:0};
      this.time = this.score = this.kills = this.spawn = this.shot = this.immunity = 0;
      this.wave = 1;
      this.power = this.shield = this.phase = this.elapsed = this.cooldown = 0;
      this.lives = 3;
      this.enemies = [];
      this.rounds = [];
      this.shots = [];
      this.drops = [];
      this.fx = [];
    }
    resize(width) {
      const ratio = width/this.width;
      for (const obj of [this.player,...this.enemies,...this.rounds,...this.shots,...this.drops,...this.fx]) {
        obj.x *= ratio;
        if ('base' in obj) obj.base *= ratio;
      }
      this.width = width;
    }
    burst(x,y,color,size,label = '') {
      this.fx.push({x,y,color,size,label,age:0});
    }
    pulse() {
      if (this.cooldown > 0 || !this.lives) return;
      this.cooldown = 12;
      this.rounds.length = 0;
      this.immunity = Math.max(this.immunity,1);
      this.burst(this.player.x,this.player.y,'#64ffff',Math.max(height,this.width));
    }
    hit() {
      if (this.immunity > 0) return;
      const p = this.player;
      if (this.shield) this.shield = 0;
      else this.lives--;
      this.immunity = 1.85;
      this.rounds = this.rounds.filter(b => !near(p,b,105));
      this.burst(p.x,p.y,'#ff926e',80);
    }
    launch(type) {
      const def = foes[type];
      const boss = type === 'boss';
      const x = boss ? this.width/2 : 42+Math.random()*(this.width-84);
      const hp = boss ? bossHp(this.wave,this.score) : def.hp;
      this.enemies.push({type,x,base:x,y:-def.r,r:def.r,hp,max:hp,age:0,
        timer:boss ? 2.45 : .82 + Math.random()*.32, volley:0, pattern:null});
    }
    /* 距离旗舰出现还有多少秒（用于倒计时提示）；旗舰战期间返回 null。 */
    bossIn() {
      if (this.phase >= BOSS_PHASE || this.lives <= 0) return null;
      return Math.max(0, PHASE_SECONDS * BOSS_PHASE - (this.phase * PHASE_SECONDS + this.elapsed));
    }
    advance(dt,diff) {
      this.elapsed += dt;
      if (this.phase === BOSS_PHASE) return;
      if (this.elapsed >= PHASE_SECONDS) {
        this.phase++;
        this.elapsed = 0;
        if (this.phase === BOSS_PHASE) {
          this.enemies.length = this.rounds.length = 0;
          this.launch('boss');
          return;
        }
      }
      this.spawn -= dt;
      if (this.spawn > 0 || this.enemies.length >= diff.maxEnemies) return;
      const roll = Math.random();
      const type = roll > .72 ? 'fighter' :
        this.phase === 2 && roll < .45 ? 'bomber' :
        this.phase >= 1 && roll < .6 ? 'dart' :
        roll < .2 ? 'bomber' : 'scout';
      this.launch(type);
      this.spawn = diff.spawnInterval * (this.phase === 0 ? 1.18 : 1.05);
    }
    fire() {
      const {x,y,type} = this.player;
      const boosted = this.power > 0;
      this.shot = models[type].interval * (boosted ? .73 : 1);
      const add = (dx, speed, damage = 1) => {
        this.shots.push({x:x+dx,y:y-17,vx:speed,damage,hits:new Set()});
      };
      if (type === 'pulse') { add(-9,0); add(9,0); }
      if (type === 'lance') add(0,0,3);
      if (type === 'fan' || boosted) { add(-10,-128); add(10,128); }
      if (type === 'fan') add(0,0,2);
      if (type === 'fan' && boosted) { add(-14,-242); add(14,242); }
    }
    aim(e,diff) {
      const p = this.player;
      const angle = Math.atan2(p.y-e.y-e.r,p.x-e.x);
      const enraged = e.hp < e.max*.5;
      let shape = 'orb';
      let offsets = shotOffsets(e.type,diff.shotPairs);
      if (e.type === 'dart') {
        shape = 'needle';
        offsets = [-.16,.16];
      }
      if (e.type === 'boss') {
        if (e.volley % 2 === 0) {
          shape = 'ring';
          const count = enraged ? 20 : 14;
          offsets = Array.from({length:count},(_,i) => (i+.23*e.volley)*Math.PI*2/count);
        } else {
          shape = 'needle';
          offsets = [-.72,-.48,-.24,0,.24,.48,.72];
        }
      }
      const speed = (shape === 'ring' ? 112 : shape === 'needle' ? 193 : 148) * diff.speedFactor;
      const color = {orb:'#ff572a',needle:'#ff2256',ring:'#fa36bc'}[shape];
      // 预警后方向锁定。同一轮弹道的最小夹角随敌我距离变化，留下穿行空间。
      const gap = Math.min(.42,32/Math.max(1,Math.hypot(p.y-e.y-e.r,p.x-e.x)));
      const angles = [];
      for (const offset of offsets) {
        if (angles.every(a => Math.abs(a-angle-offset) >= gap)) angles.push(angle+offset);
      }
      return {angles,shape,speed,color};
    }
    attack(e,diff) {
      if (!e.pattern || near(e,this.player,132+e.r)) return;
      if (e.type !== 'boss' && e.y+e.r >= this.player.y-60) return;
      const {angles,shape,speed,color} = e.pattern;
      const cap = clamp(Math.round(this.width/10),34,80);
      if (this.rounds.length + angles.length > cap) return;
      for (const a of angles) {
        this.rounds.push({x:e.x,y:e.y+e.r,vx:Math.cos(a)*speed,vy:Math.sin(a)*speed,
          angle:a-Math.PI/2,shape,color,r:shape === 'ring' ? 6 : 5});
      }
      e.volley++;
    }
    moveEnemy(e,dt,diff) {
      const def = foes[e.type];
      const boss = e.type === 'boss';
      e.age += dt;
      e.y = boss ? Math.min(111,e.y+dt*def.speed) : e.y+dt*def.speed*diff.speedFactor;
      const amplitude = boss ? this.width*.25 : def.sway;
      const drift = Math.sin(e.age*(e.type === 'dart' ? 2.7 : boss ? Math.min(.72,970/this.width) : 1.45));
      e.x = clamp(e.base+drift*amplitude,e.r,this.width-e.r);
      if (!def.delay) return;
      e.timer -= dt;
      if (e.timer < .45 && !e.pattern) e.pattern = this.aim(e,diff);
      if (e.timer > 0) return;
      this.attack(e,diff);
      e.timer = boss ? (e.hp < e.max*.5 ? 1.05 : def.delay) : def.delay*diff.fireMul;
      e.pattern = null;
    }
    destroy(e) {
      this.kills++;
      this.score += 10;
      this.burst(e.x,e.y,'#ffbe65',e.r*2.1,'+10');
      const boss = e.type === 'boss';
      if (boss || this.kills%5 === 0) {
        const kind = boss || this.kills%10 === 0 ? 'shield' : 'power';
        this.drops.push({x:e.x,y:e.y,kind});
      }
      if (boss) {
        this.rounds.length = 0;
        this.wave++;
        this.phase = this.elapsed = 0;
        this.spawn = 1.8;
      }
    }
    step(dt,dx,dy,focus) {
      if (this.lives <= 0) return;
      const p = this.player;
      this.time += dt;
      for (const key of ['immunity','cooldown','power','shot']) this[key] = Math.max(0,this[key]-dt);
      const speed = models[p.type].speed * (focus ? .4 : 1) * dt;
      const factor = speed / Math.max(1,Math.hypot(dx,dy));
      p.x = clamp(p.x+dx*factor,15,this.width-15);
      p.y = clamp(p.y+dy*factor,32,height-19);
      p.bank += (dx*factor/speed*.18-p.bank)*Math.min(1,dt*14);
      const diff = difficultyParams(this.score);
      this.advance(dt,diff);
      if (!this.shot) this.fire();
      for (const s of this.shots) { s.y -= dt*625; s.x += s.vx*dt; }
      for (const e of this.enemies) {
        this.moveEnemy(e,dt,diff);
        for (const s of this.shots) {
          if (s.done || s.hits.has(e) || !near(s,e,e.r+4)) continue;
          s.hits.add(e);
          s.done = p.type !== 'lance' || s.vx !== 0;
          e.hp -= s.damage;
          this.burst(s.x,s.y,'#9bffff',10);
          if (e.hp <= 0) { this.destroy(e); break; }
        }
        if (e.hp > 0 && near(p,e,e.r*.8+core)) this.hit();
      }
      this.enemies = this.enemies.filter(e => e.hp > 0 && e.y < height+e.r);
      this.shots = this.shots.filter(s => !s.done && s.y > -25 && s.x > 0 && s.x < this.width);
      for (const b of this.rounds) {
        b.x += b.vx*dt;
        b.y += b.vy*dt;
        if (near(p,b,b.r+core)) this.hit();
      }
      this.rounds = this.rounds.filter(b => b.y > -10 && b.y < height+10 && b.x > -10 && b.x < this.width+10);
      for (const d of this.drops) {
        d.y += dt*92;
        if (!near(p,d,36)) continue;
        this[d.kind] = d.kind === 'power' ? 10 : 1;
        d.taken = true;
        this.burst(p.x,p.y,'#8dffbf',42,d.kind === 'power' ? '火力强化' : '护盾开启');
      }
      this.drops = this.drops.filter(d => !d.taken && d.y < height+20);
      this.fx = this.fx.filter(f => (f.age += dt) < .52);
    }
  }
  const difficulty = Object.freeze({config:DIFFICULTY,paramsForScore:difficultyParams,shotOffsets});
  return { Flight, height, models, phases, core, difficulty, boss:BOSS, bossHp };
})();
if (typeof module !== 'undefined') module.exports = Sortie;
