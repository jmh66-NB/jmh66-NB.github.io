import {getStore} from '@netlify/blobs';
import {createHash} from 'node:crypto';
import {JIMIHUA_POINTS as points} from '../lib/arcade-points.mjs';
const boards = {
  eatkun: [1, 1000],
  'xixi:3': [1,86400000], 'xixi:4': [1,86400000], 'xixi:5': [1,86400000],
  'xixi:daily': [1,86400000],
  'starfall:normal': [1, 1000], 'starfall:hard': [1, 1000], 'starfall:extreme': [1, 1000],
  'gomoku:easy': [5,113], 'gomoku:normal': [5,113], 'gomoku:online': [5,113],
};
const digest = value => createHash('sha256').update(value).digest('hex');
const headers = {
  'Access-Control-Allow-Origin': 'https://jmh66-nb.github.io',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Cache-Control': 'no-store',
};
const json = (body, status=200) => Response.json(body,{status,headers});
const fail = (status,message) => json({error:message},status);
const day = () => new Date(Date.now()+8*3600000).toISOString().slice(0,10);
const metric = key => key.startsWith('gomoku:') ? 'moves' : key.startsWith('xixi:') ? 'time' : 'score';
const current = (data,board) => board==='xixi:daily' && data.xixiDay!==day() ? [] : data[board]||[];
const cmp = key => metric(key)==='score' ? -1 : 1;
const key = 'arcade/v1/boards';
const read = db => db.getWithMetadata(key,{type:'json'});
function present(data) {
  const entries = {}, totals = new Map();
  for(const boardKey of Object.keys(boards)){
    const list=current(data,boardKey).map(({id,value},i)=>{
      const displayName='星客 '+id.slice(0,6).toUpperCase();
      const userId='device-'+id;
      const player=totals.get(id)||{userId,displayName,totalPoints:0,boardCount:0};
      player.totalPoints+=points[i];player.boardCount++;
      totals.set(id,player);
      return {rank:i+1,userId,displayName,value,jimihuaPoints:points[i]};
    });
    entries[boardKey]={boardKey,metric:metric(boardKey),entries:list};
  }
  return {boards:entries,totals:[...totals.values()]};
}

export async function respond(req,db) {
  if(req.method==='OPTIONS')return new Response(null,{status:204,headers});
  if(req.method==='GET')return json(present((await read(db))?.data||{}));
  if(req.method!=='POST')return fail(405,'请求方式无效');
  if(!req.headers.get('content-type')?.startsWith('application/json'))return fail(415,'请使用 JSON');
  const raw=await req.text();
  if(raw.length>1024)return fail(413,'内容过长');
  let body;
  try { body=JSON.parse(raw); } catch { return fail(400,'格式错误'); }
  const {boardKey,player,code,round,seat}=body||{};
  if(!Object.hasOwn(boards,boardKey)||typeof boardKey!=='string'||typeof player!=='string'||!/^[a-f0-9]{64}$/.test(player))return fail(400,'无效榜单或身份');
  let value=body.value;
  let match;
  if(boardKey==='gomoku:online'){
    if(!/^[1-9][0-9]{5}$/.test(code)||!/^[a-f0-9]{64}$/.test(seat))return fail(400,'房间信息无效');
    const result=await db.get('rooms/'+code,{type:'json'});
    const room=result?.room;
    if(!room||room.closed||result.expires<=Date.now()||room.reason!=='five'||room.round!==round||
        room.seats[room.winner-1]!==digest('gomoku:'+seat))return fail(403,'未能核实连五获胜记录');
    value=room.moves.filter(m=>m.player===room.winner).length;
    match=digest(code+':'+round+':'+seat);
  }
  const [min,max]=boards[boardKey];
  if(!Number.isInteger(value)||value<min||value>max)return fail(400,'成绩超出范围');
  const id=digest('arcade:'+player).slice(0,24);
  // 各排行榜和总榜用同一份快照，跨日后只重置每日挑战。
  for(let attempt=0;attempt<6;attempt++){
    const previous=await read(db);
    const data=previous?.data||{};
    if(boardKey==='xixi:daily' && body.day!==day())return fail(400,'挑战日期已变更');
    const list=current(data,boardKey);
    const same=list.find(e=>e.id===id);
    if(match&&list.some(e=>e.match===match&&e.id!==id))return fail(409,'对局已记录');
    const better=!same||cmp(boardKey)*(value-same.value)<0;
    const next=better ? [...list.filter(e=>e.id!==id),{id,value,match}].sort((a,b)=>cmp(boardKey)*(a.value-b.value)).slice(0,10) : list;
    const index=next.findIndex(e=>e.id===id);
    const receipt={displayName:'星客 '+id.slice(0,6).toUpperCase(),rank:index<0?null:index+1,value,jimihuaPoints:points[index]||0};
    if(!better||index<0)return json(receipt);
    data[boardKey]=next;
    if(boardKey==='xixi:daily')data.xixiDay=body.day;
    const saved=await db.setJSON(key,data,previous?{onlyIfMatch:previous.etag}:{onlyIfNew:true});
    if(saved.modified)return json(receipt);
  }
  return fail(409,'榜单繁忙，请稍后再试');
}
export default async function handler(req) {
  try {
    return await respond(req,getStore({name:'gomoku-v1',consistency:'strong'}));
  } catch {return fail(503,'榜单暂时不可用');}
}
export const config={path:'/api/arcade'};
