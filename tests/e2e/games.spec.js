const { test, expect } = require('@playwright/test');

const GAMES = [
  ['snake', '贪吃蛇'], ['tetris', '俄罗斯方块'], ['2048', '2048'],
  ['memory', '数字记忆'], ['minesweeper', '扫雷'], ['tictactoe', '井字棋'],
  ['planes', '飞机大战'], ['sokoban', '推箱子'], ['chess', '中国象棋'],
  ['huangtuanzi', '奶龙干饭记'], ['naiwa', '奶娃记牌'],
];

test('首页展示全部游戏、一个开发中占位与鸡米花总榜入口', async ({ page }) => {
  await page.goto('/');
  const realCount = await page.locator('#game-grid .game-slot:not(.game-placeholder)').count();
  expect(realCount).toBeGreaterThanOrEqual(12);
  await expect(page.locator('#game-grid .game-slot')).toHaveCount(realCount + 1);
  await expect(page.locator('#game-grid .game-placeholder')).toHaveCount(1);
  await expect(page.locator('#game-grid a[href="./starfall/"]')).toBeVisible();
  await expect(page.locator('#hero-stats')).toContainText(`${realCount} 款小游戏`);
  await expect(page.getByRole('link', { name: /鸡米花总榜/ })).toBeVisible();
  for (const [key] of GAMES) {
    await expect(page.locator(`#game-grid a[href="./${key}/"]`)).toBeVisible();
  }
});

for (const [key, title] of GAMES) {
  test(`${title}：页面可打开、共享栏正常、游客显示登录上榜标签`, async ({ page }) => {
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(`/${key}/`);
    await expect(page.locator('#game-topbar h1')).toHaveText(title);
    const logo = page.locator('img.game-title-icon');
    await expect(logo).toHaveAttribute('src', `../assets/arcade/icons/${key}.png`);
    await logo.evaluate(image => image.decode());
    await expect(page.locator('#game-hud')).toContainText('鸡米花分');
    await expect(page.locator('#game-guest-tip')).toBeVisible();
    await expect(page.locator('#game-login-tag')).toBeVisible();
    await expect(page.locator('#game-stage')).not.toBeEmpty();
    await page.waitForTimeout(300);
    expect(errors, `页面错误：${errors.join('; ')}`).toEqual([]);
  });
}

test('贪吃蛇：响应式高清棋盘、平滑动画与游客仅 sessionStorage 存档', async ({ page }) => {
  const writes = [];
  await page.route('**/api/games/result', (route) => { writes.push(route.request().postData()); route.abort(); });
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/snake/');
  const canvas = page.locator('#g-canvas');
  await expect(page.locator('.snake-game .snake-wrap')).toBeVisible();
  const box = await canvas.boundingBox();
  expect(box.width).toBeGreaterThan(200);
  expect(box.width).toBeLessThanOrEqual(375);
  expect(Math.abs(box.width - box.height)).toBeLessThanOrEqual(1);
  const attrs = await canvas.evaluate((el) => ({ w: el.width, h: el.height }));
  expect(attrs.w).toBeGreaterThanOrEqual(Math.round(box.width));
  expect(attrs.w).toBe(attrs.h);

  const frameA = await canvas.evaluate((el) => el.toDataURL());
  await page.click('#g-start');
  await page.keyboard.press('ArrowUp');
  await page.waitForTimeout(80);
  const frameB = await canvas.evaluate((el) => el.toDataURL());
  expect(frameB).not.toBe(frameA);
  await page.keyboard.press(' ');
  await expect(page.locator('#g-msg')).toContainText('已暂停');
  expect(writes).toEqual([]);
  expect(await page.evaluate(() => Object.keys(sessionStorage).some((k) => k.startsWith('game-guest:progress:snake')))).toBe(true);
});

test('俄罗斯方块：响应式高清棋盘、动态画面与初始计分口径', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/tetris/');
  const canvas = page.locator('#g-canvas');
  await expect(page.locator('.tetris-game')).toBeVisible();
  const box = await canvas.boundingBox();
  expect(box.width).toBeGreaterThan(180);
  expect(box.width).toBeLessThanOrEqual(375);
  expect(Math.abs(box.width / box.height - 1 / 2)).toBeLessThan(0.02);
  const attrs = await canvas.evaluate((el) => ({ w: el.width, h: el.height }));
  expect(attrs.w).toBeGreaterThanOrEqual(Math.round(box.width));
  expect(Math.abs(attrs.w / attrs.h - 1 / 2)).toBeLessThan(0.02);
  await expect(page.locator('#g-score')).toHaveText('0');
  await expect(page.locator('#g-lines')).toHaveText('0');
  await expect(page.locator('#g-level')).toHaveText('1');
  const frameA = await canvas.evaluate((el) => el.toDataURL());
  await page.click('#g-start');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowUp');
  await page.waitForTimeout(160);
  const frameB = await canvas.evaluate((el) => el.toDataURL());
  expect(frameB).not.toBe(frameA);
});

test('飞机大战：响应式高清战场、动态画面与空格暂停', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/planes/');
  const canvas = page.locator('#g-canvas');
  await expect(page.locator('.planes-game .planes-wrap')).toBeVisible();
  const box = await canvas.boundingBox();
  expect(box.width).toBeGreaterThan(200);
  expect(box.width).toBeLessThanOrEqual(375);
  expect(Math.abs(box.width / box.height - 3 / 4)).toBeLessThan(0.02);
  const attrs = await canvas.evaluate((el) => ({ w: el.width, h: el.height }));
  expect(attrs.w).toBeGreaterThanOrEqual(Math.round(box.width));
  expect(Math.abs(attrs.w / attrs.h - 3 / 4)).toBeLessThan(0.02);
  const frameA = await canvas.evaluate((el) => el.toDataURL());
  await page.click('#g-start');
  await page.waitForTimeout(160);
  const frameB = await canvas.evaluate((el) => el.toDataURL());
  expect(frameB).not.toBe(frameA);
  await expect(page.locator('#g-lives')).toHaveText('3');
  await page.keyboard.press(' ');
  await expect(page.locator('#g-msg')).toContainText('已暂停');
});

test('飞机大战：子弹可击落敌机并计 10 分', async ({ page }) => {
  // 固定随机数让敌机稳定生成在玩家正上方，验证子弹碰撞判定生效
  const submits = [];
  await page.addInitScript(() => { Math.random = () => 0.5; });
  await page.route('**/api/games/result', (route) => {
    submits.push(route.request().postData());
    route.abort();
  });
  await page.goto('/planes/');
  await page.click('#g-start');
  await expect(page.locator('#g-score')).not.toHaveText('0', { timeout: 8000 });
  const score = Number(await page.locator('#g-score').textContent());
  expect(score).toBeGreaterThan(0);
  expect(score % 10).toBe(0);
  // 端口契约不变：游客态不向后端发榜单请求，仍只写 game-guest:best:planes
  expect(submits).toEqual([]);
  const guestBest = await page.evaluate(() => sessionStorage.getItem('game-guest:best:planes'));
  expect(guestBest).not.toBeNull();
  expect(Number(JSON.parse(guestBest)) % 10).toBe(0);
});

test('飞机大战：困难模式动画类型（摇摆敌机与追踪弹幕）', async ({ page }) => {
  // 用 Canvas API 记录绘制坐标：translate = 敌机中心，createRadialGradient = 敌机子弹
  await page.addInitScript(() => {
    Math.random = () => 0.9; // 固定为 fighter，稳定产生追踪弹
    window.__planesTrace = { centers: [], bullets: [] };
    const origTranslate = CanvasRenderingContext2D.prototype.translate;
    CanvasRenderingContext2D.prototype.translate = function (x, y) {
      if (y < 380) window.__planesTrace.centers.push([x, y]);
      return origTranslate.call(this, x, y);
    };
    const origGradient = CanvasRenderingContext2D.prototype.createRadialGradient;
    CanvasRenderingContext2D.prototype.createRadialGradient = function (...args) {
      window.__planesTrace.bullets.push([args[0], args[1]]);
      return origGradient.apply(this, args);
    };
  });
  await page.route('**/api/games/result', (route) => route.abort());
  await page.goto('/planes/');
  await expect(page.locator('.planes-game .game-message')).toContainText('困难模式弹幕');
  await page.click('#g-start');
  await page.waitForTimeout(1900);
  const trace = await page.evaluate(() => window.__planesTrace);

  // 敌机不再直线下落：中心 x 随正弦摇摆出现多个取值
  const centerXs = new Set(trace.centers.map(([x]) => x.toFixed(1)));
  expect(centerXs.size).toBeGreaterThan(3);
  // 敌机子弹朝玩家瞄准飞行：不再只有垂直下落，x 持续变化
  expect(trace.bullets.length).toBeGreaterThan(0);
  const bulletXs = new Set(trace.bullets.map(([x]) => x.toFixed(1)));
  expect(bulletXs.size).toBeGreaterThan(3);
});

test('飞机大战：难度随得分上升并在 2000 分后封顶', async ({ page }) => {
  await page.goto('/planes/');
  await expect(page.locator('.planes-game .game-message')).toContainText('2000 分后封顶');
  const { config, samples } = await page.evaluate(() => ({
    config: window.PlaneDifficulty.config,
    samples: [0, 200, 400, 600, 800, 1200, 1600, 2000, 2400, 5000].map((score) => ({
      score, ...window.PlaneDifficulty.paramsForScore(score),
    })),
  }));

  expect(config.scorePerLevel * config.maxLevel).toBe(2000);
  expect(samples[0].level).toBe(0);
  expect(samples[0].maxEnemies).toBe(8);
  expect(samples[0].fireMul).toBe(1);
  expect(samples[0].shotPairs).toBe(0);

  // 敌人数量、生成密度、攻击频率、攻击数量、下落速度随得分单调上升
  for (let i = 1; i < samples.length; i += 1) {
    expect(samples[i].maxEnemies).toBeGreaterThanOrEqual(samples[i - 1].maxEnemies);
    expect(samples[i].spawnInterval).toBeLessThanOrEqual(samples[i - 1].spawnInterval + 1e-9);
    expect(samples[i].fireMul).toBeLessThanOrEqual(samples[i - 1].fireMul + 1e-9);
    expect(samples[i].speedFactor).toBeGreaterThanOrEqual(samples[i - 1].speedFactor);
    expect(samples[i].shotPairs).toBeGreaterThanOrEqual(samples[i - 1].shotPairs);
  }

  // 攻击数量在中段就明显增加，600 分达到 3 对（fighter 7 发、bomber 9 发）
  expect(samples.find((s) => s.score === 200).shotPairs).toBe(1);
  expect(samples.find((s) => s.score === 600).shotPairs).toBe(3);
  const shots = await page.evaluate(() => {
    const f = window.PlaneDifficulty.shotOffsets;
    return {
      fighter0: f('fighter', 0).length, fighter3: f('fighter', 3).length,
      bomber0: f('bomber', 0).length, bomber3: f('bomber', 3).length,
    };
  });
  expect(shots).toEqual({ fighter0: 1, fighter3: 7, bomber0: 3, bomber3: 9 });

  // 阈值后所有难度参数完全不变
  const capped = samples.find((s) => s.score === 2000);
  expect(capped.capped).toBe(true);
  expect(capped.threshold).toBe(2000);
  expect(capped.level).toBe(40);
  expect(capped.maxEnemies).toBe(28);
  expect(capped.spawnInterval).toBeCloseTo(config.spawnMin, 5);
  expect(capped.fireMul).toBeCloseTo(config.fireMulMin, 5); // 开火间隔减半、频率翻倍
  expect(capped.speedFactor).toBeCloseTo(config.speedFactorCap, 5);
  expect(capped.shotPairs).toBe(3);
  for (const s of samples.filter((x) => x.score > 2000)) {
    expect(s.level).toBe(capped.level);
    expect(s.maxEnemies).toBe(capped.maxEnemies);
    expect(s.spawnInterval).toBe(capped.spawnInterval);
    expect(s.fireMul).toBe(capped.fireMul);
    expect(s.speedFactor).toBe(capped.speedFactor);
    expect(s.shotPairs).toBe(capped.shotPairs);
  }
});

test('2048：方向键可移动、可撤销，游客记录仅写入 sessionStorage', async ({ page }) => {
  const writes = [];
  await page.route('**/api/games/result', (route) => { writes.push(route.request().postData()); route.abort(); });
  await page.goto('/2048/');
  await expect(page.locator('#g-board .g2048-cell')).toHaveCount(16);
  await expect(page.locator('#g-board .g2048-tile')).toHaveCount(2);
  const firstTile = page.locator('#g-board .g2048-tile').first();
  expect(await firstTile.evaluate((el) => el.style.getPropertyValue('--r'))).not.toBe('');
  expect(await firstTile.evaluate((el) => getComputedStyle(el).transitionDuration)).not.toBe('0s');
  for (const key of ['ArrowLeft', 'ArrowDown', 'ArrowRight', 'ArrowUp']) {
    await page.keyboard.press(key);
    await page.waitForTimeout(180);
  }
  await expect(page.locator('#g-undo')).toBeEnabled();
  const beforeUndo = await page.locator('#g-tiles').innerHTML();
  await page.click('#g-undo');
  await expect(page.locator('#g-undo')).toBeDisabled();
  expect(await page.locator('#g-tiles').innerHTML()).not.toBe(beforeUndo);
  expect(writes).toEqual([]);
  expect(await page.evaluate(() => Object.keys(sessionStorage).some((k) => k.startsWith('game-guest:')))).toBe(true);
});

test('2048：残局挑战有 3 关并显示步数目标', async ({ page }) => {
  await page.goto('/2048/');
  await page.click('#g-tab-puzzle');
  await expect(page.locator('.g2048-pz-item')).toHaveCount(3);
  await page.locator('.g2048-pz-item .g2048-btn').first().click();
  await expect(page.locator('#g-sub')).toContainText('目标 合成 256');
  await expect(page.locator('#g-board .g2048-tile')).toHaveCount(15);
  await expect(page.locator('#g-new')).toHaveText('重来');
});

test('井字棋：玩家落子后 AI 会应手', async ({ page }) => {
  await page.goto('/tictactoe/');
  await expect(page.locator('#g-board .game-cell')).toHaveCount(9);
  await page.locator('#g-board .game-cell').nth(4).click();
  await expect(page.locator('#g-board')).toContainText('O');
});

test('井字棋：响应式棋盘、SVG 描边落子动画与两档胜场口径不变', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/tictactoe/');
  await expect(page.locator('.tictactoe-game')).toBeVisible();
  const board = page.locator('#g-board');
  await expect(board.locator('.game-cell')).toHaveCount(9);
  const box = await board.boundingBox();
  expect(box.width).toBeLessThanOrEqual(375);
  expect(Math.abs(box.width - box.height)).toBeLessThanOrEqual(2);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);

  await board.locator('.game-cell').nth(4).click();
  await expect(board.locator('.game-cell.is-x')).toHaveCount(1);
  const anim = await board.locator('.game-cell.is-x .ttt-svg line').first()
    .evaluate((el) => getComputedStyle(el).animationName);
  expect(anim).toContain('tttDraw');
  expect(await board.locator('.game-cell').nth(4)
    .evaluate((el) => getComputedStyle(el).transitionDuration)).not.toBe('0s');
  await expect(board).toContainText('O', { timeout: 10000 });
  await expect(board.locator('.game-cell.is-o')).toHaveCount(1);
  await expect(page.locator('.game-board-tab[data-board]')).toHaveCount(2);
});

test('井字棋：三连获胜时高亮三格并画出贯穿胜线', async ({ page }) => {
  // 简单档会走错：随机数 0.3 让 AI 连续走偏，玩家顶行 0-1-2 稳定三连
  await page.addInitScript(() => { Math.random = () => 0.3; });
  await page.goto('/tictactoe/');
  await page.locator('.game-board-tab[data-board="tictactoe:easy"]').click();
  const cells = page.locator('#g-board .game-cell');
  await cells.nth(0).click();
  await expect(page.locator('#g-board .game-cell.is-o')).toHaveCount(1, { timeout: 5000 });
  await cells.nth(1).click();
  await expect(page.locator('#g-board .game-cell.is-o')).toHaveCount(2, { timeout: 5000 });
  await cells.nth(2).click();
  await expect(page.locator('#g-board .is-win')).toHaveCount(3);
  await expect(page.locator('#g-winline')).toHaveClass(/show/);
  await expect(page.locator('#g-msg')).toHaveClass(/win/);
});

test('数字记忆：响应式棋盘、亮起与进度动画，计分口径不变', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/memory/');
  await expect(page.locator('.memory-game')).toBeVisible();
  const board = page.locator('#g-board');
  await expect(board.locator('.game-cell')).toHaveCount(9);
  const box = await board.boundingBox();
  expect(box.width).toBeLessThanOrEqual(375);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
  expect(await board.locator('.game-cell').first()
    .evaluate((el) => getComputedStyle(el).transitionDuration)).not.toBe('0s');

  await page.click('#g-start');
  await expect(board.locator('.game-cell.is-active')).toHaveCount(1, { timeout: 3000 });
  await expect(page.locator('#g-msg')).toContainText('轮到你了', { timeout: 5000 });
  await expect(page.locator('#g-round')).toHaveText('1');
  await expect(page.locator('#g-score')).toHaveText('10');
});

test('数字记忆：答错红色抖动、答对绿色反馈，轮次与计分规则不变', async ({ page }) => {
  await page.addInitScript(() => { Math.random = () => 0; });
  await page.goto('/memory/');
  await page.click('#g-start');
  await expect(page.locator('#g-msg')).toContainText('轮到你了', { timeout: 5000 });
  await expect(page.locator('#g-score')).toHaveText('10');

  await page.locator('#g-board .game-cell').nth(1).click();
  await expect(page.locator('#g-board .game-cell.is-wrong')).toHaveCount(1);
  await expect(page.locator('#g-msg')).toHaveClass(/lose/);
  await expect(page.locator('#g-msg')).toContainText('记错啦');

  await page.click('#g-start');
  await expect(page.locator('#g-msg')).toContainText('轮到你了', { timeout: 5000 });
  await page.locator('#g-board .game-cell').first().click();
  await expect(page.locator('#g-board .game-cell.is-correct')).toHaveCount(1);
  await expect(page.locator('#g-msg')).toContainText('第 1 轮通过');
});

test('扫雷：可切换初中高三个难度并首次点击安全展开', async ({ page }) => {
  await page.goto('/minesweeper/');
  await expect(page.locator('.game-board-tab')).toHaveCount(3);
  await page.locator('#g-board .game-cell').first().click();
  await expect(page.locator('#g-msg')).not.toContainText('踩到雷');
  await page.locator('.game-board-tab[data-board="minesweeper:hard"]').click();
  await expect(page.locator('#g-diff')).toHaveText('高级');
});

test('扫雷：响应式格子布局、波纹翻开与插旗动画，三档难度口径不变', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/minesweeper/');
  const board = page.locator('#g-board');
  await expect(page.locator('.minesweeper-game .ms-scroll')).toBeVisible();
  await expect(page.locator('#g-board .game-cell')).toHaveCount(81);
  expect(await board.evaluate((el) => el.style.getPropertyValue('--ms-cols'))).toBe('9');
  expect(await board.evaluate((el) => el.style.getPropertyValue('--ms-cell'))).toBe('36px');
  expect(await page.locator('#g-board .game-cell').first().evaluate((el) => getComputedStyle(el).transitionProperty)).toContain('transform');

  // 右键插旗：SVG 旗图标 + 弹出动画，剩余雷数按原规则递减
  await page.locator('#g-board .game-cell').first().click({ button: 'right' });
  const flag = await page.locator('#g-board .game-cell').first().evaluate((el) => ({ svg: !!el.querySelector('svg'), pop: el.classList.contains('is-pop') }));
  expect(flag.svg).toBe(true);
  expect(flag.pop).toBe(true);
  await expect(page.locator('#g-mines')).toHaveText('9');

  // 首次点击安全展开：波纹式翻开，按与点击点的距离设置递增延迟
  await page.locator('#g-board .game-cell').nth(1).click();
  const wave = await page.evaluate(() => {
    const els = [...document.querySelectorAll('#g-board .game-cell.is-new')];
    return { count: els.length, delays: els.map((el) => el.style.getPropertyValue('--ms-delay')) };
  });
  expect(wave.count).toBeGreaterThan(2);
  expect(wave.delays.every((d) => d.endsWith('ms'))).toBe(true);
  expect(new Set(wave.delays).size).toBeGreaterThan(1);

  // 高级难度：列数与格子尺寸自适应，难度标签口径不变
  await page.locator('.game-board-tab[data-board="minesweeper:hard"]').click();
  await expect(page.locator('#g-diff')).toHaveText('高级');
  expect(await board.evaluate((el) => el.style.getPropertyValue('--ms-cols'))).toBe('30');
  expect(await board.evaluate((el) => el.style.getPropertyValue('--ms-cell'))).toBe('24px');
});

test('推箱子：16 关可选，单条闯关总榜，可移动与撤销且有滑动过渡', async ({ page }) => {
  await page.addInitScript(() => { Math.random = () => 0; });
  await page.goto('/sokoban/');
  await expect(page.locator('.game-board-tab')).toHaveCount(0);
  await expect(page.locator('#game-my-best')).toHaveText('—');
  await expect(page.locator('#g-levels [data-level]')).toHaveCount(16);
  await expect(page.locator('#g-board .sokoban-player')).toHaveCount(1);
  await expect(page.locator('#g-board .sokoban-box').first()).toHaveCSS('transition-property', 'transform');
  const player = page.locator('#g-board .sokoban-player');
  const beforeTransform = await player.evaluate((el) => el.style.transform);
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('#g-moves')).toHaveText('1');
  expect(await player.evaluate((el) => el.style.transform)).not.toBe(beforeTransform);
  await page.click('#g-undo');
  await expect(page.locator('#g-moves')).toHaveText('0');
  expect(await player.evaluate((el) => el.style.transform)).toBe(beforeTransform);
});

test('推箱子：玩家从目标点上推开箱子不会擦掉目标点，箱子进洞变绿并通关', async ({ page }) => {
  // 恢复旧版第 7 关存档，玩家正站在目标点 (6,1) 上。
  await page.addInitScript(() => {
    Math.random = () => 0;
    const rows = ['###########','#   # .$  #','#* # ##   #','#.    #  ##','#  ##     #',
      '#$        #','#+#       #','#$ #      #','#    #    #','###########'].map(line=>line.split(''));
    sessionStorage.setItem('game-guest:progress:sokoban',JSON.stringify({activeLevel:6,rows,moves:2}));
  });
  await page.goto('/sokoban/');
  await expect(page.locator('#g-msg')).toContainText('已恢复第 7 关');
  await expect(page.locator('#g-grid .is-target')).toHaveCount(4);
  await page.keyboard.press('ArrowUp');
  await expect(page.locator('#g-moves')).toHaveText('3');
  await expect(page.locator('#g-grid .is-target')).toHaveCount(4);
  await expect.poll(() => page.evaluate(() => {
    const state = JSON.parse(sessionStorage.getItem('game-guest:progress:sokoban'));
    return state.rows[6][1];
  })).toBe('.');

  // 使用已知种子的第 1 关，向上推两次后判定通关
  await page.locator('#g-levels [data-level="0"]').click();
  for (const dir of ['Down','Left','Up','Up']) await page.keyboard.press('Arrow'+dir);
  await expect(page.locator('#g-msg')).toContainText('通关');
  await expect(page.locator('#g-entities .sokoban-box.is-on-goal')).toHaveCount(1);
});

test('象棋：红方走子后 AI 应手，棋盘恢复轮到红方', async ({ page }) => {
  await page.goto('/chess/');
  await expect(page.locator('#g-board .game-cell')).toHaveCount(90);
  await page.locator('#g-board [data-r="6"][data-c="4"]').click();
  await page.locator('#g-board [data-r="5"][data-c="4"]').click();
  await expect(page.locator('#g-turn')).toContainText('轮到你', { timeout: 10000 });
});

test('象棋：响应式棋盘、Canvas 线条与棋子平滑滑动，两档难度口径不变', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/chess/');
  await expect(page.locator('.chess-game')).toBeVisible();
  await expect(page.locator('#g-board .game-cell')).toHaveCount(90);
  await expect(page.locator('#g-board .chess-piece')).toHaveCount(32);

  const canvas = page.locator('#g-board .chess-lines');
  const box = await canvas.boundingBox();
  expect(box.width).toBeLessThanOrEqual(375);
  const attrs = await canvas.evaluate((el) => ({ w: el.width, h: el.height }));
  expect(attrs.w).toBeGreaterThanOrEqual(Math.round(box.width));
  expect(attrs.h).toBeGreaterThanOrEqual(Math.round(box.height));
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
  const duration = await page.locator('#g-board .chess-piece').first()
    .evaluate((el) => parseFloat(getComputedStyle(el).transitionDuration));
  expect(duration).toBeGreaterThan(0);

  // 选中红兵出现可走点，走子后棋子复用 DOM 并变到目标坐标
  await page.locator('#g-board [data-r="6"][data-c="4"]').click();
  await expect(page.locator('#g-board [data-r="6"][data-c="4"].is-selected')).toHaveCount(1);
  expect(await page.locator('#g-board .game-cell.is-target').count()).toBeGreaterThan(0);
  const before = await page.evaluate(() => [...document.querySelectorAll('#g-board .chess-piece')]
    .map((el) => `${el.style.getPropertyValue('--r')},${el.style.getPropertyValue('--c')},${el.querySelector('.face').textContent}`));
  expect(before).toContain('6,4,兵');

  await page.locator('#g-board [data-r="5"][data-c="4"]').click();
  await expect(page.locator('#g-board [data-r="6"][data-c="4"].is-last-from')).toHaveCount(1);
  await expect(page.locator('#g-board [data-r="5"][data-c="4"].is-last-to')).toHaveCount(1);
  const after = await page.evaluate(() => [...document.querySelectorAll('#g-board .chess-piece')]
    .map((el) => `${el.style.getPropertyValue('--r')},${el.style.getPropertyValue('--c')},${el.querySelector('.face').textContent}`));
  expect(after).toContain('5,4,兵');
  expect(after).not.toContain('6,4,兵');

  await expect(page.locator('#g-turn')).toContainText('轮到你', { timeout: 10000 });
  await expect(page.locator('#g-diff')).toHaveText('困难');
  await expect(page.locator('.game-board-tab[data-board]')).toHaveCount(2);
});

test('奶龙干饭记：简单/困难双模式、独立榜单与游客存档', async ({ page }) => {
  // 固定随机数：第一个美食会落在画布正中（玩家初始位置），可确定性接住
  await page.addInitScript(() => { Math.random = () => 0.5; });
  const writes = [];
  await page.route('**/api/games/leaderboard*', (route) => {
    const url = new URL(route.request().url());
    void route.fulfill({
      json: { boardKey: url.searchParams.get('board') || '', label: '', metric: 'score', entries: [] },
    });
  });
  await page.route('**/api/games/result', (route) => { writes.push(route.request().postData()); void route.abort(); });

  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/huangtuanzi/');
  await expect(page.locator('.htz-game')).toBeVisible();
  await expect(page.locator('.game-board-tab')).toHaveCount(2);
  await expect(page.locator('.game-board-tab[data-board="huangtuanzi:easy"]')).toHaveClass(/is-active/);
  await expect(page.locator('.htz-mode[data-mode="easy"]')).toHaveAttribute('aria-checked', 'true');
  await expect(page.locator('#hearts')).toHaveText('❤❤❤❤');
  await expect(page.locator('#modeDesc')).toContainText('4 颗爱心');

  const cfg = await page.evaluate(() => ({
    order: window.Huangtuanzi.modeOrder,
    easy: window.Huangtuanzi.config.easy,
    hard: window.Huangtuanzi.config.hard,
  }));
  expect(cfg.order).toEqual(['easy', 'hard']);
  expect(cfg.easy.boardKey).toBe('huangtuanzi:easy');
  expect(cfg.hard.boardKey).toBe('huangtuanzi:hard');
  expect(cfg.easy.lives).toBe(4);
  expect(cfg.hard.lives).toBe(3);
  // 困难模式：下落更快、生成更密、辣椒更多、吃胖更快
  expect(cfg.hard.baseSpeed).toBeGreaterThan(cfg.easy.baseSpeed);
  expect(cfg.hard.spawnStart).toBeLessThan(cfg.easy.spawnStart);
  expect(cfg.hard.spawnMin).toBeLessThan(cfg.easy.spawnMin);
  expect(cfg.hard.chiliBase).toBeGreaterThan(cfg.easy.chiliBase);
  expect(cfg.hard.weightMul).toBeGreaterThan(cfg.easy.weightMul);

  // 简单模式：接住美食后写入 huangtuanzi:easy 的游客最佳，游客不发上报请求
  await page.click('#ovBtn');
  await expect(page.locator('#score')).not.toHaveText('0', { timeout: 12000 });
  await expect(page.locator('.htz-mode[data-mode="easy"]')).toBeDisabled();
  await page.click('#btnPause');
  await expect(page.locator('.htz-mode[data-mode="hard"]')).toBeDisabled();
  const easyScore = Number(await page.locator('#score').textContent());
  const easyStored = await page.evaluate(() => sessionStorage.getItem('game-guest:best:huangtuanzi:easy'));
  expect(Number(easyStored)).toBeGreaterThanOrEqual(easyScore);
  expect(writes).toEqual([]);

  // 重新加载：模式按钮与榜单标签双向联动，困难模式独立榜单与爱心数
  await page.reload();
  await page.locator('.htz-mode[data-mode="hard"]').click();
  await expect(page.locator('.htz-mode[data-mode="hard"]')).toHaveAttribute('aria-checked', 'true');
  await expect(page.locator('.game-board-tab[data-board="huangtuanzi:hard"]')).toHaveClass(/is-active/);
  await expect(page.locator('#ovSub')).toContainText('困难模式');
  await expect(page.locator('#hearts')).toHaveText('❤❤❤');
  await expect(page.locator('#modeDesc')).toContainText('3 颗爱心');
  await page.locator('.game-board-tab[data-board="huangtuanzi:easy"]').click();
  await expect(page.locator('.htz-mode[data-mode="easy"]')).toHaveAttribute('aria-checked', 'true');
  await page.locator('.game-board-tab[data-board="huangtuanzi:hard"]').click();
  await expect(page.locator('.htz-mode[data-mode="hard"]')).toHaveAttribute('aria-checked', 'true');

  await page.click('#ovBtn');
  await expect(page.locator('#score')).not.toHaveText('0', { timeout: 12000 });
  const hardStored = await page.evaluate(() => sessionStorage.getItem('game-guest:best:huangtuanzi:hard'));
  expect(Number(hardStored)).toBeGreaterThan(0);
  const snap = await page.evaluate(() => window.Huangtuanzi.snapshot());
  expect(snap.mode).toBe('hard');
  expect(snap.boardKey).toBe('huangtuanzi:hard');
  expect(snap.maxLives).toBe(3);
  expect(writes).toEqual([]);

  // 375px 移动端不横向溢出
  await page.click('#btnPause');
  const metrics = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.innerWidth + 1);
});

test('鸡米花总榜：游客可查看并看到登录上榜标签', async ({ page }) => {
  await page.route('**/api/games/leaderboard*', (route) => {
    const url = new URL(route.request().url());
    const body = url.searchParams.get('scope') === 'total'
      ? { pointsTable: [100, 80], entries: [] }
      : { boardKey: 'snake', label: '贪吃蛇 · 经典', metric: 'score', entries: [] };
    void route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
  });
  await page.route('**/api/arcade',r=>r.fulfill({json:{boards:{},totals:[]}}));
  await page.goto('/leaderboard.html');
  await expect(page.locator('h1')).toHaveText('鸡米花总榜');
  await expect(page.locator('#lb-login-tag')).toBeVisible();
  const boards = page.locator('#lb-board-tabs');
  // 五子棋「好友联机」分榜随联机入口一起下架，只剩人机两榜
  await expect(boards.locator('[data-board]')).toHaveCount(27);
  await expect(boards.locator('[data-board="gomoku:online"]')).toHaveCount(0);
  await expect(boards.locator('[data-board^="gomoku:"]')).toHaveCount(2);
  await expect(boards.locator('[data-board^="xixi:"]')).toHaveCount(4);
  await expect(boards.locator('[data-board="memory"]')).toHaveCount(1);
  await expect(boards.locator('[data-board="sokoban:total"]')).toHaveCount(1);
  await expect(boards.locator('[data-board^="naiwa:"]')).toHaveCount(2);
  await expect(page.locator('#lb-total-table')).toContainText('还没有人上榜');
});
