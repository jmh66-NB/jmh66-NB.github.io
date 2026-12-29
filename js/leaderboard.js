(() => {
  'use strict';

  const escapeHtml = window.GameSdk.escapeHtml;
  const BOARD_GROUPS = [
    { group: '得分榜', boards: [
      ['snake', '贪吃蛇'], ['tetris', '俄罗斯方块'], ['2048', '2048'],
      ['memory', '数字记忆'], ['planes', '飞机大战'],
    ] },
    { group: '扫雷用时榜', boards: [
      ['minesweeper:easy', '扫雷 · 初级'], ['minesweeper:medium', '扫雷 · 中级'], ['minesweeper:hard', '扫雷 · 高级'],
    ] },
    { group: '胜场榜', boards: [
      ['tictactoe:easy', '井字棋 · 简单'], ['tictactoe:hard', '井字棋 · 困难'],
      ['chess:easy', '象棋 · 简单'], ['chess:hard', '象棋 · 困难'],
    ] },
    { group: '推箱子用时榜', boards: Array.from({ length: 10 }, (_, i) => {
      const key = `sokoban:${String(i + 1).padStart(2, '0')}`;
      return [key, `第 ${i + 1} 关`];
    }) },
  ];
  const ALL_BOARDS = BOARD_GROUPS.flatMap((g) => g.boards);

  const totalEl = document.getElementById('lb-total-table');
  const boardTabsEl = document.getElementById('lb-board-tabs');
  const boardTableEl = document.getElementById('lb-board-table');
  const authChip = document.getElementById('lb-auth-state');
  const guestTip = document.getElementById('lb-guest-tip');
  const loginTag = document.getElementById('lb-login-tag');
  let activeBoard = ALL_BOARDS[0][0];
  let currentUserId = null;

  function formatMetric(metric, value) {
    if (metric === 'time') return `${(value / 1000).toFixed(2)} 秒`;
    if (metric === 'wins') return `${value} 胜`;
    return String(value);
  }

  function renderTabs() {
    boardTabsEl.innerHTML = BOARD_GROUPS.map((group) => `
      <span style="width:100%;text-align:left;font-size:12px;color:var(--muted);margin-top:8px;">${escapeHtml(group.group)}</span>
      ${group.boards.map(([key, label]) =>
        `<button type="button" class="game-level-btn ${key === activeBoard ? 'is-active' : ''}" data-board="${escapeHtml(key)}">${escapeHtml(label)}</button>`
      ).join('')}`).join('');
    boardTabsEl.querySelectorAll('[data-board]').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeBoard = btn.dataset.board;
        renderTabs();
        void loadBoard();
      });
    });
  }

  async function loadTotal() {
    try {
      const data = await window.GameSdk.getTotalRanking(50);
      if (!data.entries.length) {
        totalEl.innerHTML = '<p class="game-board-empty">还没有人上榜，去玩一局拿鸡米花分吧</p>';
        return;
      }
      totalEl.innerHTML = `<table class="game-board-table">
        <thead><tr><th>名次</th><th>玩家</th><th>鸡米花分</th><th>上榜项目</th></tr></thead>
        <tbody>${data.entries.map((entry) => `
          <tr class="${currentUserId && Number(entry.userId) === Number(currentUserId) ? 'is-me' : ''}">
            <td class="game-rank">${entry.rank <= 3 ? ['🥇', '🥈', '🥉'][entry.rank - 1] : entry.rank}</td>
            <td class="game-player">${escapeHtml(entry.displayName)}</td>
            <td class="game-points">${entry.totalPoints}</td>
            <td>${entry.boardCount}</td>
          </tr>`).join('')}</tbody>
      </table>`;
    } catch {
      totalEl.innerHTML = '<p class="game-board-empty">总榜暂时无法加载，请稍后再试</p>';
    }
  }

  async function loadBoard() {
    try {
      const board = await window.GameSdk.getLeaderboard(activeBoard, 10);
      window.GameSdk.renderBoardTable(boardTableEl, board, {
        currentUserId,
        format: (value) => formatMetric(board.metric, value),
      });
    } catch {
      boardTableEl.innerHTML = '<p class="game-board-empty">榜单暂时无法加载，请稍后再试</p>';
    }
  }

  async function init() {
    const session = await window.GameSdk.getSession();
    currentUserId = session.loggedIn && session.user ? session.user.id : null;
    const loggedIn = Boolean(session.loggedIn);
    authChip.textContent = loggedIn
      ? `已登录：${(session.user && session.user.displayName) || (session.user && session.user.email) || '玩家'}`
      : '游客';
    guestTip.hidden = loggedIn;
    loginTag.hidden = loggedIn;
    loginTag.href = window.GameSdk.loginHref();
    renderTabs();
    await Promise.all([loadTotal(), loadBoard()]);
  }

  void init();
})();
