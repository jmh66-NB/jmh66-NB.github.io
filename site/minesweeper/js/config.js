(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.MinesweeperConfig = api;
  }
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  // 扫雷三档难度：前端棋盘与后端榜单上限（server/lib/games.mjs）共用这一份。
  const DIFFICULTIES = {
    easy: { label: '初级', rows: 9, cols: 9, mines: 10 },
    medium: { label: '中级', rows: 16, cols: 16, mines: 40 },
    hard: { label: '高级', rows: 16, cols: 30, mines: 99 },
  };

  return { DIFFICULTIES };
});
