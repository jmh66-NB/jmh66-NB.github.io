const {test,expect}=require('@playwright/test');
const puzzle=require('../../site/xixi/js/puzzle');

test('大肥鱼：三种棋盘随机开局，规划出的路径逐步合法并可完成',()=>{
  for(const n of [3,4,5]){
    for(let seed=0;seed<35;seed++){
      const a=puzzle.shuffle(n,seed);
      if(puzzle.solved(a)) throw Error('已还原开局');
      const plan=puzzle.plan(a);
      expect(plan.every(v=>puzzle.slide(a,v))).toBe(true);
      expect(a).toEqual(puzzle.goal(n));
    }
  }
});

async function local(page){
  const records=[];
  await page.route('**/js/config.js',route=>route.fulfill({contentType:'text/javascript',body:"window.WEATHER_CONFIG={arcadeBase:'/test'}"}));
  await page.route('**/test/arcade',r=>{
    records.push(r.request().postDataJSON());
    return r.fulfill({json:{displayName:'星客 TEST',rank:1}});
  });
  return records;
}
async function state(page){
  return page.evaluate(()=>JSON.parse(sessionStorage.getItem('xixi.round.v1')));
}
async function solve(page){
  const {a}=await state(page);
  const path=puzzle.plan(a);
  await page.evaluate(moves=>{
    for (const v of moves) document.getElementById('tile'+v).click();
  },path);
  await expect(page.locator('#again')).toBeVisible();
}
test('经典模式鼠标、方向键、存档恢复、暂停、独立上榜与求助隔离',async({page})=>{
  const records=await local(page);
  await page.goto('/xixi/');
  await page.selectOption('#size','3');
  const {a}=await state(page);
  const hole=a.indexOf(0);
  const i=puzzle.neighbours(hole,3)[0];
  await page.click('#tile'+a[i]);
  await expect(page.locator('#steps')).toHaveText('1');
  const back={1:'ArrowRight','-1':'ArrowLeft',3:'ArrowDown','-3':'ArrowUp'};
  await page.keyboard.press(back[i-hole]);
  expect((await state(page)).a).toEqual(a);
  await page.keyboard.press('Space');
  await expect(page.locator('#board')).toBeHidden();
  await page.keyboard.press('Space');
  await page.reload();
  await expect(page.locator('#title')).toHaveText('休息一下');
  await page.click('[data-close]');
  await expect(page.locator('#steps')).toHaveText('2');
  await solve(page);
  await expect(page.locator('#rank-note')).toContainText('星客 TEST');
  expect(records).toHaveLength(1);
  expect(records[0].boardKey).toBe('xixi:3');
  await page.click('#again');
  await page.click('#hint');
  await page.click('#ask');
  await expect(page.locator('.suggest')).toHaveCount(1);
  await page.click('.suggest');
  await expect(page.locator('#steps')).toHaveText('1');
  await solve(page);
  await expect(page.locator('#rank-note')).toContainText('练习');
  expect(records).toHaveLength(1);
});
test('每日挑战同题、每日奖励仅领一次，日期随成绩提交',async({page})=>{
  const records=await local(page);
  await page.goto('/xixi/?mode=daily');
  const {day,a}=await state(page);
  expect(a).toEqual(puzzle.shuffle(4,Number(day.replaceAll('-',''))));
  await solve(page);
  await expect(page.locator('#food')).toHaveText('2');
  await expect(page.locator('#rank-note')).toContainText('星客 TEST');
  expect(records[0]).toMatchObject({boardKey:'xixi:daily',day});
  await page.click('#again');
  expect((await state(page)).a).toEqual(a);
  await solve(page);
  await expect(page.locator('#content')).toContainText('今日奖励已领取');
  await expect(page.locator('#food')).toHaveText('2');
});
test('立绘拼图、图鉴、喂食、互动彩蛋与冬装跨刷新保存',async({page})=>{
  const records=await local(page);
  await page.goto('/xixi/');
  await page.click('[data-mode=picture]');
  await expect(page.locator('[data-pic="3"]')).toBeDisabled();
  await page.click('[data-pic="1"]');
  await expect(page.locator('#board.picture .tile em')).toHaveCount(15);
  await solve(page);
  await expect(page.locator('#rank-note')).toContainText('鲸落之光');
  expect(records).toHaveLength(0);
  await page.click('[data-close]');
  await page.click('#book');
  await expect(page.locator('[data-pic="1"]')).toContainText('已收藏');
  await page.click('.close');
  await page.evaluate(()=>{
    const k='xixi.companion.v1';
    const profile=JSON.parse(localStorage.getItem(k));
    localStorage.setItem(k,JSON.stringify({...profile,xp:32}));
  });
  await page.reload();
  await page.click('#feed');
  await expect(page.locator('#food')).toHaveText('1');
  await page.click('#change');
  await expect(page.locator('#sprite')).toHaveClass(/snow/);
  await page.click('#tail');
  await expect(page.locator('#sprite')).toHaveAttribute('data-action','splash');
  await page.click('#cheek');
  await expect(page.locator('#sprite')).toHaveAttribute('data-action','pout');
  for(let i=0;i<10;i++)await page.click('#pat');
  await expect(page.locator('#sprite')).toHaveAttribute('data-action','armor');
  await page.reload();
  await expect(page.locator('#sprite')).toHaveClass(/snow/);
  await expect(page.locator('#food')).toHaveText('1');
});
test('大肥鱼触控滑动与横竖屏布局',async({browser})=>{
  const p=await browser.newPage({hasTouch:true,viewport:{width:375,height:812}});
  await p.goto('/xixi/');
  const {a}=await state(p);
  const i=puzzle.neighbours(a.indexOf(0),4)[0];
  const start=await p.locator('#tile'+a[i]).boundingBox();
  const target=await p.locator('#blank').boundingBox();
  const cdp=await p.context().newCDPSession(p);
  for(const [type,box] of [['touchStart',start],['touchMove',target],['touchEnd',null]]){
    const touchPoints=box?[{x:box.x+box.width/2,y:box.y+box.height/2}]:[];
    await cdp.send('Input.dispatchTouchEvent',{type,touchPoints});
  }
  await expect(p.locator('#steps')).toHaveText('1');
  for(const [width,height] of [[320,640],[375,667],[568,320],[667,375],[844,390],[1280,720],[1366,768]]){
    await p.setViewportSize({width,height});
    expect(await p.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    const rect=await p.locator('#pause').boundingBox();
    expect(rect.y+rect.height).toBeLessThanOrEqual(height);
  }
  await p.close();
});

test('从游戏厅进入大肥鱼的星客用时榜，选择每日挑战后回到同一模式',async({page})=>{
  await page.route('**/api/arcade',r=>r.fulfill({json:{
    boards:{'xixi:4':{metric:'time',entries:[{rank:1,value:20140,displayName:'星客 TEST',jimihuaPoints:100}]},
      'xixi:daily':{metric:'time',entries:[]}},totals:[],
  }}));
  await page.route('**/api/games/leaderboard*',r=>r.fulfill({json:{entries:[]}}));
  await page.goto('/');
  await page.getByRole('link',{name:'大肥鱼数字华容道排行榜'}).click();
  await expect(page.locator('#lb-board-table')).toContainText('20.14 秒');
  await page.click('[data-board="xixi:daily"]');
  await page.click('#play');
  await expect(page.locator('[data-mode=daily]')).toHaveAttribute('aria-pressed','true');
});
