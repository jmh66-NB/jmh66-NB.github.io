// 推箱子：按种子生成的关卡都必须可解（回放 solution 后所有箱子归位），以及闯关榜计分口径。
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const SokobanGenerator = require('../../site/sokoban/js/generator.js');
const SokobanScore = require('../../site/sokoban/js/score.js');

// 回放生成器给出的移动序列：正数是走路，遇到箱子就推着走一步。
function replay(layout, solution) {
  const lines = layout.split('\n').map((line) => [...line]);
  const height = lines.length;
  const width = lines[0].length;
  let player = -1;
  const boxes = new Set();
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const ch = lines[y][x];
      if (ch === '@') player = y * width + x;
      else if (ch === '$') boxes.add(y * width + x);
    }
  }
  assert.notEqual(player, -1, '地图里要有搬运工');
  const walls = (pos) => lines[Math.floor(pos / width)][pos % width] === '#';
  for (const delta of solution) {
    const next = player + delta;
    assert.ok(next >= 0 && next < width * height, '不能走出地图');
    assert.equal(walls(next), false, '不能撞墙');
    if (boxes.has(next)) {
      const beyond = next + delta;
      assert.equal(walls(beyond), false, '箱子不能推进墙里');
      assert.equal(boxes.has(beyond), false, '不能一次推两个箱子');
      boxes.delete(next);
      boxes.add(beyond);
    }
    player = next;
  }
  return { boxes, lines, width };
}

function isGoal(boxes, lines, width) {
  return [...boxes].every((pos) => lines[Math.floor(pos / width)][pos % width] === '.');
}

test('各难度档位都能按种子生成可解关卡', () => {
  const indices = [0, 3, 6, 10, 13, 15];
  for (const index of indices) {
    const puzzle = SokobanGenerator.generate(index, null, 100 + index);
    const lines = puzzle.layout.split('\n');
    assert.equal(lines.length, SokobanGenerator.levels[index][1]);
    assert.ok(lines.every((line) => line.length === lines[0].length), '每行等宽');
    const boxes = [...puzzle.layout].filter((ch) => ch === '$').length;
    assert.equal(boxes, SokobanGenerator.levels[index][2], '箱子数量与难度档位一致');
    assert.equal(puzzle.solution.length > 0, true);
    const result = replay(puzzle.layout, puzzle.solution);
    assert.equal(isGoal(result.boxes, result.lines, result.width), true, `第 ${index + 1} 关回放后所有箱子应到目标`);
  }
});

test('传 previous 时不会生成同一张图', () => {
  const first = SokobanGenerator.generate(0, null, 7);
  const second = SokobanGenerator.generate(0, first.layout, 7);
  assert.notEqual(second.layout, first.layout);
});

test('闯关榜计分：难度分 × 1000 + 通关数', () => {
  const { levels } = SokobanGenerator;
  assert.equal(SokobanScore.SCALE, 1000);
  // 前两关最少推数：2、3
  assert.equal(SokobanScore.value([0, 1], levels), 5002);
  assert.equal(SokobanScore.value(new Set([0]), levels), 2001);
  assert.equal(SokobanScore.value([], levels), 0);
});

test('闯关榜分数拆回关数与难度分', () => {
  assert.deepEqual(SokobanScore.decode(5002), { count: 2, score: 5 });
  assert.deepEqual(SokobanScore.decode(0), { count: 0, score: 0 });
  assert.equal(SokobanScore.label(5002), '2 关 · 5 分');
  assert.equal(SokobanScore.label(0), '0 关 · 0 分');
});
