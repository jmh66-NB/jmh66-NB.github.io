const {test,expect} = require('@playwright/test');
const {Round,cells} = require('../../site/tetris/js/rules');

test('俄罗斯方块：原地四旋还原，贴墙和触底时正确避让，堵死时保持原位', () => {
  const r = new Round();
  for (let i = 0; i < 7; i++) {
    r.spawn(i);
    const start = {...r.piece};
    for (let j = 0; j < 4; j++) {
      r.rotate();
      expect(r.fits(r.piece)).toBe(true);
      expect(cells(r.piece)).toHaveLength(4);
    }
    expect(r.piece).toEqual(start);
    r.rotate(-1);
    r.rotate();
    expect(r.piece).toEqual(start);
  }
  r.piece = {type:0,x:-2,y:5,turn:1};
  expect(r.rotate()).toBe(true);
  expect(r.piece).toEqual({type:0,x:0,y:5,turn:2});
  r.piece = {type:0,x:7,y:5,turn:1};
  expect(r.rotate(-1)).toBe(true);
  expect(r.piece).toEqual({type:0,x:6,y:5,turn:0});
  for (const type of [0,2,3,4,5,6]) {
    r.spawn(type);
    r.piece = r.landing();
    expect(r.rotate()).toBe(true);
    expect(r.fits(r.piece)).toBe(true);
  }
  const stuck = {type:2,x:4,y:8,turn:0};
  r.piece = {...stuck};
  r.grid.forEach(row => row.fill(0));
  for (const [x,y] of cells(stuck)) r.grid[8+y][4+x] = -1;
  expect(r.rotate()).toBe(false);
  expect(r.piece).toEqual(stuck);
});

test('俄罗斯方块：七袋、暂存限制、锁定延迟、四消升级与出生堵塞', () => {
  const r = new Round();
  expect(new Set([r.piece.type,...r.queue]).size).toBe(7);
  const [a,b] = [r.piece.type,r.queue[0]];
  expect(r.hold()).toBe(true);
  expect(r.hold()).toBe(false);
  expect([r.held,r.piece.type]).toEqual([a,b]);
  r.piece = r.landing();
  expect(r.tick(490)).toBeUndefined();
  r.move(1);
  expect(r.tick(499)).toBeUndefined();
  expect(r.tick(1).landed.type).toBe(b);
  expect(r.hold()).toBe(true);
  expect(r.piece.type).toBe(a);

  const s = new Round();
  s.lines = 6;
  s.piece = {type:0,x:1,y:0,turn:1};
  for (const row of s.grid.slice(-4)) { row.fill(2); row[3] = -1; }
  expect(s.drop().points).toBe(1600);
  expect([s.lines,s.level,s.score,s.speed]).toEqual([10,2,1600,590]);
  expect(s.grid.flat().every(v => v === -1)).toBe(true);
  s.grid[1].fill(2);
  s.spawn(0);
  expect(s.over).toBe(true);
});

// 只在测试中记录游戏实例，避免随机开局碰到旋转后外观不变的正方形。
async function openRound(page) {
  await page.route('**/tetris/js/rules.js*', async route => {
    const response = await route.fetch();
    const body = await response.text() + `
      BlockRules.Round = class extends BlockRules.Round {
        constructor() {
          super();
          window.testRound = this;
          this.spawn(2);
        }
      };`;
    await route.fulfill({response,body});
  });
  await page.goto('/tetris/');
  await page.click('#g-start');
}
const position = page => page.evaluate(() => {
  const {x,turn} = window.testRound.piece;
  return [x,turn];
});

test('俄罗斯方块：W、上键、左键每次顺时针旋转一次，双套方向键移动，暂停和暂存不误转', async ({page}) => {
  await openRound(page);
  await page.keyboard.press('w');
  expect(await position(page)).toEqual([3,1]);
  await page.keyboard.press('ArrowUp');
  expect(await position(page)).toEqual([3,2]);
  await page.click('#g-canvas');
  expect(await position(page)).toEqual([3,3]);
  await page.keyboard.press('Shift+W');
  expect(await position(page)).toEqual([3,0]);
  for (const [key,x] of [['a',2],['ArrowLeft',1],['d',2],['ArrowRight',3]]) {
    await page.keyboard.press(key);
    expect(await position(page)).toEqual([x,0]);
  }
  await page.keyboard.down('a');
  await expect.poll(() => position(page)).toEqual([0,0]);
  await page.keyboard.up('a');
  await page.keyboard.press('z');
  expect(await position(page)).toEqual([0,3]);
  await page.keyboard.press('p');
  await page.keyboard.press('w');
  expect(await position(page)).toEqual([0,3]);
  await page.click('#g-start');
  await page.click('.reserve');
  expect(await position(page)).toEqual([3,0]);
  await expect(page.locator('.reserve')).toBeDisabled();
  await page.keyboard.press('Space');
  await expect(page.locator('.reserve')).toBeEnabled();
  await page.click('#g-restart');
  await page.click('#cancel');
  expect(await page.evaluate(()=>window.testRound.grid.flat().filter(v=>v>=0).length)).toBe(4);
});

test('俄罗斯方块：触屏按钮单击与长按，消行更新个人最佳，失焦暂停', async ({browser}) => {
  const page = await browser.newPage({viewport:{width:375,height:812},hasTouch:true});
  try {
    await openRound(page);
    await page.tap('[data-act=left]');
    expect(await position(page)).toEqual([2,0]);
    const right = await page.locator('[data-act=right]').boundingBox();
    await page.mouse.move(right.x + 5, right.y + 5);
    await page.mouse.down();
    await expect.poll(() => position(page)).toEqual([7,0]);
    await page.mouse.up();
    await page.tap('[data-act=rotate]');
    expect(await position(page)).toEqual([7,1]);
    await page.tap('#g-canvas');
    expect(await position(page)).toEqual([7,2]);
    await page.evaluate(() => {
      const round = window.testRound;
      round.spawn(0);
      round.grid[19] = [1,1,1,-1,-1,-1,-1,1,1,1];
    });
    await page.tap('[data-act=drop]');
    await expect(page.locator('#g-score')).toHaveText('100');
    await expect(page.locator('#game-my-best')).toHaveText('100');
    await page.evaluate(()=>window.dispatchEvent(new Event('blur')));
    await expect(page.locator('#state-title')).toHaveText('已暂停');
    for (const [width,height] of [[320,568],[375,812],[844,390],[568,320]]) {
      await page.setViewportSize({width,height});
      expect(await page.evaluate(()=>document.body.scrollWidth)).toBe(width);
      await expect(page.locator('.pad')).toBeInViewport({ratio:1});
      await expect(page.locator('#g-canvas')).toBeInViewport({ratio:1});
    }
  } finally { await page.close(); }
});
