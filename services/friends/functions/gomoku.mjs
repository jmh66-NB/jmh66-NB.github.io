import {getStore} from '@netlify/blobs';
import { createGomokuEngine } from '../lib/gomoku-engine.mjs';

// 好友房独立部署，只能内联一份最小的棋盘规则（建棋盘 / 越界 / 连五判定）。
// 不得在此加入 AI 评分选点逻辑；规则一致性由 test.mjs 对照 site/gomoku/js/ai.js 校验。
const rules = (() => {
  const SIZE = 15;
  const EMPTY = 0;
  const BLACK = 1;
  const WHITE = 2;
  const DRAW = 3;

  const DIRECTIONS = [
    [1, 0],
    [0, 1],
    [1, 1],
    [1, -1],
  ];

  function createBoard() {
    return Array.from({ length: SIZE }, function () {
      return new Array(SIZE).fill(EMPTY);
    });
  }

  function inBounds(row, col) {
    return row >= 0 && row < SIZE && col >= 0 && col < SIZE;
  }

  function getWinningLine(board, row, col, player) {
    for (const direction of DIRECTIONS) {
      const dr = direction[0];
      const dc = direction[1];
      const back = [];
      const forward = [];

      for (let step = 1; ; step += 1) {
        const rr = row - dr * step;
        const cc = col - dc * step;
        if (!inBounds(rr, cc) || board[rr][cc] !== player) {
          break;
        }
        back.unshift([rr, cc]);
      }

      for (let step = 1; ; step += 1) {
        const rr = row + dr * step;
        const cc = col + dc * step;
        if (!inBounds(rr, cc) || board[rr][cc] !== player) {
          break;
        }
        forward.push([rr, cc]);
      }

      if (back.length + 1 + forward.length >= 5) {
        return back.concat([[row, col]], forward);
      }
    }

    return null;
  }

  return {
    SIZE: SIZE,
    EMPTY: EMPTY,
    BLACK: BLACK,
    WHITE: WHITE,
    DRAW: DRAW,
    createBoard: createBoard,
    inBounds: inBounds,
    getWinningLine: getWinningLine,
  };
})();

class ApiError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}
function getBearerToken(request) {
  return request.headers.get('X-Gomoku-Seat');
}
async function hashToken(text) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, '0')).join('');
}
function randomInt(min, max) {
  const range = max - min;
  const limit = Math.floor(4294967296 / range) * range;
  const a = new Uint32Array(1);
  do { crypto.getRandomValues(a); } while (a[0] >= limit);
  return min + (a[0] % range);
}
function jsonResponse(body, status) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}
async function readJson(request) {
  if (Number(request.headers.get('content-length')) > 2048) {
    throw new ApiError(413, 'SIZE', '请求过大');
  }
  const text = await request.text();
  let data;
  if (text.length <= 2048) {
    try { data = JSON.parse(text); } catch {}
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new ApiError(400, 'JSON', '请求格式错误');
  }
  return data;
}

const { gomoku } = createGomokuEngine({
  rules,
  ApiError,
  getBearerToken,
  hashToken,
  readJson,
  randomInt,
  jsonResponse,
});

export { rules };

// Version comparisons and strong reads prevent lost moves across parallel functions.
export function storeFor(db) {
  let etag;
  const read = key => db.getWithMetadata(key,{type:'json'});
  return {
    async prepare(creator,now) {
      const key='rate/'+creator;
      const last=await read(key);
      const hits=(last?.data ?? []).filter(t=>t>now-60000);
      if(hits.length>=20) throw new ApiError(429,'LIMIT','建房过于频繁，请稍后再试');
      const result=await db.setJSON(key,[...hits,now],last?{onlyIfMatch:last.etag}:{onlyIfNew:true});
      if(!result.modified) throw new ApiError(429,'LIMIT','建房过于频繁，请稍后再试');
    },
    async create(room,creator,now,expires) {
      const key='rooms/'+room.code;
      const previous=await read(key);
      if(previous && previous.data.expires>now) return false;
      const result=await db.setJSON(key,{room,expires},previous?{onlyIfMatch:previous.etag}:{onlyIfNew:true});
      return result.modified;
    },
    async read(code,now) {
      const result=await read('rooms/'+code);
      if(!result || result.data.expires<=now) return null;
      etag=result.etag;
      return result.data.room;
    },
    async save(room,now,expires) {
      if(!etag) throw new Error('Missing revision');
      const value=room.closed ? {room:{closed:true},expires:now+60000} : {room,expires};
      const result=await db.setJSON('rooms/'+room.code,value,{onlyIfMatch:etag});
      return result.modified;
    }
  };
}
export async function respond(request,store,ip){
  if(request.method!=='POST')return new Response(null,{status:405});
  try {return await gomoku(request,store,ip);}
  catch(error) {
    if(error instanceof ApiError) return jsonResponse({error:{code:error.code,message:error.message}},error.status);
    console.error('Storage error',error.name,error.status);
    return jsonResponse({error:{code:'STORAGE',message:'暂时无法连接房间，请稍后再试。'}},503);
  }
}
export default async function handler(req,context){
  const cors={
    'Access-Control-Allow-Origin':'https://jmh66-nb.github.io',
    'Access-Control-Allow-Headers':'Content-Type, X-Gomoku-Seat',
    'Access-Control-Allow-Methods':'POST, OPTIONS',
    'Access-Control-Max-Age':'3600'
  };
  if(req.method==='OPTIONS')return new Response(null,{status:204,headers:cors});
  const db=getStore({name:'gomoku-v1',consistency:'strong'});
  const result=await respond(req,storeFor(db),context.ip||'unknown');
  for(const [name,value] of Object.entries(cors))result.headers.set(name,value);
  return result;
}
export const config={path:'/api/gomoku'};
