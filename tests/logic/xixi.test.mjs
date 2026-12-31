// 数字华容道：还原判定、相邻滑动、曼哈顿距离、带种子的洗牌与逐步还原。
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const TidePuzzle = require('../../site/xixi/js/puzzle.js');
const { goal, solved, neighbours, slide, distance, shuffle, plan, today } = TidePuzzle;

test('目标局面判定', () => {
  assert.deepEqual(goal(3), [1, 2, 3, 4, 5, 6, 7, 8, 0]);
  assert.equal(solved(goal(3)), true);
  assert.equal(solved([1, 2, 3, 4, 0, 5, 6, 7, 8]), false);
});

test('每个格子的相邻位置', () => {
  assert.deepEqual(neighbours(0, 3).sort(), [1, 3]);
  assert.deepEqual(neighbours(4, 3).sort(), [1, 3, 5, 7]);
  assert.deepEqual(neighbours(8, 3).sort(), [5, 7]);
});

test('只有与空格相邻的数字才能滑入空格', () => {
  const a = [1, 2, 0, 4, 5, 6, 7, 8, 3];
  assert.equal(slide(a, 6), true, '6 紧挨空格（1 之外）应可滑动');
  assert.deepEqual(a, [1, 2, 6, 4, 5, 0, 7, 8, 3]);
  const before = a.slice();
  assert.equal(slide(a, 8), false, '不相邻的数字不能动');
  assert.deepEqual(a, before);
});

test('曼哈顿距离：还原为 0，错位递增', () => {
  assert.equal(distance(goal(3)), 0);
  const a = goal(3);
  [a[0], a[8]] = [a[8], a[0]]; // 0 与 8 交换
  assert.equal(distance(a), 4); // 数字 1 从左下角跑到右下角，横向 2 格 + 纵向 2 格
});

test('同一种子洗出的题面相同，且不会一开局就接近完成', () => {
  const a = shuffle(3, 20261231);
  const b = shuffle(3, 20261231);
  assert.deepEqual(a, b);
  assert.equal(a.length, 9);
  assert.deepEqual([...a].sort((x, y) => x - y), [0, 1, 2, 3, 4, 5, 6, 7, 8]);
  assert.equal(solved(a), false);
  assert.ok(distance(a) >= 9);
});

test('洗牌后的 3×3 题面能按提示逐步还原', () => {
  const board = shuffle(3, 2026);
  const moves = plan(board);
  assert.ok(moves.length > 0);
  for (const tile of moves) {
    assert.equal(slide(board, tile), true, `提示里的 ${tile} 应该是合法滑动`);
  }
  assert.equal(solved(board), true);
});

test('日期按东八区计算，格式为 YYYY-MM-DD', () => {
  assert.match(today(), /^\d{4}-\d{2}-\d{2}$/);
});
