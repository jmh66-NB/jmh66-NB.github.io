const { test, expect } = require('@playwright/test');
const { START, applyMove, allLegalMoves, choose, inCheck } = require('../../site/chess/js/engine');

test('象棋开局三层合法着法计数与将帅照面', () => {
  const board = START.map(row => row.split(''));
  const count = (b, side, n) => n === 0 ? 1 : allLegalMoves(b, side).reduce((sum,m) =>
    sum + count(applyMove(b,m), side === 'r' ? 'b' : 'r', n-1), 0);
  expect([1,2,3].map(n => count(board, 'r', n))).toEqual([44,1920,79666]);
  board[3][4] = board[6][4] = '.';
  expect(inCheck(board,'r')).toBe(true);
  expect(inCheck(board,'b')).toBe(true);
});

test('象棋黑方能吃无保护的车，面对同一开局能变化，棋风影响选择', () => {
  const board = START.map(row => row.split(''));
  const puzzle = board.map(row => row.map(() => '.'));
  puzzle[0][4] = 'k';
  puzzle[9][4] = 'K';
  puzzle[4][4] = 'p';
  puzzle[4][0] = 'r';
  puzzle[5][0] = 'R';
  expect(choose(puzzle,'hard','mixed',[],()=>.9)).toEqual([4,0,5,0]);
  const after = applyMove(board,[6,4,5,4]);
  const replies = [0,.25,.5,.75,.99].map(r => choose(after,'hard','mixed',[],()=>r));
  expect(new Set(replies.map(m => m.join(','))).size).toBeGreaterThanOrEqual(3);
  for (const move of replies) expect(allLegalMoves(after,'b')).toContainEqual(move);
  expect(choose(after,'hard','guard',[],()=>0)).not.toEqual(choose(after,'hard','attack',[],()=>0));
});

test('手机、桌面和旋转屏幕后，棋子、棋盘线和点击区中心对齐', async ({page}) => {
  await page.addInitScript(() => {
    const proto = CanvasRenderingContext2D.prototype;
    const line = proto.lineTo;
    const move = proto.moveTo;
    const clear = proto.clearRect;
    proto.clearRect = function (...args) {
      if (this.canvas.matches('.chess-lines')) window.segments = [];
      return clear.apply(this,args);
    };
    proto.moveTo = function (x,y) {
      this.startPoint = [x,y];
      return move.call(this,x,y);
    };
    proto.lineTo = function (x,y) {
      if (this.canvas.matches('.chess-lines')) window.segments.push([...this.startPoint,x,y]);
      return line.call(this,x,y);
    };
  });
  await page.goto('/chess/');
  await expect(page.locator('.chess-piece')).toHaveCount(32);
  for (const [width,height] of [[1280,760],[375,812],[812,375],[320,640]]) {
    await page.setViewportSize({width,height});
    await expect.poll(() => page.evaluate(() => {
      const rect = document.querySelector('.chess-lines').getBoundingClientRect();
      const center = el => {
        const b = el.getBoundingClientRect();
        return [b.x + b.width/2 - rect.x, b.y + b.height/2 - rect.y];
      };
      const cells = [...document.querySelectorAll('.game-cell')].map(center);
      const errors = [];
      for (const piece of document.querySelectorAll('.chess-piece')) {
        const i = Number(piece.style.getPropertyValue('--r'))*9 + Number(piece.style.getPropertyValue('--c'));
        center(piece).forEach((v,j) => errors.push(Math.abs(v-cells[i][j])));
      }
      const horizontal = window.segments.filter(([x,y,u,v])=>y === v && u-x > rect.width/2);
      const vertical = window.segments.filter(([x,y,u,v])=>x === u && v-y > rect.height/4);
      if (horizontal.length !== 10 || vertical.length !== 16) return 999;
      cells.forEach(([x,y]) => {
        errors.push(Math.min(...horizontal.map(line=>Math.abs(y-line[1]))));
        errors.push(Math.min(...vertical.map(line=>Math.abs(x-line[0]))));
      });
      return Math.max(...errors);
    })).toBeLessThan(.5);
  }
});

test('象棋重新开始取消旧应手，吃子、悔棋和重新载入棋风正常', async ({page}) => {
  await page.goto('/chess/');
  await expect(page.locator('.chess-piece')).toHaveCount(32);
  await page.selectOption('#g-style','guard');
  const click = (r,c) => page.locator(`[data-r="${r}"][data-c="${c}"]`).click();
  await click(6,4);
  await click(5,4);
  await page.click('#g-restart');
  await page.waitForTimeout(560);
  await expect(page.locator('.is-last-to')).toHaveCount(0);
  await click(7,1);
  await click(0,1);
  await expect(page.locator('.chess-piece:not(.is-captured)')).toHaveCount(31);
  await expect(page.locator('#g-undo')).toBeEnabled();
  await page.click('#g-undo');
  await expect(page.locator('.chess-piece')).toHaveCount(32);
  await page.reload();
  await expect(page.locator('#g-style')).toHaveValue('guard');
  await expect(page.locator('#g-turn')).toContainText('轮到你');
});
