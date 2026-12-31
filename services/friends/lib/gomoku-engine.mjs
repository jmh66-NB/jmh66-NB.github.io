// 五子棋好友房纯状态机：与存储、HTTP 适配层解耦。
// 好友房站点（Blobs）与主站备用方案（MySQL）共用这一份，双方只注入各自的适配器。
const LIFETIME = 2 * 60 * 60 * 1000;

export function createGomokuEngine({
  rules,
  ApiError,
  getBearerToken,
  hashToken,
  readJson,
  randomInt,
  jsonResponse,
}) {
  const { BLACK, WHITE, DRAW, SIZE } = rules;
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

  return { gomoku, view, place, change, turn };
}
