// 扫雷难度配置：前后端共用同一份，棋盘大小与雷数必须合理且与后端登记一致。
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { DIFFICULTIES } = require('../../site/minesweeper/js/config.js');

test('三档难度齐全，且雷数小于格子数', () => {
  assert.deepEqual(Object.keys(DIFFICULTIES).sort(), ['easy', 'hard', 'medium']);
  for (const [key, config] of Object.entries(DIFFICULTIES)) {
    assert.ok(config.rows > 0 && config.cols > 0, `${key} 的棋盘尺寸`);
    assert.ok(config.mines > 0 && config.mines < config.rows * config.cols, `${key} 的雷数`);
    assert.equal(typeof config.label, 'string');
  }
  assert.deepEqual(DIFFICULTIES.easy, { label: '初级', rows: 9, cols: 9, mines: 10 });
  assert.deepEqual(DIFFICULTIES.medium, { label: '中级', rows: 16, cols: 16, mines: 40 });
  assert.deepEqual(DIFFICULTIES.hard, { label: '高级', rows: 16, cols: 30, mines: 99 });
});

test('服务端榜单沿用同一份难度配置', async () => {
  const server = await import('../../server/lib/games.mjs');
  assert.deepEqual(server.MINE_CONFIGS, DIFFICULTIES);
});
