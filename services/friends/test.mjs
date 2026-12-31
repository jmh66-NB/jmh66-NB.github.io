import {respond as rank} from './functions/arcade.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { mkdtemp, rm } from 'node:fs/promises';
import { BlobsServer } from '@netlify/blobs/server';
import { getStore } from '@netlify/blobs';
import { respond, storeFor, rules as inlineRules } from './functions/gomoku.mjs';
import aiRules from '../../site/gomoku/js/ai.js';

test('内联棋盘规则与 site/gomoku/js/ai.js 判定一致', () => {
  assert.deepEqual(inlineRules.createBoard(), aiRules.createBoard());
  for (const [row, col] of [[0, 0], [0, 14], [14, 0], [14, 14], [-1, 0], [0, 15], [15, 15]]) {
    assert.equal(inlineRules.inBounds(row, col), aiRules.inBounds(row, col));
  }
  const patterns = [
    Array.from({ length: 5 }, (_, i) => [7, 5 + i]), // 横向连五
    Array.from({ length: 5 }, (_, i) => [5 + i, 9]), // 纵向连五
    Array.from({ length: 5 }, (_, i) => [3 + i, 3 + i]), // 主对角线
    Array.from({ length: 5 }, (_, i) => [3 + i, 11 - i]), // 反对角线
    [[0, 0], [1, 1], [2, 2], [3, 3]], // 四连不算赢
  ];
  for (const stones of patterns) {
    const boards = [inlineRules.createBoard(), aiRules.createBoard()];
    for (const board of boards) for (const [row, col] of stones) board[row][col] = inlineRules.BLACK;
    for (const [row, col] of stones) {
      assert.deepEqual(
        inlineRules.getWinningLine(boards[0], row, col, inlineRules.BLACK),
        aiRules.getWinningLine(boards[1], row, col, aiRules.BLACK)
      );
    }
  }
});

test('Netlify 本地存储 · 入房、回合验证、并发版本保护、判胜和再战', async t => {
  const token = randomBytes(32).toString('hex');
  const directory = await mkdtemp(join(tmpdir(),'gomoku-blobs-'));
  const server = new BlobsServer({directory,token});
  const {port} = await server.start();
  t.after(async () => {
    await server.stop();
    await rm(directory,{recursive:true,force:true});
  });
  const url='http://127.0.0.1:'+port;
  const db=getStore({name:'gomoku-v1',siteID:'test',token,edgeURL:url,uncachedEdgeURL:url,apiURL:url,consistency:'strong'});
  const seats=Array.from({length:3},()=>randomBytes(32).toString('hex'));
  let code,version;
  async function act(player,action,params={},expected=200){
    const req=new Request('https://example.test/api/gomoku',{method:'POST',headers:{'X-Gomoku-Seat':seats[player]},body:JSON.stringify({action,code,version,...params})});
    const resp=await respond(req,storeFor(db),'local');
    const json=await resp.json();
    assert.equal(resp.status,expected,JSON.stringify(json));
    if(resp.ok){code=json.code;version=json.version}
    return json;
  }
  assert.equal((await act(0,'create',{},201)).color,1);
  const stale=storeFor(db);
  const old=await stale.read(code,Date.now());
  assert.equal((await act(1,'join')).color,2);
  assert.equal(await stale.save(old,Date.now(),Date.now()+1e4),false);
  await act(2,'join',{},409);
  await act(2,'state',{},403);
  await act(1,'move',{row:5,col:4},409);
  for(let i=0;i<9;i++) await act(i%2,'move',{row:5+i%2,col:4+(i>>1)});
  assert.equal((await act(1,'state')).winner,1);
  const submit=async data=>rank(new Request('https://example.test/api/arcade',{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)
  }),db);
  const get=async()=> (await rank(new Request('https://example.test/api/arcade'),db)).json();
  const win={boardKey:'gomoku:online',player:token,code,round:1,seat:seats[0],value:1};
  assert.equal((await submit({...win,seat:seats[1]})).status,403);
  assert.equal((await submit({...win,round:2})).status,403);
  assert.equal((await (await submit(win)).json()).value,5);
  await submit(win);
  assert.equal((await submit({...win,player:seats[2]})).status,409);
  for(const name of ['starfall:normal','starfall:hard','starfall:extreme','eatkun','gomoku:easy','gomoku:normal']){
    for(const value of [11,22,10])assert.equal((await submit({player:token,boardKey:name,value})).status,200);
  }
  const all=await get();
  assert.equal(all.totals[0].totalPoints,700);
  assert.equal(all.boards['gomoku:normal'].entries[0].value,10);
  assert.equal(all.boards['starfall:hard'].entries[0].value,22);
  assert(!JSON.stringify(all).includes(token));
  const day=new Date(Date.now()+8*3600000).toISOString().slice(0,10);
  const daily={player:token,boardKey:'xixi:daily',value:25000,day};
  assert.equal((await submit({...daily,day:'2001-01-01'})).status,400);
  for(const boardKey of ['xixi:3','xixi:4','xixi:5','xixi:daily']){
    for(const value of [25000,17100,23000])assert.equal((await submit({...daily,boardKey,value})).status,200);
    const result=(await get()).boards[boardKey];
    assert.equal(result.metric,'time');
    assert.equal(result.entries[0].value,17100);
  }
  assert.equal((await submit({boardKey:'eatkun',player:token,value:-1})).status,400);
  assert.equal((await submit({boardKey:'toString',player:token,value:1})).status,400);
  for(let value=1;value<=12;value++)await submit({player:randomBytes(32).toString('hex'),boardKey:'eatkun',value});
  assert.equal((await get()).boards.eatkun.entries.length,10);
  await act(0,'again');
  assert.equal((await act(1,'again')).color,1);
  await act(0,'resign');
  await act(1,'close');
  await act(0,'state',{},404);
});
