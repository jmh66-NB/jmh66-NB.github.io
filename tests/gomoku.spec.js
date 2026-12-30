const { test, expect } = require('@playwright/test');

const MARGIN_RATIO = 0.075;
const BOARD_SIZE = 14;

async function clickBoardCell(page, row, col) {
  const box = await page.locator('#board').boundingBox();
  const margin = box.width * MARGIN_RATIO;
  const cell = (box.width - margin * 2) / BOARD_SIZE;
  await page.locator('#board').click({
    position: {
      x: margin + col * cell,
      y: margin + row * cell,
    },
  });
}

async function waitForPlayerTurn(page) {
  await expect(page.locator('#status')).toHaveText('轮到你了', { timeout: 10000 });
}

test('首页可以进入与鱼对弈，初始状态正确', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('h1')).toHaveText('我的小项目基地');

  const link = page.locator('a.card-link[href="./gomoku/"]');
  await expect(link).toContainText('进入游戏');
  await link.click();

  await expect(page).toHaveURL(/\/gomoku\/$/);
  await expect(page.locator('h1')).toHaveText('与鱼对弈');
  await expect(page.locator('#status')).toHaveText('轮到你了');
  await expect(page.locator('#move-count')).toHaveText('0 手');
  await expect(page.locator('#mode-select')).toHaveValue('easy');
  await expect(page.locator('#undo-btn')).toBeDisabled();
  await expect(page.locator('#board')).toBeVisible();
  await expect(page.locator('.fish-name-row h2')).toHaveText('大肥鱼');
  await expect(page.locator('#portrait')).toHaveCSS('background-image', /maid\.webp/);
  await expect(page.locator('#pat')).toBeEnabled();
  await page.click('#pat');
  await expect(page.locator('#fish-speech')).toContainText('再摸一下');
  await page.click('#banter');
  await expect(page.locator('#fish-speech')).toContainText('口气这么大');
  await page.click('#review');
  await expect(page.locator('#fish-speech')).toContainText('口袋');

  const size = await page.locator('#board').evaluate((canvas) => ({
    width: canvas.width,
    height: canvas.height,
  }));
  expect(size.width).toBeGreaterThan(0);
  expect(size.height).toBe(size.width);
});

test('落子后大肥鱼会回应，悔棋和重开可用', async ({ page }) => {
  await page.goto('/gomoku/');
  await page.locator('#mode-select').selectOption('normal');
  await expect(page.locator('#mode-select')).toHaveValue('normal');

  await clickBoardCell(page, 7, 7);
  await expect(page.locator('#move-count')).toHaveText('1 手');
  await waitForPlayerTurn(page);
  await expect(page.locator('#move-count')).toHaveText('2 手');
  await expect(page.locator('#undo-btn')).toBeEnabled();

  await page.locator('#undo-btn').click();
  await expect(page.locator('#move-count')).toHaveText('0 手');
  await expect(page.locator('#status')).toHaveText('轮到你了');
  await expect(page.locator('#undo-btn')).toBeDisabled();

  await clickBoardCell(page, 7, 7);
  await waitForPlayerTurn(page);
  await expect(page.locator('#move-count')).toHaveText('2 手');

  await page.locator('#restart-btn').click();
  await expect(page.locator('#move-count')).toHaveText('0 手');
  await expect(page.locator('#status')).toHaveText('轮到你了');
});

test('AI 逻辑：判胜、取五、堵四', async ({ page }) => {
  await page.goto('/gomoku/');

  const result = await page.evaluate(() => {
    const AI = window.GomokuAI;

    const winBoard = AI.createBoard();
    for (let col = 3; col <= 7; col += 1) {
      winBoard[7][col] = AI.BLACK;
    }
    const winLine = AI.getWinningLine(winBoard, 7, 5, AI.BLACK);

    const takeBoard = AI.createBoard();
    for (let col = 3; col <= 6; col += 1) {
      takeBoard[7][col] = AI.WHITE;
    }
    takeBoard[7][2] = AI.BLACK;
    const take = AI.chooseMove(takeBoard, AI.WHITE, AI.BLACK, 'normal');

    const blockBoard = AI.createBoard();
    for (let col = 3; col <= 6; col += 1) {
      blockBoard[7][col] = AI.BLACK;
    }
    blockBoard[7][2] = AI.WHITE;
    const block = AI.chooseMove(blockBoard, AI.WHITE, AI.BLACK, 'normal');

    return {
      winLength: winLine ? winLine.length : 0,
      take,
      block,
    };
  });

  expect(result.winLength).toBe(5);
  expect(result.take).toEqual({ row: 7, col: 7 });
  expect(result.block).toEqual({ row: 7, col: 7 });
});

test('玩家连成五子后显示胜利，悔棋可退回', async ({ page }) => {
  await page.goto('/gomoku/');

  await page.evaluate(() => {
    const cells = [
      [0, 0],
      [0, 4],
      [2, 2],
      [2, 6],
    ];
    let index = 0;

    window.GomokuAI.chooseMove = () => {
      const cell = cells[index] || [0, 0];
      index += 1;
      return { row: cell[0], col: cell[1] };
    };
  });

  for (let col = 3; col <= 7; col += 1) {
    await clickBoardCell(page, 7, col);
    if (col < 7) {
      await waitForPlayerTurn(page);
    }
  }

  await expect(page.locator('#status')).toHaveText('你赢了！');
  await expect(page.locator('#move-count')).toHaveText('9 手');

  await page.locator('#undo-btn').click();
  await expect(page.locator('#status')).toHaveText('轮到你了');
  await expect(page.locator('#move-count')).toHaveText('8 手');
});

test('大肥鱼抱子跑到目标交叉点，白子在触盘后生效，重开取消途中落子', async ({page}) => {
  await page.goto('/gomoku/');
  await page.evaluate(async () => {
    const img = new Image();
    img.src = 'assets/run.webp';
    await img.decode();
    window.GomokuAI.chooseMove = () => ({row:0,col:14});
    const runner = document.querySelector('#runner');
    const frames = window.framesSeen = new Set();
    const observer = new MutationObserver(() => {
      frames.add(runner.dataset.frame);
      if (runner.dataset.frame === '10') {
        const {left,top,width} = runner.getBoundingClientRect();
        const rect = document.querySelector('#board').getBoundingClientRect();
        window.contact = {
          count:document.querySelector('#move-count').textContent,
          dx:left+width*.75-rect.left-rect.width*.925,
          dy:top+width*.88-rect.top-rect.width*.075,
        };
      }
    });
    observer.observe(runner,{attributes:true,attributeFilter:['data-frame']});
  });
  await clickBoardCell(page,7,7);
  await expect(page.locator('#runner')).toBeVisible();
  await expect(page.locator('#undo-btn')).toBeDisabled();
  await waitForPlayerTurn(page);
  await expect(page.locator('#move-count')).toHaveText('2 手');
  const {contact,frames} = await page.evaluate(()=>({contact:window.contact,frames:window.framesSeen.size}));
  expect(frames).toBeGreaterThan(4);
  expect(contact.count).toBe('1 手');
  expect(Math.abs(contact.dx)).toBeLessThan(1);
  expect(Math.abs(contact.dy)).toBeLessThan(1);
  await expect(page.locator('#tips')).toContainText('O1');
  await expect(page.locator('#runner')).toBeHidden();
  await page.click('#restart-btn');
  await clickBoardCell(page,3,3);
  await expect(page.locator('#runner')).toBeVisible();
  await page.click('#restart-btn');
  await expect(page.locator('#runner')).toBeHidden();
  await page.waitForTimeout(1400);
  await expect(page.locator('#move-count')).toHaveText('0 手');
  await expect(page.locator('#portrait')).toBeVisible();
});

test('大肥鱼区分错过胜点、单点漏防、无法两头兼顾、正确防守与远离活三', async ({page}) => {
  await page.goto('/gomoku/');
  const reactions = await page.evaluate(() => {
    const AI = window.GomokuAI;
    function read(dark,light,[r,c],[y,x]) {
      const grid = AI.createBoard();
      for (const col of dark) grid[7][col] = AI.BLACK;
      for (const col of light) grid[7][col] = AI.WHITE;
      grid[r][c] = AI.BLACK;
      grid[y][x] = AI.WHITE;
      const original = JSON.stringify(grid);
      const event = window.GomokuWhale.readTurn(grid,{row:r,col:c},{row:y,col:x},12);
      if (JSON.stringify(grid)!==original) throw Error('对话修改了棋盘');
      return [event.kind,window.GomokuWhale.coord(event.point)];
    }
    return [
      read([3,4,6,7],[2],[0,0],[7,5]),
      read([2],[3,4,5,6],[0,0],[7,7]),
      read([],[3,4,5,6],[7,2],[7,7]),
      read([2],[3,4,5,6],[7,7],[4,5]),
      read([],[3,4],[0,0],[7,5]),
      read([],[3,4,5],[0,0],[7,6]),
    ];
  });
  expect(reactions).toEqual([
    ['missed','F8'],['ignored','H8'],['forced','H8'],['defend','H8'],['away','F8'],['fork','G8']
  ]);
});

test('手机端漏防时可反击、复盘和悔棋，减少动态效果时直接落子', async ({page}) => {
  await page.setViewportSize({width:320,height:680});
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.goto('/gomoku/');
  await page.evaluate(() => {
    let col = 3;
    window.GomokuAI.chooseMove = () => ({row:7,col:col++});
  });
  for (const [row,col] of [[7,2],[0,0],[0,2],[1,4],[2,6]]) {
    await clickBoardCell(page,row,col);
    await expect(page.locator('#runner')).toBeHidden();
    await expect(page.locator('#status')).not.toContainText('落子中');
  }
  await expect(page.locator('#status')).toHaveText('大肥鱼赢了');
  await expect(page.locator('#fish-speech')).toContainText('G3');
  await page.getByRole('button',{name:'别得意！'}).click();
  await page.getByRole('button',{name:'刚才那手？'}).click();
  await expect(page.locator('#fish-speech')).toContainText('堵住 H8');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(320);
  await page.click('#undo-btn');
  await expect(page.locator('#move-count')).toHaveText('8 手');
  await expect(page.locator('#fish-speech')).toContainText('退回去');
});

test('白棋落子后大肥鱼沿木边移动，气泡跟随且 225 个交叉点都在画布上', async ({page}) => {
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.goto('/gomoku/');
  await page.evaluate(() => {
    const moves = [[0,0],[14,14],[0,14],[14,0]];
    window.GomokuAI.chooseMove = () => {
      const [row,col] = moves.shift();
      return {row,col};
    };
  });
  async function bounds() {
    await expect(page.locator('#portrait')).toBeVisible();
    await expect(page.locator('#runner')).toBeHidden();
    const result = await page.evaluate(() => {
      const board = document.getElementById('board');
      const box = board.getBoundingClientRect();
      const pat = document.querySelector('#pat').getBoundingClientRect();
      const bubble = document.querySelector('.bubble').getBoundingClientRect();
      const group = document.querySelector('#companion').getBoundingClientRect();
      let clear = 0;
      const offset = n => box.width*(.075+n*.85/14);
      for(let r=0;r<15;r++) for(let c=0;c<15;c++) {
        if(document.elementFromPoint(box.x+offset(c),box.y+offset(r))===board) clear++;
      }
      return {
        clear, x:pat.x, y:pat.y, bx:bubble.x, by:bubble.y,
        outside:group.left>=box.right-.1 || group.bottom<=box.top+.1,
        visible:group.left>=0 && group.right<=innerWidth && group.top>=0,
      };
    });
    expect(result.clear).toBe(225);
    expect(result.outside && result.visible).toBe(true);
    return result;
  }
  await page.setViewportSize({width:1200,height:840});
  await clickBoardCell(page,7,7);
  await waitForPlayerTurn(page);
  const top = await bounds();
  await clickBoardCell(page,6,4);
  await waitForPlayerTurn(page);
  const bottom = await bounds();
  expect(bottom.y-top.y).toBeGreaterThan(160);
  expect(bottom.by-top.by).toBeGreaterThan(160);
  await page.setViewportSize({width:320,height:720});
  const right = await bounds();
  await clickBoardCell(page,7,3);
  await waitForPlayerTurn(page);
  await clickBoardCell(page,9,9);
  await waitForPlayerTurn(page);
  const left = await bounds();
  expect(right.x-left.x).toBeGreaterThan(120);
  expect(left.bx-right.bx).toBeGreaterThan(30);
  await page.click('#undo-btn');
  expect((await bounds()).x).toBeCloseTo(right.x,0);
  await page.click('#pat');
  await expect(page.locator('#fish-speech')).toContainText('再摸一下');
});
