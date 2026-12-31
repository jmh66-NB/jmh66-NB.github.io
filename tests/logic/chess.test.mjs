// 中国象棋规则：初始棋盘、走法生成、将军判定（车/炮/飞将）、被牵制棋子与选点合法性。
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ChessEngine = require('../../site/chess/js/engine.js');
const { START, sideOf, inCheck, legalMoves, allLegalMoves, applyMove, choose } = ChessEngine;

const empty = () => Array.from({ length: 10 }, () => Array(9).fill('.'));
function boardOf(pieces) {
  const board = empty();
  for (const [r, c, ch] of pieces) board[r][c] = ch;
  return board;
}
const sortedMoves = (moves) => moves.map((m) => m.join(',')).sort();

test('初始棋盘：16 红 16 黑，双方都不被将军', () => {
  assert.equal(START.length, 10);
  assert.ok(START.every((row) => row.length === 9));
  const flat = START.join('');
  assert.equal([...flat].filter((ch) => ch !== '.' && ch === ch.toUpperCase()).length, 16);
  assert.equal([...flat].filter((ch) => ch !== '.' && ch === ch.toLowerCase()).length, 16);
  assert.equal(sideOf('R'), 'r');
  assert.equal(sideOf('r'), 'b');
  assert.equal(sideOf('.'), null);
  assert.equal(inCheck(START, 'r'), false);
  assert.equal(inCheck(START, 'b'), false);
});

test('红车在初始位置的走法：只能沿空位向上', () => {
  assert.deepEqual(sortedMoves(legalMoves(START, 9, 0)), ['7,0', '8,0']);
});

test('蹩马腿时不能跳', () => {
  const board = boardOf([[9, 4, 'K'], [0, 3, 'k'], [5, 4, 'H'], [4, 4, 'P']]);
  const moves = sortedMoves(legalMoves(board, 5, 4));
  // 马腿在 (4,4)，堵住了向上的 (3,3) 和 (3,5)
  assert.ok(!moves.includes('3,3'));
  assert.ok(!moves.includes('3,5'));
  assert.ok(moves.includes('7,3'));
  assert.ok(moves.includes('4,2'));
});

test('车、炮、飞将三种将军判定', () => {
  // 黑车直面红帅
  assert.equal(inCheck(boardOf([[9, 4, 'K'], [0, 4, 'r'], [0, 3, 'k']]), 'r'), true);
  // 中间隔一个子就不再是车将军
  assert.equal(inCheck(boardOf([[9, 4, 'K'], [0, 4, 'r'], [0, 3, 'k'], [5, 4, 'P']]), 'r'), false);
  // 黑炮隔一个炮架将军
  assert.equal(inCheck(boardOf([[9, 4, 'K'], [0, 4, 'c'], [0, 3, 'k'], [5, 4, 'P']]), 'r'), true);
  // 没有炮架，炮不将军
  assert.equal(inCheck(boardOf([[9, 4, 'K'], [0, 4, 'c'], [0, 3, 'k']]), 'r'), false);
  // 飞将：同列无遮挡
  assert.equal(inCheck(boardOf([[9, 4, 'K'], [0, 4, 'k']]), 'r'), true);
});

test('被车牵制的棋子不能离开将帅所在列', () => {
  const board = boardOf([[9, 4, 'K'], [5, 4, 'R'], [0, 4, 'r'], [0, 3, 'k']]);
  const moves = legalMoves(board, 5, 4);
  assert.ok(moves.length > 0);
  assert.ok(moves.every(([, tc]) => tc === 4), '离开 4 列会暴露红帅被将军');
  assert.ok(sortedMoves(moves).includes('4,4'));
});

test('applyMove 返回新棋盘，不改动原局面', () => {
  const before = START.map((row) => row);
  const next = applyMove(START, [9, 0, 8, 0]);
  assert.equal(next[8][0], 'R');
  assert.equal(next[9][0], '.');
  assert.deepEqual(START, before);
});

test('黑方选点始终是合法着法', () => {
  let seed = 99;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const legal = new Set(allLegalMoves(START, 'b').map((m) => m.join(',')));
  for (const style of ['attack', 'guard']) {
    const move = choose(START, 'easy', style, [], random);
    assert.ok(move, '开局应有可走的着法');
    assert.ok(legal.has(move.join(',')), `选点 ${move.join(',')} 应在合法着法里`);
  }
});
