// 俄罗斯方块规则：方块形状、移动、消行计分与按住（hold）。
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const BlockRules = require('../../site/tetris/js/rules.js');
const { Round, cells, COLS, ROWS } = BlockRules;

// 可复现的伪随机数（与游戏里一样的 LCG）。
function seeded(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

test('七种方块各有 4 个旋转状态，每个状态都占 4 格', () => {
  for (let type = 0; type < 7; type += 1) {
    for (let turn = 0; turn < 4; turn += 1) {
      assert.equal(cells({ type, turn }).length, 4, `type=${type} turn=${turn}`);
    }
  }
});

test('同一随机种子生成完全相同的出块序列', () => {
  const a = new Round(seeded(7));
  const b = new Round(seeded(7));
  assert.deepEqual(a.queue, b.queue);
  assert.deepEqual(a.piece, b.piece);
});

test('左右移动撞墙时停下，不会越界', () => {
  const round = new Round(seeded(1));
  round.spawn(3); // L 形，占 x..x+2
  while (round.move(-1)) { /* 一直往左挪 */ }
  assert.equal(round.piece.x, 0);
  assert.equal(round.fits({ ...round.piece, x: -1 }), false);
  while (round.move(1)) { /* 一直往右挪 */ }
  assert.equal(round.piece.x, COLS - 3);
});

test('填满一行后整行消除并计分', () => {
  const round = new Round(seeded(2));
  // 第 19 行留 (8, 9) 两格，1×1 的方块正好补上
  round.grid[ROWS - 1] = Array.from({ length: COLS }, (_, x) => (x >= 8 ? -1 : 0));
  round.piece = { type: 1, turn: 0, x: 8, y: ROWS - 2 };
  assert.equal(round.fits(round.piece), true);
  const result = round.drop();
  assert.equal(result.cleared.length, 1);
  assert.equal(result.points, 100);
  assert.equal(round.lines, 1);
  assert.equal(round.score, 100);
  // 清掉的行被顶部空行补回，上方的方块整体下移一格
  assert.equal(round.grid.length, ROWS);
  assert.ok(round.grid[0].every((v) => v === -1));
  assert.equal(round.grid[ROWS - 1][8], 1);
  assert.equal(round.grid[ROWS - 1][9], 1);
});

test('顶部堆满时新方块出现即结束', () => {
  const round = new Round(seeded(3));
  round.grid = Array.from({ length: ROWS }, () => Array(COLS).fill(0));
  round.spawn(1);
  assert.equal(round.over, true);
  assert.equal(round.drop(), undefined);
});

test('hold 每块只能用一次，落下后重置', () => {
  const round = new Round(seeded(4));
  const first = round.piece.type;
  assert.equal(round.hold(), true);
  assert.equal(round.held, first);
  assert.equal(round.hold(), false);
  round.drop();
  assert.equal(round.usedHold, false);
  assert.equal(round.hold(), true);
});
