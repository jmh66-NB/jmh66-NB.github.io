const { test, expect } = require('@playwright/test');
const { generate, levels } = require('../../site/sokoban/js/generator');

const progress = (page, game) => page.evaluate(key =>
  JSON.parse(sessionStorage.getItem('game-guest:progress:'+key)), game);

test('数字记忆每轮整串重抽，难度逐轮增加，刷新后重播原题', async ({page}) => {
  await page.addInitScript(() => { Math.random = () => .25; });
  await page.goto('/memory/');
  await page.click('#g-start');
  let previous = [];
  let lastDuration = Infinity;
  for (let i=1; i<=3; i++) {
    await expect(page.locator('#g-round')).toHaveText(String(i));
    const saved = await progress(page,'memory');
    expect(saved.sequence).toHaveLength(i);
    expect(saved.score).toBe(5*i*(i+1));
    if (i > 1) expect(saved.sequence.slice(0,-1)).not.toEqual(previous);
    const total = await page.locator('#g-progress-fill').evaluate(el => parseFloat(el.style.transitionDuration)*1000);
    const per = (total-450)/i;
    expect(per).toBeLessThan(lastDuration);
    lastDuration = per;
    previous = saved.sequence;
    if (i === 3) {
      await page.reload();
      await expect(page.locator('#g-round')).toHaveText('3');
      expect(await progress(page,'memory')).toEqual(saved);
    }
    await expect(page.locator('#g-msg')).toContainText('轮到你了');
    for (const digit of saved.sequence) await page.click('[data-index="'+digit+'"]');
    await expect(page.locator('#g-msg')).toHaveClass(/win/);
  }
});

// 用独立的格子模型回放实际方向，检查每一步是否穿墙、推双箱或遗留未归位的箱子。
function replay(puzzle) {
  const lines = puzzle.layout.split('\n');
  const board = lines.join('');
  const width = lines[0].length;
  const boxes = new Set();
  let player = board.indexOf('@');
  for (let i = 0; i < board.length; i++) if (board[i] === '$') boxes.add(i);
  let pushes = 0;
  for (const d of puzzle.solution) {
    if (![1,-1,width,-width].includes(d)) throw Error('非法方向');
    player += d;
    if (board[player] === '#') throw Error('穿墙');
    if (boxes.delete(player)) {
      if (boxes.has(player+d) || board[player+d] === '#') throw Error('推箱受阻');
      boxes.add(player+d);
      pushes++;
    }
  }
  if (![...boxes].every(i => board[i] === '.')) throw Error('未通关');
  return pushes;
}

test('推箱子 16 档最少推数严格递增，逐关换图并独立回放 1600 张地图', () => {
  let last = 0;
  for (const [i,[w,h,count,,pushes]] of levels.entries()) {
    expect(pushes).toBeGreaterThan(last);
    last = pushes;
    const maps = new Set();
    const first = generate(i,null,0);
    expect(generate(i,first.layout,0).layout).not.toBe(first.layout);
    for (let seed = 0; seed < 100; seed++) {
      const p = generate(i,null,seed);
      maps.add(p.layout);
      expect(p.layout).toHaveLength((w+1)*h-1);
      expect(p.layout.match(/\$/g)).toHaveLength(count);
      expect(p.layout.match(/\./g)).toHaveLength(count);
      expect(replay(p)).toBe(pushes);
    }
    expect(maps.size).toBeGreaterThan(90);
  }
});

test('推箱子实际棋盘可逐关通过，成功后进入下一关并累计闯关总榜', async ({page}) => {
  await page.addInitScript(() => { Math.random = () => 0; });
  await page.goto('/sokoban/');
  for (let i=0; i<levels.length; i++) {
    if (i>1) await page.click('[data-level="'+i+'"]');
    await expect(page.locator('#g-level')).toHaveText((i+1)+' / '+levels.length);
    const {solution} = generate(i,null,0);
    await page.evaluate(({solution,w})=>{
      for (const d of solution) {
        const key = d===1 ? 'ArrowRight' : d===-1 ? 'ArrowLeft' : d===w ? 'ArrowDown' : 'ArrowUp';
        document.dispatchEvent(new KeyboardEvent('keydown',{key}));
      }
    },{solution,w:levels[i][0]});
    await expect(page.locator('#g-msg')).toHaveClass(/win/);
    await expect(page.locator('.sokoban-box.is-on-goal')).toHaveCount(levels[i][2]);
    // 单榜口径：已通关各关最少推数之和 × 1000 + 已通关关数
    const best = await page.evaluate(()=>sessionStorage.getItem('game-guest:best:sokoban:total'));
    const expectValue = levels.slice(0,i+1).reduce((sum,l)=>sum+l[4],0)*1000 + (i+1);
    expect(Number(best)).toBe(expectValue);
    await expect(page.locator('#game-my-best')).toContainText((i+1)+' 关 ·');
  }
});

test('推箱子换图、原图重置与刷新续玩分开处理', async ({page}) => {
  await page.addInitScript(() => { Math.random = () => 0; });
  await page.goto('/sokoban/');
  await page.click('[data-level="9"]');
  const initial = generate(9,null,0);
  const key = d => d===1 ? 'ArrowRight' : d===-1 ? 'ArrowLeft' : d===11 ? 'ArrowDown' : 'ArrowUp';
  for (const d of initial.solution.slice(0,6)) await page.keyboard.press(key(d));
  await expect.poll(async()=> (await progress(page,'sokoban'))?.moves).toBe(6);
  const saved = await progress(page,'sokoban');
  expect(saved.layout).toBe(initial.layout);
  await page.reload();
  await expect(page.locator('#g-moves')).toHaveText('6');
  await expect(page.locator('#g-msg')).toContainText('已恢复第 10 关');
  await page.click('#g-reset');
  await expect.poll(async()=> (await progress(page,'sokoban')).moves).toBe(0);
  expect((await progress(page,'sokoban')).rows.map(row=>row.join('')).join('\n')).toBe(initial.layout);
  await page.click('#g-shuffle');
  await expect.poll(async()=> (await progress(page,'sokoban')).layout).not.toBe(initial.layout);
  await expect(page.locator('#g-level')).toHaveText('10 / '+levels.length);
  await expect(page.locator('#g-time')).toHaveText('0.0 秒');
});

test('推箱子把已归位的箱子推离后，玩家脚下和离开后的目标点都保留', async ({page}) => {
  await page.addInitScript(() => {
    const lines = ['#######','#     #','# @*  #','# $ . #','#######'];
    const rows = lines.map(line=>line.split(''));
    sessionStorage.setItem('game-guest:progress:sokoban', JSON.stringify({
      activeLevel:2,layout:lines.join('\n'),rows,moves:2,
    }));
  });
  await page.goto('/sokoban/');
  await expect(page.locator('#g-msg')).toContainText('已恢复');
  await page.keyboard.press('ArrowRight');
  await expect.poll(async()=> (await progress(page,'sokoban')).rows[2][3]).toBe('+');
  await page.keyboard.press('ArrowLeft');
  await expect.poll(async()=> (await progress(page,'sokoban')).rows[2][3]).toBe('.');
});
