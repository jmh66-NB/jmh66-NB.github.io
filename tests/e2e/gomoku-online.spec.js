const { test, expect } = require('@playwright/test');
const game = 'http://127.0.0.1:8140/gomoku/';

async function play(page, row, col) {
  const board = page.locator('#board');
  await expect(board).toHaveClass(/can-play/);
  const { width } = await board.boundingBox();
  const point = n => width * (0.075 + n * 0.85 / 14);
  await board.click({ position: { x: point(col), y: point(row) } });
}

test('人机模式保留思考中的对局、悔棋和重开', async ({ page }) => {
  await page.goto(game);
  await page.selectOption('#mode-select', 'normal');
  await play(page, 7, 7);
  await expect(page.locator('#runner')).toBeVisible();
  await page.click('#online-mode');
  await expect(page.locator('#runner')).toBeHidden();
  await expect(page.locator('#fish-card')).toBeHidden();
  await expect(page.locator('#lobby')).toBeVisible();
  await page.click('#local-mode');
  await expect(page.locator('#move-count')).toHaveText('2 手');
  await page.click('#undo-btn');
  await expect(page.locator('#move-count')).toHaveText('0 手');
  await play(page, 8, 7);
  await page.click('#restart-btn');
  await expect(page.locator('#move-count')).toHaveText('0 手');
});

test('两端邀请、满房、刷新、胜负、换色再战及认输', async ({ browser, page }) => {
  test.setTimeout(65000);
  const guest = await browser.newPage({ viewport: { width: 360, height: 740 } });
  const third = await browser.newPage();
  try {
    await page.goto(game);
    await page.click('#online-mode');
    await page.click('#create-room');
    await expect(page.locator('#room-code')).toHaveText(/^房间 [1-9]\d{5}$/);
    const url = page.url();
    const code = new URL(url).searchParams.get('room');
    await expect(page.locator('#board')).not.toHaveClass(/can-play/);
    await guest.goto(url);
    await expect(guest.locator('#code')).toHaveValue(code);
    await guest.click('#join-room');
    await expect(guest.locator('#my-color')).toHaveText('你执白');
    await expect(guest.locator('#board')).not.toHaveClass(/can-play/);
    await expect(guest.locator('#ai-controls')).toBeHidden();
    expect(await guest.evaluate(() => document.documentElement.scrollWidth)).toBe(360);

    await third.goto(game);
    await third.click('#online-mode');
    await third.fill('#code', code);
    await third.click('#join-room');
    await expect(third.locator('#lobby-note')).toContainText('房间已满');
    await play(page, 7, 3);
    await expect(guest.locator('#move-count')).toHaveText('1 手');
    await guest.reload();
    await expect(guest.locator('#move-count')).toHaveText('1 手');
    for (let i = 1; i < 9; i++) {
      await play(i % 2 ? guest : page, 7 + i % 2, 3 + Math.floor(i / 2));
    }
    await expect(page.locator('#status')).toHaveText('你赢了！');
    await expect(guest.locator('#status')).toHaveText('对方获胜');
    await guest.click('#room-action');
    await expect(page.locator('#room-action')).toHaveText('同意再战');
    await page.click('#room-action');
    await expect(guest.locator('#my-color')).toHaveText('你执黑');
    await expect(page.locator('#move-count')).toHaveText('0 手');
    await play(guest, 5, 5);
    await expect(page.locator('#move-count')).toHaveText('1 手');
    page.once('dialog', dialog => dialog.accept());
    await page.click('#room-action');
    await expect(guest.locator('#status')).toHaveText('你赢了！');
    guest.once('dialog', dialog => dialog.accept());
    await guest.click('#leave-room');
    await expect(guest.locator('#lobby')).toBeVisible();
    await expect(page.locator('#lobby')).toBeVisible();
  } finally {
    await guest.close();
    await third.close();
  }
});

test('断网时禁止落子，恢复后同步并处理对方离开', async ({ page, browser }) => {
  const guest = await browser.newPage();
  try {
    await page.goto(game);
    await page.click('#online-mode');
    await page.click('#create-room');
    await expect(page.locator('#room-code')).toBeVisible();
    await guest.goto(game);
    await guest.click('#online-mode');
    await guest.fill('#code', new URL(page.url()).searchParams.get('room'));
    await guest.click('#join-room');
    await expect(guest.locator('#status')).toHaveText('等待对方落子');
    await guest.context().setOffline(true);
    await expect(guest.locator('#status')).toHaveText('正在重连');
    await play(page, 7, 7);
    await expect(page.locator('#move-count')).toHaveText('1 手');
    await expect(guest.locator('#board')).not.toHaveClass(/can-play/);
    await guest.context().setOffline(false);
    await expect(guest.locator('#move-count')).toHaveText('1 手');
    await play(guest, 8, 8);
    await expect(page.locator('#move-count')).toHaveText('2 手');
    page.once('dialog', dialog => dialog.accept());
    await page.click('#local-mode');
    await expect(page.locator('#ai-controls')).toBeVisible();
    await expect(guest.locator('#tips')).toContainText('对方已离开');
    await expect(guest.locator('#room-action')).toBeHidden();
  } finally {
    await guest.close();
  }
});
