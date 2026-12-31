// 飞机大战：难度曲线、扇形弹偏移与 Boss 血量公式。
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const Sortie = require('../../site/planes/js/sortie.js');
const { difficulty, bossHp } = Sortie;

test('难度曲线：0 分从最低档起步，2000 分封顶', () => {
  const start = difficulty.paramsForScore(0);
  assert.equal(start.level, 0);
  assert.equal(start.capped, false);
  assert.equal(start.maxEnemies, 8);
  assert.equal(start.fireMul, 1);
  assert.equal(start.spawnInterval, 0.72);
  assert.equal(start.speedFactor, 1);
  assert.equal(start.shotPairs, 0);

  const cap = difficulty.paramsForScore(2000);
  assert.equal(cap.level, 40);
  assert.equal(cap.capped, true);
  assert.equal(cap.maxEnemies, 28);
  assert.equal(cap.fireMul, 0.5);
  assert.equal(cap.spawnInterval, 0.26);
  assert.equal(cap.shotPairs, 3);
  assert.deepEqual(cap, difficulty.paramsForScore(999999));
});

test('难度随分数单调变难', () => {
  const points = [0, 100, 400, 900, 1500, 2000];
  const params = points.map((score) => difficulty.paramsForScore(score));
  for (let i = 1; i < params.length; i += 1) {
    assert.ok(params[i].maxEnemies >= params[i - 1].maxEnemies);
    assert.ok(params[i].spawnInterval <= params[i - 1].spawnInterval);
    assert.ok(params[i].fireMul <= params[i - 1].fireMul);
    assert.ok(params[i].speedFactor >= params[i - 1].speedFactor);
  }
});

test('每 4 级多一对扇形弹，最多 3 对', () => {
  assert.equal(difficulty.paramsForScore(199).shotPairs, 0);
  assert.equal(difficulty.paramsForScore(200).shotPairs, 1);
  assert.equal(difficulty.paramsForScore(600).shotPairs, 3);
  assert.equal(difficulty.paramsForScore(1000).shotPairs, 3);
});

test('开火角度：正面机按对增加，轰炸机自带三连', () => {
  assert.deepEqual(difficulty.shotOffsets('pulse', 0), [0]);
  assert.equal(difficulty.shotOffsets('pulse', 1).length, 3);
  assert.equal(difficulty.shotOffsets('pulse', 3).length, 7);
  assert.deepEqual(difficulty.shotOffsets('bomber', 0), [-0.24, 0, 0.24]);
  assert.equal(difficulty.shotOffsets('bomber', 2).length, 7);
  for (const offset of difficulty.shotOffsets('pulse', 2)) {
    assert.ok(offset >= -1 && offset <= 1, '角度偏移应在合理范围');
  }
});

test('Boss 血量随轮次与得分增长，并有上限', () => {
  assert.equal(bossHp(1, 0), 150);
  assert.equal(bossHp(2, 0), 198);
  assert.equal(bossHp(3, 0), 246);
  assert.equal(bossHp(1, 40), 152);
  assert.equal(bossHp(1, 39), 151);
  assert.equal(bossHp(1, -50), 150);
  assert.equal(bossHp(50, 100000), 1200);
});
