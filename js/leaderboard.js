(() => {
  'use strict';

  const escapeHtml = window.GameSdk.escapeHtml;
  const BOARD_GROUPS = [
    ...window.Arcade.groups,
    { group: '得分榜', boards: [
      ['snake', '贪吃蛇'], ['tetris', '俄罗斯方块'], ['2048', '2048'],
      ['memory', '数字记忆'], ['planes', '飞机大战'],
      ['huangtuanzi:easy', '奶龙 · 简单'], ['huangtuanzi:hard', '奶龙 · 困难'],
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
  const requested=new URL(location.href).searchParams.get('board');
  let activeBoard = ALL_BOARDS.some(([id])=>id===requested)?requested:'snake';
  let revision=0;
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
        history.replaceState(null,'','?board='+encodeURIComponent(activeBoard)+'#boards');
        renderTabs();
        void loadBoard();
      });
    });
  }

  async function loadTotal() {
    try {
      const [legacy,arcade]=await Promise.allSettled([window.GameSdk.getTotalRanking(50),window.Arcade.snapshot()]);
      if(legacy.status==='rejected' && arcade.status==='rejected')throw Error();
      document.getElementById('lb-warning').textContent=legacy.status==='rejected'?'账号榜暂不可用，当前只显示星客积分。':
        arcade.status==='rejected'?'星客榜暂不可用，当前只显示账号积分。':'';
      const data={entries:[...(legacy.value?.entries||[]),...(arcade.value?.totals||[])]
        .sort((a,b)=>b.totalPoints-a.totalPoints||b.boardCount-a.boardCount)
        .slice(0,50).map((item,i)=>({...item,rank:i+1}))};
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
    const version=++revision;
    boardTableEl.textContent='正在加载榜单…';
    try {
      const key=activeBoard;
      const board = window.Arcade.names.has(key)
        ? (await window.Arcade.snapshot()).boards[key]
        : await window.GameSdk.getLeaderboard(key, 10);
      if(version!==revision)return;
      if(!board)throw Error();
      window.GameSdk.renderBoardTable(boardTableEl, board, {
        currentUserId,
        format: (value) => board.metric==='moves'? value+' 子':key.startsWith('starfall:')?value+' 击破':formatMetric(board.metric, value),
      });
    } catch {
      if(version!==revision)return;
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
