/* 推箱子闯关榜的成绩口径。
   难度分 = 已通关关卡「最少推数」之和（每关只算一次），难度越高、清得越多的分数越大；
   排行榜 value = 难度分 × 1000 + 已通关关数，数值越大越好，同分时先达成者在前。
   这样不管加到多少关，推箱子永远只有 1 个榜，鸡米花分也不会随关卡数膨胀。 */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.SokobanScore = api;
  }
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  const SCALE = 1000;
  function value(cleared, levels) {
    let score = 0;
    const done = cleared instanceof Set ? [...cleared] : (cleared || []);
    for (const index of done) {
      const spec = levels[index];
      if (spec) score += spec[4];
    }
    return score * SCALE + done.length;
  }
  function decode(raw) {
    const n = Math.max(0, Math.floor(Number(raw) || 0));
    return { count: n % SCALE, score: Math.floor(n / SCALE) };
  }
  function label(raw) {
    const { count, score } = decode(raw);
    return `${count} 关 · ${score} 分`;
  }
  return { SCALE, value, decode, label };
});
