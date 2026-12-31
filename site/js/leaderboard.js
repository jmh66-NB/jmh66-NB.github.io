(() => {
  'use strict';

  const escapeHtml = window.GameSdk.escapeHtml;
  const BOARD_GROUPS = [
    ...window.Arcade.groups,
    { group: '得分榜', boards: [
      ['snake', '贪吃蛇'], ['tetris', '俄罗斯方块'], ['2048', '2048'],
      ['memory', '数字记忆'], ['planes', '飞机大战'],
      ['huangtuanzi:easy', '奶龙 · 简单'], ['huangtuanzi:hard', '奶龙 · 困难'],
      ['naiwa:classic', '奶娃 · 经典'], ['naiwa:timed', '奶娃 · 90 秒挑战'],
    ] },
    { group: '扫雷用时榜', boards: [
      ['minesweeper:easy', '扫雷 · 初级'], ['minesweeper:medium', '扫雷 · 中级'], ['minesweeper:hard', '扫雷 · 高级'],
    ] },
    { group: '胜场榜', boards: [
      ['tictactoe:easy', '井字棋 · 简单'], ['tictactoe:hard', '井字棋 · 困难'],
      ['chess:easy', '象棋 · 简单'], ['chess:hard', '象棋 · 困难'],
    ] },
    { group: '推箱子闯关榜', boards: [
      ['sokoban:total', '推箱子 · 闯关'],
    ] },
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

  const formatMetric = window.GameSdk.defaultFormat;

  // 推箱子总榜：难度分 × 1000 + 已通关关数
  function sokobanLabel(value) {
    const raw = Math.max(0, Math.floor(Number(value) || 0));
    const cleared = raw % 1000;
    const points = Math.floor(raw / 1000);
    return cleared ? `${cleared} 关 · ${points} 分` : `${points} 分`;
  }

  const titles = {
    snake:'贪吃蛇', planes:'飞机大战', memory:'数字记忆', tetris:'俄罗斯方块',
    '2048':'2048', minesweeper:'扫雷', sokoban:'推箱子', chess:'中国象棋',
    tictactoe:'井字棋', gomoku:'五子棋', starfall:'星蚀领域',
    huangtuanzi:'奶龙干饭记', eatkun:'鸡你太美', naiwa:'奶娃记牌', xixi:'大肥鱼数字华容道',
  };
  const byGame = new Map();
  for (const pair of ALL_BOARDS) {
    const game = pair[0].split(':')[0];
    if (!byGame.has(game)) byGame.set(game, []);
    byGame.get(game).push(pair);
  }
  const modeName = label => label.replace(/^(扫雷|井字棋|奶龙|奶娃|象棋) · /,'');
  function renderTabs() {
    const game = activeBoard.split(':')[0];
    const modes = byGame.get(game);
    const picker = document.createElement('div');
    picker.className = 'games';
    picker.setAttribute('role','group');
    picker.setAttribute('aria-label','选择游戏');
    for (const [id, boards] of byGame) {
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.game = id;
      button.setAttribute('aria-pressed', String(id === game));
      button.innerHTML = '<img alt="" src="./assets/arcade/icons/'+id+'.png"><span>'+titles[id]+'</span>';
      if (boards.length === 1 || id !== game) button.dataset.board = boards[0][0];
      picker.append(button);
    }
    boardTabsEl.replaceChildren(picker);
    // 每个榜单都有入口。切换游戏后展开当前游戏的难度和关卡。
    for (const [id, boards] of byGame) {
      if (boards.length === 1) continue;
      const choices = document.createElement('div');
      choices.className = 'modes';
      choices.hidden = id !== game;
      choices.setAttribute('role','group');
      choices.setAttribute('aria-label',titles[id]+'榜单');
      for (const [key, label] of boards.slice(choices.hidden ? 1 : 0)) {
        const option = document.createElement('button');
        option.type = 'button';
        option.dataset.board = key;
        option.textContent = modeName(label);
        option.setAttribute('aria-pressed', String(key === activeBoard));
        choices.append(option);
      }
      boardTabsEl.append(choices);
    }
    const label = modes.find(([key])=>key === activeBoard)[1];
    document.getElementById('selection').textContent = titles[game] + (modes.length > 1 ? ' · ' + modeName(label) : '');
    document.getElementById('play').href = './'+game+'/' + (activeBoard === 'gomoku:online' ? '?mode=online' :
      game === 'xixi' ? '?mode='+activeBoard.split(':')[1] : '');
  }
  boardTabsEl.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button || !button.dataset.board) return;
    const selectedGame = button.dataset.game;
    activeBoard = button.dataset.board;
    history.replaceState(null,'','?board='+encodeURIComponent(activeBoard)+'#boards');
    renderTabs();
    const focus = selectedGame ? '.games [aria-pressed=true]' : '.modes [aria-pressed=true]';
    boardTabsEl.querySelector(focus)?.focus({preventScroll:true});
    void loadBoard();
  });

  async function loadTotal() {
    try {
      const [legacy,arcade]=await Promise.allSettled([window.GameSdk.getTotalRanking(50),window.Arcade.snapshot()]);
      if(legacy.status==='rejected' && arcade.status==='rejected')throw Error();
      document.getElementById('lb-warning').textContent=legacy.status==='rejected'?'账号榜暂不可用，当前只显示星客积分。':
        arcade.status==='rejected'?'星客榜暂不可用，当前只显示账号积分。':'';
      const data={entries:[...(legacy.value?.entries||[]).map(e=>({...e,guest:false})),...(arcade.value?.totals||[]).map(e=>({...e,guest:true}))]
        .sort((a,b)=>b.totalPoints-a.totalPoints||b.boardCount-a.boardCount)
        .slice(0,50).map((item,i)=>({...item,rank:i+1}))};
      if (!data.entries.length) {
        totalEl.innerHTML = '<p class="game-board-empty">还没有人上榜，去玩一局拿鸡米花分吧</p>';
        return;
      }
      totalEl.innerHTML = `<table class="game-board-table">
        <thead><tr><th>名次</th><th>玩家</th><th>鸡米花分</th><th>上榜项目</th></tr></thead>
        <tbody>${data.entries.map((entry) => {
          const isMe = currentUserId && Number(entry.userId) === Number(currentUserId);
          return `
          <tr class="${isMe ? 'is-me' : ''}">
            <td class="game-rank">${entry.rank <= 3 ? ['🥇', '🥈', '🥉'][entry.rank - 1] : entry.rank}</td>
            <td class="game-player">${escapeHtml(entry.displayName || '玩家')}${isMe ? '<span class="me-tag">我</span>' : ''}<small>${entry.guest ? '星客' : '账号'}</small></td>
            <td class="game-points">${Number(entry.totalPoints)}</td>
            <td>${Number(entry.boardCount)}</td>
          </tr>`;
        }).join('')}</tbody>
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
        format: (value) => board.metric==='moves'? value+' 子':key.startsWith('starfall:')?value+' 击破':key==='sokoban:total'?sokobanLabel(value):formatMetric(board.metric, value),
      });
    } catch {
      if(version!==revision)return;
      boardTableEl.innerHTML = '<p class="game-board-empty">榜单暂时无法加载，请稍后再试</p>';
    }
  }

  async function init() {
    renderTabs();
    const session = await window.GameSdk.getSession();
    currentUserId = session.loggedIn && session.user ? session.user.id : null;
    const loggedIn = Boolean(session.loggedIn);
    authChip.textContent = loggedIn
      ? `已登录：${(session.user && session.user.displayName) || (session.user && session.user.email) || '玩家'}`
      : '游客';
    guestTip.hidden = loggedIn;
    loginTag.hidden = loggedIn;
    loginTag.href = window.GameSdk.loginHref();
    await Promise.all([loadTotal(), loadBoard()]);
  }

  void init();
})();
