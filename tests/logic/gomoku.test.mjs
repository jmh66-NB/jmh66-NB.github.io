// 五子棋规则与 AI：连五判定、候选点、直接取胜 / 必堵点，以及不改动传入棋盘。
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const GomokuAI = require('../../site/gomoku/js/ai.js');
const { SIZE, EMPTY, BLACK, WHITE, createBoard, getWinningLine, isWinningMove, isBoardFull, getCandidateMoves, evaluatePoint, chooseMove } = GomokuAI;

test('棋盘是 15×15 的空棋盘', () => {
  const board = createBoard();
  assert.equal(board.length, SIZE);
  assert.equal(SIZE, 15);
  assert.ok(board.every((row) => row.length === SIZE && row.every((v) => v === EMPTY)));
});

test('横、竖、斜方向连五都算赢，只有四颗不算', () => {
  const board = createBoard();
  for (let col = 3; col <= 7; col += 1) board[7][col] = BLACK;
  assert.equal(getWinningLine(board, 7, 5, BLACK).length, 5);
  board[7][7] = EMPTY;
  assert.equal(getWinningLine(board, 7, 5, BLACK), null);

  const vertical = createBoard();
  for (let row = 2; row <= 6; row += 1) vertical[row][4] = WHITE;
  assert.equal(getWinningLine(vertical, 6, 4, WHITE).length, 5);

  const diagonal = createBoard();
  for (let i = 0; i < 5; i += 1) diagonal[3 + i][2 + i] = WHITE;
  assert.equal(getWinningLine(diagonal, 3, 2, WHITE).length, 5);
});

test('isWinningMove 只检查落点且不改动棋盘', () => {
  const board = createBoard();
  for (let col = 3; col <= 6; col += 1) board[7][col] = BLACK;
  assert.equal(isWinningMove(board, 7, 7, BLACK), true);
  assert.equal(isWinningMove(board, 7, 2, BLACK), true);
  assert.equal(isWinningMove(board, 7, 7, WHITE), false);
  assert.equal(isWinningMove(board, 7, 5, BLACK), false, '已有棋子的位置不能再落子');
  assert.equal(board[7][7], EMPTY, '试算不能留下棋子');
});

test('棋盘填满判定', () => {
  const board = createBoard();
  assert.equal(isBoardFull(board), false);
  for (const row of board) row.fill(BLACK);
  assert.equal(isBoardFull(board), true);
});

test('空棋盘只返回天元，有棋子后只在附近找点', () => {
  assert.deepEqual(getCandidateMoves(createBoard()), [[7, 7]]);
  const board = createBoard();
  board[7][7] = BLACK;
  const moves = getCandidateMoves(board);
  assert.ok(moves.length > 0);
  assert.ok(moves.every(([r, c]) => r !== 7 || c !== 7), '已落子的位置不能再选');
  assert.ok(moves.every(([r, c]) => Math.abs(r - 7) <= 2 && Math.abs(c - 7) <= 2), '候选点应在已有棋子附近');
});

test('空位评分：成片活四比单子高，已有棋子的位置返回 -1', () => {
  const board = createBoard();
  for (let col = 4; col <= 7; col += 1) board[7][col] = BLACK;
  const strong = evaluatePoint(board, 7, 3, BLACK);
  const single = evaluatePoint(board, 0, 0, BLACK);
  assert.ok(strong > single);
  assert.equal(evaluatePoint(board, 7, 4, BLACK), -1);
});

test('AI 有成四时直接连五，对手成四时必堵', () => {
  const attack = createBoard();
  for (let col = 3; col <= 6; col += 1) attack[7][col] = BLACK;
  attack[8][5] = WHITE;
  const win = chooseMove(attack, BLACK, WHITE, 'normal');
  assert.ok(win, '应返回落点');
  assert.ok(isWinningMove(attack, win.row, win.col, BLACK), '选点应能直接连五');

  const defend = createBoard();
  for (let col = 3; col <= 6; col += 1) defend[7][col] = WHITE;
  defend[8][5] = BLACK;
  const block = chooseMove(defend, BLACK, WHITE, 'normal');
  assert.ok(block);
  assert.ok(isWinningMove(defend, block.row, block.col, WHITE), '选点应堵住对手的连五');
  assert.equal(defend[block.row][block.col], EMPTY);
});

test('空棋盘第一手落在天元，且选点不修改棋盘', () => {
  const board = createBoard();
  assert.deepEqual(chooseMove(board, BLACK, WHITE, 'easy'), { row: 7, col: 7 });
  assert.deepEqual(chooseMove(board, BLACK, WHITE, 'normal'), { row: 7, col: 7 });
  assert.ok(board.every((row) => row.every((v) => v === EMPTY)));
});
