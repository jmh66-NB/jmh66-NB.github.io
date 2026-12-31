const { test, expect } = require('@playwright/test');
const { Flight, difficulty, boss, bossHp } = require('../../site/planes/js/sortie');

test('飞机大战旗舰血量基础值上调，随轮次与得分变厚并封顶', () => {
  const g = new Flight(480,'pulse');
  g.spawn = 99;
  g.phase = 2;
  g.elapsed = 11;
  g.step(.01,0,0,false);
  const first = g.enemies[0];
  expect(first.type).toBe('boss');
  expect(first.max).toBe(bossHp(1,0));
  expect(first.max).toBeGreaterThan(78);
  expect(bossHp(1,450)).toBeGreaterThan(bossHp(1,0));
  expect(bossHp(2,900)).toBeGreaterThan(bossHp(1,900));
  expect(bossHp(3,1600)).toBeGreaterThan(bossHp(2,900));
  expect(bossHp(60,99999)).toBe(boss.hpCap);
  // 同一轮次、同一得分下的血量稳定，不会随机波动
  expect(bossHp(4,1200)).toBe(bossHp(4,1200));
});

test('飞机大战擦过机翼无伤，连续命中有保护，护盾与清弹独立生效', () => {
  const g = new Flight(480,'pulse');
  g.spawn = 99;
  const incoming = offset => ({x:g.player.x+offset,y:g.player.y,r:5,vx:0,vy:0});
  g.rounds = [incoming(13)];
  g.step(.01,0,0,false);
  expect(g.lives).toBe(3);
  g.rounds = [incoming(0),incoming(0)];
  g.step(.01,0,0,false);
  expect(g.lives).toBe(2);
  g.rounds = [incoming(0)];
  g.step(.01,0,0,false);
  expect(g.lives).toBe(2);
  g.immunity = 0;
  g.shield = 1;
  g.step(.01,0,0,false);
  expect([g.shield,g.lives]).toEqual([0,2]);
  g.rounds = [incoming(150)];
  g.pulse();
  expect(g.rounds).toHaveLength(0);
  g.rounds = [incoming(150)];
  g.pulse();
  expect(g.rounds).toHaveLength(1);
});

test('飞机大战三种火力、慢移、近距离停火、旗舰切换弹型和下一轮', () => {
  const guns = ['pulse','fan','lance'].map(type => {
    const g = new Flight(480,type);
    g.fire();
    return g.shots.length;
  });
  expect(guns).toEqual([2,3,1]);
  const g = new Flight(480,'fan');
  g.step(.01,1,0,true);
  expect(g.player.x-240).toBeCloseTo(.01*335*.4);
  const foe = g.enemies[0];
  foe.x = g.player.x;
  foe.y = g.player.y-100;
  foe.pattern = g.aim(foe,difficulty.paramsForScore(0));
  g.attack(foe);
  expect(g.rounds).toHaveLength(0);
  g.phase = 2;
  g.elapsed = 11;
  g.step(.01,0,0,false);
  const boss = g.enemies[0];
  expect(boss.type).toBe('boss');
  boss.y = 111;
  for (const shape of ['ring','needle']) {
    boss.pattern = g.aim(boss,difficulty.paramsForScore(0));
    g.attack(boss);
    expect(g.rounds.at(-1).shape).toBe(shape);
  }
  boss.hp = 1;
  g.shots.push({x:boss.x,y:boss.y+6,vx:0,damage:1,hits:new Set()});
  g.step(.01,0,0,false);
  expect([g.wave,g.phase,g.score,g.rounds.length]).toEqual([2,0,10,0]);
  expect(g.drops[0].kind).toBe('shield');
});

test('飞机大战小飞机头顶画出血条，颜色按剩余耐久分级', async ({page}) => {
  await page.setViewportSize({width:1280,height:760});
  await page.addInitScript(() => {
    const proto = CanvasRenderingContext2D.prototype;
    const rect = proto.fillRect;
    window.__bars = [];
    proto.fillRect = function(x,y,w,h) {
      if (this.canvas.id === 'g-canvas' && h === 2.2) window.__bars.push(String(this.fillStyle).toLowerCase());
      return rect.call(this,x,y,w,h);
    };
  });
  await page.goto('/planes/');
  await page.click('#g-fly');
  await expect.poll(() => page.evaluate(() => window.__bars.length)).toBeGreaterThan(0);
  const colors = await page.evaluate(() => [...new Set(window.__bars)]);
  for (const color of colors) expect(['#79f7ad','#ffd15c','#ff6b57']).toContain(color);
});

test('飞机大战桌面宽战场、全屏、切换机型、暂停冻结冷却与重启', async ({page}) => {
  await page.setViewportSize({width:1280,height:760});
  await page.goto('/planes/');
  const canvas = page.locator('#g-canvas');
  const {width,height} = await canvas.boundingBox();
  expect(width).toBeGreaterThan(800);
  expect(height).toBeGreaterThan(550);
  await page.click('[data-ship="lance"]');
  await expect(page.locator('[data-ship="lance"]')).toHaveAttribute('aria-pressed','true');
  await page.click('#g-fly');
  await page.keyboard.press('f');
  await expect.poll(async () => (await canvas.boundingBox()).width).toBeGreaterThan(1200);
  await page.keyboard.press('e');
  await expect(page.locator('#g-pulse')).toBeDisabled();
  await page.keyboard.press('Space');
  await expect(page.locator('#g-title')).toHaveText('已暂停');
  const cd = await page.locator('#g-pulse').textContent();
  await page.waitForTimeout(1100);
  await expect(page.locator('#g-pulse')).toHaveText(cd);
  await page.click('#g-full');
  await expect.poll(async () => (await canvas.boundingBox()).width).toBeCloseTo(width,0);
  await page.click('#g-restart');
  await expect(page.locator('#g-title')).toHaveText('星际突围');
  await expect(page.locator('[data-ship="lance"]')).toBeEnabled();
  await page.click('#g-fly');
  await expect(page.locator('#g-pulse')).toBeEnabled();
  await expect(page.locator('#g-lives')).toHaveText('3');
});

test('飞机大战：旗舰来袭前 5 秒读秒提示，重开后能先换战机再出击', async ({page}) => {
  await page.setViewportSize({width:1280,height:760});
  await page.addInitScript(() => {
    const proto = CanvasRenderingContext2D.prototype;
    const fill = proto.fillText;
    window.__texts = [];
    proto.fillText = function(str,...args) {
      if (this.canvas.id === 'g-canvas') window.__texts.push(String(str));
      return fill.call(this,str,...args);
    };
  });
  await page.goto('/planes/');
  await page.click('#g-fly');
  // 直接推进到第 3 段尾声，剩约 1.4 秒进入旗舰战
  await page.evaluate(() => {
    const f = window.PlaneDebug.flight();
    f.phase = 2;
    f.elapsed = 9.6;
  });
  await expect.poll(() => page.evaluate(() => window.__texts.includes('旗 舰 来 袭'))).toBe(true);
  const nums = await page.evaluate(() => window.__texts.filter(t => t === '1' || t === '2'));
  expect(nums.length).toBeGreaterThan(0);
  await expect(page.locator('#g-wave')).toContainText('旗舰');
  // 让时间真正走过去，旗舰出现后读秒消失
  await page.evaluate(() => { window.__texts.length = 0; const f = window.PlaneDebug.flight(); f.elapsed = 11; });
  await expect.poll(() => page.evaluate(() => window.PlaneDebug.flight().enemies.some(e => e.type === 'boss'))).toBe(true);
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => window.__texts.includes('旗 舰 来 袭'))).toBe(false);

  // 重新开始 → 回到机库可换机，再出击
  await page.click('#g-restart');
  await expect(page.locator('#g-banner')).toBeVisible();
  await page.click('[data-ship="fan"]');
  await expect(page.locator('[data-ship="fan"]')).toHaveAttribute('aria-pressed','true');
  expect(await page.evaluate(() => window.PlaneDebug.flight().player.type)).toBe('fan');
  await page.click('#g-fly');
  await expect(page.locator('#g-banner')).toBeHidden();
  await expect(page.locator('#g-pulse')).toBeEnabled();
  expect(await page.evaluate(() => window.PlaneDebug.flight().player.type)).toBe('fan');
});

test('飞机大战旗舰倒计时秒数随阶段单调递减，旗舰战期间为 null', () => {
  const g = new Flight(480,'pulse');
  expect(g.bossIn()).toBeCloseTo(33,5);
  g.phase = 1;
  g.elapsed = 0;
  expect(g.bossIn()).toBeCloseTo(22,5);
  g.phase = 2;
  g.elapsed = 11;
  expect(g.bossIn()).toBeCloseTo(0,5);
  g.step(.01,0,0,false);
  expect(g.enemies[0].type).toBe('boss');
  expect(g.bossIn()).toBeNull();
});

test('飞机大战触屏拖动不遮住机芯，慢移和清弹按钮可用', async ({browser}) => {
  const page = await browser.newPage({viewport:{width:375,height:812},hasTouch:true});
  await page.addInitScript(() => {
    const proto = CanvasRenderingContext2D.prototype;
    const arc = proto.arc;
    proto.arc = function(x,y,r,...args) {
      if (this.canvas.id === 'g-canvas' && r === 4) window.corePoint = [x,y];
      return arc.call(this,x,y,r,...args);
    };
  });
  await page.goto('/planes/');
  await page.tap('#g-fly');
  const {x,y} = await page.locator('#g-canvas').boundingBox();
  const cdp = await page.context().newCDPSession(page);
  const drag = (type,points) => cdp.send('Input.dispatchTouchEvent',{type,touchPoints:points});
  await drag('touchStart',[{x:x+170,y:y+400}]);
  await drag('touchMove',[{x:x+242,y:y+355}]);
  await expect.poll(()=>page.evaluate(()=>window.corePoint?.[0])).toBeGreaterThan(310);
  await expect.poll(()=>page.evaluate(()=>window.corePoint?.[1])).toBeLessThan(445);
  await drag('touchEnd',[]);
  await page.tap('#g-focus');
  await expect(page.locator('#g-focus')).toHaveAttribute('aria-pressed','true');
  await page.tap('#g-pulse');
  await expect(page.locator('#g-pulse')).toBeDisabled();
  await page.close();
});
