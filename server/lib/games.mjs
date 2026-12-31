import { formatUtcDateTime } from './auth.mjs';
import { getPool, withTransaction } from './db.mjs';
import { ApiError } from './http.mjs';
import { JIMIHUA_POINTS } from '../../services/friends/lib/arcade-points.mjs';
import minesweeperConfig from '../../site/minesweeper/js/config.js';
import sokobanScore from '../../site/sokoban/js/score.js';

// 每个榜单前十名的「鸡米花分」，从高到低（主站与好友房共用）
export { JIMIHUA_POINTS };

const SCORE_BOARDS = {
  snake: { game: 'snake', label: '贪吃蛇 · 经典', metric: 'score', max: 100000 },
  tetris: { game: 'tetris', label: '俄罗斯方块 · 经典', metric: 'score', max: 1000000 },
  '2048': { game: '2048', label: '2048 · 经典', metric: 'score', max: 10000000 },
  memory: { game: 'memory', label: '数字记忆 · 经典', metric: 'score', max: 100000 },
  planes: { game: 'planes', label: '飞机大战 · 经典', metric: 'score', max: 1000000 },
  'huangtuanzi:easy': { game: 'huangtuanzi', label: '奶龙干饭记 · 简单', metric: 'score', max: 100000 },
  'huangtuanzi:hard': { game: 'huangtuanzi', label: '奶龙干饭记 · 困难', metric: 'score', max: 100000 },
  'naiwa:classic': { game: 'naiwa', label: '奶娃记牌 · 经典', metric: 'score', max: 100000 },
  'naiwa:timed': { game: 'naiwa', label: '奶娃记牌 · 90 秒挑战', metric: 'score', max: 100000 },
};

// 与前端 site/minesweeper/js/config.js 共用同一份难度配置
const MINE_DIFFICULTIES = minesweeperConfig.DIFFICULTIES;

const TIME_BOARDS = {};
for (const [difficulty, config] of Object.entries(MINE_DIFFICULTIES)) {
  TIME_BOARDS[`minesweeper:${difficulty}`] = {
    game: 'minesweeper',
    label: `扫雷 · ${config.label}`,
    metric: 'time',
    max: 3600000,
  };
}
for (const [difficulty, label] of [['easy', '简单'], ['hard', '困难']]) {
  TIME_BOARDS[`tictactoe:${difficulty}`] = {
    game: 'tictactoe',
    label: `井字棋 · ${label}`,
    metric: 'wins',
    max: 1000000,
  };
  TIME_BOARDS[`chess:${difficulty}`] = {
    game: 'chess',
    label: `象棋 · ${label}`,
    metric: 'wins',
    max: 1000000,
  };
}
// 推箱子不按关卡开榜：关卡越多越碎，且随机地图让分关用时不可比。
// 统一一条总榜，成绩 = 已通关各关「最少推数」之和 × 1000 + 已通关关数（难度越大分越高），越大越好。
// 与前端 site/sokoban/js/score.js 共用同一个 SCALE
export const SOKOBAN_LEVELS = 16;
export const SOKOBAN_SCALE = sokobanScore.SCALE;
SCORE_BOARDS['sokoban:total'] = {
  game: 'sokoban',
  label: '推箱子 · 闯关',
  metric: 'score',
  max: 1000000,
};

export const GAME_BOARDS = { ...SCORE_BOARDS, ...TIME_BOARDS };
export const GAME_KEYS = [...new Set(Object.values(GAME_BOARDS).map((item) => item.game))];
export const MINE_CONFIGS = MINE_DIFFICULTIES;
export const MAX_PROGRESS_BYTES = 65536;

const TIME_METRICS = new Set(['time']);

export function getBoardConfig(boardKey) {
  return GAME_BOARDS[boardKey] || null;
}

function isBetter(metric, candidate, current) {
  if (current == null) return true;
  return TIME_METRICS.has(metric) ? candidate < current : candidate > current;
}

function compareBoards(metric, a, b) {
  return TIME_METRICS.has(metric) ? a - b : b - a;
}

function toPublicStat(row) {
  return {
    gameKey: row.game_key,
    boardKey: row.board_key,
    metric: row.metric,
    bestValue: Number(row.best_value),
    updatedAt: row.updated_at,
  };
}

export async function getMyGames(userId) {
  const [statRows] = await getPool().execute(
    'SELECT game_key, board_key, metric, best_value, updated_at FROM game_stats WHERE user_id = ? ORDER BY board_key',
    [userId]
  );
  const [progressRows] = await getPool().execute(
    'SELECT game_key, state_json, updated_at FROM game_progress WHERE user_id = ? ORDER BY game_key',
    [userId]
  );

  const progress = {};
  for (const row of progressRows) {
    const raw = row.state_json;
    if (typeof raw === 'string') {
      try {
        progress[row.game_key] = JSON.parse(raw);
      } catch {
        progress[row.game_key] = null;
      }
    } else {
      progress[row.game_key] = raw || null;
    }
  }

  return {
    stats: statRows.map(toPublicStat),
    progress,
  };
}

export async function submitGameResult(userId, body) {
  const boardKey = typeof body.boardKey === 'string' ? body.boardKey.trim() : '';
  const config = getBoardConfig(boardKey);
  if (!config) {
    throw new ApiError(400, 'INVALID_GAME_BOARD', '不存在的小游戏榜单');
  }
  if (body.gameKey !== undefined && body.gameKey !== config.game) {
    throw new ApiError(400, 'INVALID_GAME_BOARD', '游戏与榜单不匹配');
  }

  const metric = typeof body.metric === 'string' ? body.metric : config.metric;
  if (metric !== config.metric) {
    throw new ApiError(400, 'INVALID_GAME_METRIC', '成绩类型不正确');
  }

  let value;
  if (metric === 'wins') {
    value = Number(body.delta);
    if (!Number.isInteger(value) || value < 1 || value > 1) {
      throw new ApiError(400, 'INVALID_GAME_VALUE', '每次只能记录一场胜利');
    }
  } else {
    value = Number(body.value);
    const min = metric === 'time' ? 200 : 0;
    if (!Number.isInteger(value) || value < min || value > config.max) {
      throw new ApiError(400, 'INVALID_GAME_VALUE', '成绩数值超出合理范围');
    }
  }

  const now = formatUtcDateTime(new Date());
  await withTransaction(async (connection) => {
    if (metric === 'wins') {
      await connection.execute(
        `INSERT INTO game_stats (user_id, game_key, board_key, metric, best_value, updated_at)
         VALUES (?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE best_value = best_value + VALUES(best_value), updated_at = VALUES(updated_at)`,
        [userId, config.game, boardKey, metric, value, now]
      );
    } else if (metric === 'time') {
      await connection.execute(
        `INSERT INTO game_stats (user_id, game_key, board_key, metric, best_value, updated_at)
         VALUES (?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE best_value = LEAST(best_value, VALUES(best_value)), updated_at = VALUES(updated_at)`,
        [userId, config.game, boardKey, metric, value, now]
      );
    } else {
      await connection.execute(
        `INSERT INTO game_stats (user_id, game_key, board_key, metric, best_value, updated_at)
         VALUES (?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE best_value = GREATEST(best_value, VALUES(best_value)), updated_at = VALUES(updated_at)`,
        [userId, config.game, boardKey, metric, value, now]
      );
    }
  });

  const [rows] = await getPool().execute(
    'SELECT game_key, board_key, metric, best_value, updated_at FROM game_stats WHERE user_id = ? AND board_key = ? LIMIT 1',
    [userId, boardKey]
  );
  const stat = toPublicStat(rows[0]);
  const board = await getBoardLeaderboard(boardKey, 10);
  const entry = board.entries.find((item) => Number(item.userId) === Number(userId));
  return {
    stat,
    rank: entry ? entry.rank : null,
    jimihuaPoints: entry ? entry.jimihuaPoints : 0,
    improved: metric === 'wins' ? true : isBetter(metric, value, Number(rows[0].best_value)),
  };
}

export async function getBoardLeaderboard(boardKey, limit = 10) {
  const config = getBoardConfig(boardKey);
  if (!config) {
    throw new ApiError(400, 'INVALID_GAME_BOARD', '不存在的小游戏榜单');
  }
  const size = Math.min(Math.max(Number.parseInt(limit, 10) || 10, 1), 50);
  const [rows] = await getPool().execute(
    `SELECT gs.user_id, gs.best_value, gs.updated_at, u.display_name, u.avatar_url
     FROM game_stats gs
     INNER JOIN users u ON u.id = gs.user_id
     WHERE gs.board_key = ?
     ORDER BY gs.best_value ${TIME_METRICS.has(config.metric) ? 'ASC' : 'DESC'}, gs.updated_at ASC
     LIMIT ${size}`,
    [boardKey]
  );

  const entries = rows.map((row, index) => ({
    rank: index + 1,
    userId: Number(row.user_id),
    displayName: row.display_name || '玩家',
    avatarUrl: row.avatar_url || null,
    value: Number(row.best_value),
    jimihuaPoints: JIMIHUA_POINTS[index] || 0,
    updatedAt: row.updated_at,
  }));

  return {
    boardKey,
    label: config.label,
    gameKey: config.game,
    metric: config.metric,
    entries,
  };
}

export async function getTotalRanking(limit = 50) {
  const size = Math.min(Math.max(Number.parseInt(limit, 10) || 50, 1), 100);
  const [rows] = await getPool().execute(
    `SELECT gs.user_id, gs.board_key, gs.best_value, gs.metric, u.display_name, u.avatar_url
     FROM game_stats gs
     INNER JOIN users u ON u.id = gs.user_id`
  );

  const byBoard = new Map();
  const users = new Map();
  for (const row of rows) {
    const userId = Number(row.user_id);
    if (!users.has(userId)) {
      users.set(userId, {
        userId,
        displayName: row.display_name || '玩家',
        avatarUrl: row.avatar_url || null,
      });
    }
    if (!byBoard.has(row.board_key)) byBoard.set(row.board_key, []);
    byBoard.get(row.board_key).push({
      userId,
      value: Number(row.best_value),
      metric: row.metric,
    });
  }

  const totals = new Map();
  for (const [boardKey, list] of byBoard.entries()) {
    const config = getBoardConfig(boardKey);
    if (!config) continue;
    list.sort((a, b) => compareBoards(config.metric, a.value, b.value));
    list.slice(0, 10).forEach((entry, index) => {
      const points = JIMIHUA_POINTS[index] || 0;
      if (!totals.has(entry.userId)) {
        totals.set(entry.userId, { points: 0, boards: 0, details: [] });
      }
      const total = totals.get(entry.userId);
      total.points += points;
      total.boards += 1;
      total.details.push({ boardKey, rank: index + 1, points, value: entry.value });
    });
  }

  const ranking = [...totals.entries()]
    .map(([userId, total]) => {
      const user = users.get(userId);
      return {
        rank: 0,
        userId,
        displayName: user.displayName,
        avatarUrl: user.avatarUrl,
        totalPoints: total.points,
        boardCount: total.boards,
        details: total.details.sort((a, b) => b.points - a.points),
      };
    })
    .sort((a, b) => b.totalPoints - a.totalPoints || b.boardCount - a.boardCount || a.userId - b.userId)
    .slice(0, size);

  ranking.forEach((entry, index) => {
    entry.rank = index + 1;
  });

  return {
    pointsTable: JIMIHUA_POINTS,
    entries: ranking,
  };
}

export async function getGameProgress(userId, gameKey) {
  if (!GAME_KEYS.includes(gameKey)) {
    throw new ApiError(400, 'INVALID_GAME', '不存在的小游戏');
  }
  const [rows] = await getPool().execute(
    'SELECT state_json, updated_at FROM game_progress WHERE user_id = ? AND game_key = ? LIMIT 1',
    [userId, gameKey]
  );
  if (!rows.length) return { gameKey, state: null, updatedAt: null };
  const raw = rows[0].state_json;
  let state = null;
  if (typeof raw === 'string') {
    try { state = JSON.parse(raw); } catch { state = null; }
  } else state = raw || null;
  return { gameKey, state, updatedAt: rows[0].updated_at };
}

export async function saveGameProgress(userId, body) {
  const gameKey = typeof body.gameKey === 'string' ? body.gameKey.trim() : '';
  if (!GAME_KEYS.includes(gameKey)) {
    throw new ApiError(400, 'INVALID_GAME', '不存在的小游戏');
  }
  const state = body.state;
  if (state === null) {
    await getPool().execute(
      'DELETE FROM game_progress WHERE user_id = ? AND game_key = ?',
      [userId, gameKey]
    );
    return { gameKey, state: null };
  }
  if (state === undefined || typeof state !== 'object' || Array.isArray(state)) {
    throw new ApiError(400, 'INVALID_PROGRESS', '进度格式不正确');
  }
  const json = JSON.stringify(state);
  if (Buffer.byteLength(json, 'utf8') > MAX_PROGRESS_BYTES) {
    throw new ApiError(400, 'INVALID_PROGRESS', '进度数据过大');
  }
  const now = formatUtcDateTime(new Date());
  await getPool().execute(
    `INSERT INTO game_progress (user_id, game_key, state_json, updated_at)
     VALUES (?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE state_json = VALUES(state_json), updated_at = VALUES(updated_at)`,
    [userId, gameKey, json, now]
  );
  return { gameKey, state };
}

export async function deleteGameProgress(userId, gameKey) {
  if (!GAME_KEYS.includes(gameKey)) {
    throw new ApiError(400, 'INVALID_GAME', '不存在的小游戏');
  }
  await getPool().execute(
    'DELETE FROM game_progress WHERE user_id = ? AND game_key = ?',
    [userId, gameKey]
  );
  return { gameKey, state: null };
}

