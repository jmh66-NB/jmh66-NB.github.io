import {getStore} from '@netlify/blobs';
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

  // 以落点为中心、长度为 9 的直线棋型评分。
  // 1 = 己方，0 = 空位，2 = 对方或边界。
  const PATTERN_RULES = [
    { re: /11111/, score: 10000000 },
    { re: /011110/, score: 1000000 },
    { re: /011112|211110|11110|01111|10111|11011|11101/, score: 100000 },
    { re: /001110|011100|010110|011010/, score: 20000 },
    { re: /211100|001112|211010|010112|210110|011012/, score: 2000 },
    { re: /001100|011000|000110|010100|001010|010010/, score: 300 },
    { re: /211000|000112|210100|001012|210010|010012/, score: 30 },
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

  function isWinningMove(board, row, col, player) {
    if (!inBounds(row, col) || board[row][col] !== EMPTY) {
      return false;
    }

    board[row][col] = player;
    try {
      return Boolean(getWinningLine(board, row, col, player));
    } finally {
      board[row][col] = EMPTY;
    }
  }

  function isBoardFull(board) {
    for (let row = 0; row < SIZE; row += 1) {
      for (let col = 0; col < SIZE; col += 1) {
        if (board[row][col] === EMPTY) {
          return false;
        }
      }
    }
    return true;
  }

  function hasStones(board) {
    for (let row = 0; row < SIZE; row += 1) {
      for (let col = 0; col < SIZE; col += 1) {
        if (board[row][col] !== EMPTY) {
          return true;
        }
      }
    }
    return false;
  }

  function getCandidateMoves(board) {
    if (!hasStones(board)) {
      const center = Math.floor(SIZE / 2);
      return [[center, center]];
    }

    const moves = [];
    for (let row = 0; row < SIZE; row += 1) {
      for (let col = 0; col < SIZE; col += 1) {
        if (board[row][col] !== EMPTY) {
          continue;
        }

        let nearby = false;
        for (let dr = -2; dr <= 2 && !nearby; dr += 1) {
          for (let dc = -2; dc <= 2; dc += 1) {
            if (dr === 0 && dc === 0) {
              continue;
            }
            const rr = row + dr;
            const cc = col + dc;
            if (inBounds(rr, cc) && board[rr][cc] !== EMPTY) {
              nearby = true;
              break;
            }
          }
        }

        if (nearby) {
          moves.push([row, col]);
        }
      }
    }
    return moves;
  }

  function buildLine(board, row, col, player, dr, dc) {
    let line = '';
    for (let step = -4; step <= 4; step += 1) {
      if (step === 0) {
        line += '1';
        continue;
      }
      const rr = row + dr * step;
      const cc = col + dc * step;
      if (!inBounds(rr, cc)) {
        line += '2';
        continue;
      }
      const value = board[rr][cc];
      if (value === EMPTY) {
        line += '0';
      } else if (value === player) {
        line += '1';
      } else {
        line += '2';
      }
    }
    return line;
  }

  function evaluatePoint(board, row, col, player) {
    if (board[row][col] !== EMPTY) {
      return -1;
    }

    let total = 0;
    for (const direction of DIRECTIONS) {
      const line = buildLine(board, row, col, player, direction[0], direction[1]);
      for (const rule of PATTERN_RULES) {
        if (rule.re.test(line)) {
          total += rule.score;
          break;
        }
      }
    }
    return total;
  }

  function scoreCandidate(board, row, col, aiPlayer, humanPlayer, defenseWeight) {
    const attack = evaluatePoint(board, row, col, aiPlayer);
    const defense = evaluatePoint(board, row, col, humanPlayer);
    const center = Math.floor(SIZE / 2);
    const centrality = 14 - Math.abs(row - center) - Math.abs(col - center);
    return attack + defense * defenseWeight + centrality * 0.2;
  }

  function pickBestFromBlocks(board, blocks, humanPlayer) {
    let best = blocks[0];
    let bestScore = -Infinity;
    for (const move of blocks) {
      const score = evaluatePoint(board, move[0], move[1], humanPlayer);
      if (score > bestScore) {
        best = move;
        bestScore = score;
      }
    }
    return { row: best[0], col: best[1] };
  }

  function chooseMove(board, aiPlayer, humanPlayer, mode) {
    const isNormal = mode === 'normal';
    const candidates = getCandidateMoves(board);

    if (candidates.length === 0) {
      return null;
    }
    if (candidates.length === 1) {
      return { row: candidates[0][0], col: candidates[0][1] };
    }

    // 能直接连五时先连五。
    for (const move of candidates) {
      if (isWinningMove(board, move[0], move[1], aiPlayer)) {
        return { row: move[0], col: move[1] };
      }
    }

    // 对手下一步能连五时必须堵。
    const blocks = candidates.filter(function (move) {
      return isWinningMove(board, move[0], move[1], humanPlayer);
    });
    if (blocks.length > 0) {
      const bestBlock = pickBestFromBlocks(board, blocks, humanPlayer);
      return bestBlock;
    }

    const defenseWeight = isNormal ? 0.92 : 0.65;
    const scored = candidates.map(function (move) {
      return {
        row: move[0],
        col: move[1],
        score: scoreCandidate(board, move[0], move[1], aiPlayer, humanPlayer, defenseWeight),
      };
    });

    scored.sort(function (a, b) {
      if (b.score !== a.score) {
        return b.score - a.score;
      }
      return a.row - b.row || a.col - b.col;
    });

    if (!isNormal) {
      // 简单模式会从几个不错的落点中随机挑一个，偶尔“放水”。
      const poolSize = Math.min(4, scored.length);
      const weights = [0.55, 0.25, 0.12, 0.08];
      let roll = Math.random();
      let chosen = scored[0];
      for (let index = 0; index < poolSize; index += 1) {
        roll -= weights[index];
        if (roll <= 0) {
          chosen = scored[index];
          break;
        }
      }
      return { row: chosen.row, col: chosen.col };
    }

    return { row: scored[0].row, col: scored[0].col };
  }

  return {
    SIZE: SIZE,
    EMPTY: EMPTY,
    BLACK: BLACK,
    WHITE: WHITE,
    DRAW: DRAW,
    DIRECTIONS: DIRECTIONS,
    createBoard: createBoard,
    inBounds: inBounds,
    getWinningLine: getWinningLine,
    isWinningMove: isWinningMove,
    isBoardFull: isBoardFull,
    getCandidateMoves: getCandidateMoves,
    evaluatePoint: evaluatePoint,
    chooseMove: chooseMove,
  };
})();
const { BLACK, WHITE, DRAW, SIZE } = rules;
const LIFETIME = 2 * 60 * 60 * 1000;
const conflict = () => new ApiError(409, 'STALE', '棋局有更新，正在同步');
const expired = () => new ApiError(404, 'NO_ROOM', '房间不存在或已过期，请重新建房');
const turn = room => room.moves.length % 2 ? WHITE : BLACK;

// Never send seat credentials, hashes or the creator's address to either player.
function view(room, identity) {
  const color = room.seats.indexOf(identity) + 1;
  const { code, version, round, moves, winner, reason, again } = room;
  const waiting = room.seats.length === 1;
  return { code, version, round, moves, winner, reason, again, color, waiting,
    turn: waiting || winner ? 0 : turn(room) };
}

function place(room, color, { row, col }) {
  if (color !== turn(room)) throw new ApiError(409, 'TURN', '还没轮到你');
  if (!Number.isInteger(row) || !Number.isInteger(col) || !rules.inBounds(row, col)) {
    throw new ApiError(400, 'POSITION', '请点击棋盘交叉点');
  }
  const board = rules.createBoard();
  for (const m of room.moves) board[m.row][m.col] = m.player;
  if (board[row][col]) throw new ApiError(409, 'OCCUPIED', '这里已经有棋子了');
  room.moves.push({ row, col, player: color });
  board[row][col] = color;
  if (rules.getWinningLine(board, row, col, color)) {
    room.winner = color;
    room.reason = 'five';
  } else if (room.moves.length === SIZE * SIZE) {
    room.winner = DRAW;
    room.reason = 'draw';
  }
}

function change(room, identity, body) {
  const color = room.seats.indexOf(identity) + 1;
  const { action } = body;
  if (action === 'join') {
    if (color) return false; // retry after a lost response
    if (room.seats.length === 2) throw new ApiError(409, 'FULL', '房间已满，请检查房间号');
    room.seats.push(identity);
    return true;
  }
  if (!color) throw new ApiError(403, 'SEAT', '此浏览器没有该房间的席位');
  if (action === 'state') return false;
  if (body.version !== room.version) throw conflict();
  if (action === 'close') {
    if (room.seats.length === 2 && !room.winner) throw new ApiError(409, 'ACTIVE', '对局中请先认输');
    room.closed = true;
  } else if (room.seats.length < 2) {
    throw new ApiError(409, 'WAITING', '还在等待好友加入');
  } else if (action === 'again') {
    if (!room.winner) throw new ApiError(409, 'ACTIVE', '本局还未结束');
    if (room.reason === 'leave') throw new ApiError(409, 'FINISHED', '好友已离开房间');
    if (room.again === color) return false;
    if (room.again) {
      room.seats.reverse();
      room.round++;
      room.moves = [];
      room.winner = room.again = 0;
      room.reason = '';
    } else {
      room.again = color;
    }
  } else if (room.winner) {
    throw new ApiError(409, 'FINISHED', '本局已结束');
  } else if (action === 'move') {
    place(room, color, body);
  } else if (action === 'resign' || action === 'leave') {
    room.winner = 3 - color;
    room.reason = action;
  } else {
    throw new ApiError(400, 'ACTION', '未知操作');
  }
  return true;
}

// Both stores return detached snapshots. A write succeeds only for the version read.
async function gomoku(request, store, ip) {
  const token = getBearerToken(request);
  if (!token || !/^[a-f0-9]{64}$/.test(token)) {
    throw new ApiError(401, 'TOKEN', '请重新进入联机房间');
  }
  const identity = await hashToken('gomoku:' + token);
  const body = await readJson(request);
  const now = Date.now();
  if (body.action === 'create') {
    const creator = await hashToken('creator:' + ip);
    await store.prepare(creator, now);
    for (let attempt = 0; attempt < 8; attempt++) {
      const room = {
        code: String(randomInt(100000, 1000000)), version: 1, seats: [identity],
        round: 1, moves: [], winner: 0, reason: '', again: 0,
      };
      if (await store.create(room, creator, now, now + LIFETIME)) {
        return jsonResponse(view(room, identity), 201, request);
      }
    }
    throw new ApiError(503, 'BUSY', '建房繁忙，请稍后再试');
  }
  if (typeof body.code !== 'string' || !/^[1-9]\d{5}$/.test(body.code)) throw expired();
  const room = await store.read(body.code, now);
  if (!room || room.closed) throw expired();
  if (change(room, identity, body)) {
    room.version++;
    if (!await store.save(room, now, now + LIFETIME)) throw conflict();
  }
  return jsonResponse(view(room, identity), 200, request);
}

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
