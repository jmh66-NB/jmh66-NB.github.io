const {test,expect}=require('@playwright/test');

test('每个游戏的单项榜入口与星客总榜',async ({page})=>{
  const entry={userId:'device-12',displayName:'星客 123ABC',value:36,jimihuaPoints:100,rank:1};
  await page.route('**/api/arcade',r=>r.fulfill({json:{
    boards:{'starfall:hard':{metric:'score',entries:[entry]},'gomoku:easy':{metric:'moves',entries:[entry]}},
    totals:[{...entry,totalPoints:200,boardCount:2}]
  }}));
  await page.route('**/api/games/leaderboard*',r=>r.fulfill({json:{entries:[]}}));
  await page.goto('/');
  const cardCount=await page.locator('#game-grid a.card-link').count();
  expect(cardCount).toBeGreaterThanOrEqual(12);
  await expect(page.locator('.board-link')).toHaveCount(cardCount);
  await page.getByRole('link',{name:'星蚀领域排行榜'}).click();
  await expect(page.locator('#lb-board-table')).toContainText('36 击破');
  await expect(page.locator('#lb-total-table')).toContainText('200');
  await page.locator('[data-game="gomoku"]').click();
  await expect(page.locator('[data-board="gomoku:online"]')).toHaveCount(0);
  await page.locator('[data-board="gomoku:easy"]').click();
  await expect(page.locator('#lb-board-table')).toContainText('36 子');
});
test('星蚀领域可选角、出击、暂停，提前退出不提交成绩',async ({page})=>{
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto('/starfall/');
  await page.locator('[data-act="select"]:visible').click();
  await expect(page.locator('#roster .face')).toHaveCount(6);
  await page.locator('#play').click();
  await expect(page.locator('#time')).toBeVisible();
  await page.locator('[data-act="pause"]').click();
  await page.locator('[data-act="leave"]').click();
  await expect(page.locator('#rank-note')).toContainText('不计榜');
  await expect(page.locator('#panel a')).toHaveAttribute('href',/starfall:hard/);
  expect(errors).toEqual([]);
});
test('新榜使用独立编号且不会发出账号令牌',async ({page})=>{
  await page.route('**/js/config.js',r=>r.fulfill({contentType:'text/javascript',body:"window.WEATHER_CONFIG={arcadeBase:'/local'}"}));
  const scores=[];
  await page.route('**/local/arcade',r=>{
    scores.push(r.request().postDataJSON());
    return r.fulfill({json:{rank:1,displayName:'星客 ABC123'}});
  });
  await page.goto('/eatkun/');
  await page.evaluate(()=>localStorage.setItem('weather-app:session',JSON.stringify({token:'test-account-token'})));
  await page.click('#ready-btn');
  await page.keyboard.press(String(await page.evaluate(()=>_gameBBList[0].cell+1)));
  await page.evaluate(()=>{_gameTimeNum=1});
  await expect(page.locator('#rank-note')).toContainText('第 1 名');
  expect(scores).toHaveLength(1);
  expect(scores[0]).toMatchObject({boardKey:'eatkun',value:1,player:expect.stringMatching(/^[a-f0-9]{64}$/)});
  expect(JSON.stringify(scores)).not.toContain('test-account-token');
});
