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
  await expect(page.locator('.fish-svg')).toHaveAttribute('src', 'assets/whale-girl.svg');
  await expect
    .poll(async () => page.locator('.fish-svg').evaluate((image) => image.naturalWidth))
    .toBeGreaterThan(0);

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
