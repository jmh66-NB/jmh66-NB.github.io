(() => {
  'use strict';
  const DIFFS = [
    { key: 'easy', label: '简单' },
    { key: 'hard', label: '困难' },
  ];
  const sdk = window.GameSdk.setup({
    gameKey: 'tictactoe', title: '井字棋', icon: '⭕',
    subtitle: '简单 / 困难两档人机对弈，战胜 AI 累计胜场',
    boards: DIFFS.map((d) => ({ key: `tictactoe:${d.key}`, label: `井字棋 · ${d.label}`, metric: 'wins' })),
    metric: 'wins',
    format: (v) => `${v} 胜`,
  });

  const stage = document.getElementById('game-stage');
  stage.innerHTML = `
    <div class="game-info-row"><span>难度 <strong id="g-diff">困难</strong></span><span>本局 <strong id="g-state">你执 X 先手</strong></span></div>
    <div id="g-board" class="game-grid-board" style="grid-template-columns:repeat(3,1fr);max-width:300px;"></div>
    <div class="game-controls"><button id="g-restart" class="game-btn primary" type="button">再来一局</button></div>
    <p id="g-msg" class="game-message">连成三子即获胜，战胜 AI 会累计到对应难度的胜场榜。</p>`;

  const boardEl = document.getElementById('g-board');
  const diffEl = document.getElementById('g-diff');
  const stateEl = document.getElementById('g-state');
  const msgEl = document.getElementById('g-msg');
  let board = Array(9).fill('');
  let difficulty = 'hard';
  let locked = false;
  const LINES = [[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]];

  const cells = Array.from({ length: 9 }, (_, i) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'game-cell';
    btn.style.cursor = 'pointer';
    btn.fontSize = '28px';
    btn.addEventListener('click', () => play(i));
    boardEl.appendChild(btn);
    return btn;
  });

  function winner(b) {
    for (const [a, c, d] of LINES) if (b[a] && b[a] === b[c] && b[a] === b[d]) return b[a];
    return b.every(Boolean) ? 'draw' : null;
  }

  function render() {
    cells.forEach((cell, i) => { cell.textContent = board[i]; });
    diffEl.textContent = DIFFS.find((d) => d.key === difficulty).label;
  }

  function chooseMove() {
    const empty = board.map((v, i) => (v ? -1 : i)).filter((i) => i >= 0);
    if (!empty.length) return -1;
    const miss = difficulty === 'hard' ? 0.10 : 0.45;
    if (Math.random() < miss) return empty[Math.floor(Math.random() * empty.length)];
    const findWinning = (mark) => {
      for (const i of empty) {
        board[i] = mark;
        const win = winner(board) === mark;
        board[i] = '';
        if (win) return i;
      }
      return -1;
    };
    const win = findWinning('O');
    if (win >= 0) return win;
    const block = findWinning('X');
    if (block >= 0) return block;
    if (difficulty === 'hard') {
      if (board[4] === '') return 4;
      const corners = [0, 2, 6, 8].filter((i) => board[i] === '');
      if (corners.length) return corners[Math.floor(Math.random() * corners.length)];
      return empty[Math.floor(Math.random() * empty.length)];
    }
    return empty[Math.floor(Math.random() * empty.length)];
  }

  function finish(result) {
    locked = true;
    if (result === 'X') {
      msgEl.textContent = '恭喜获胜！本档胜场 +1';
      msgEl.className = 'game-message win';
      void sdk.submitResult({
        gameKey: 'tictactoe', boardKey: `tictactoe:${difficulty}`, metric: 'wins', delta: 1,
      });
    } else if (result === 'O') {
      msgEl.textContent = 'AI 赢了，再来一局吧';
      msgEl.className = 'game-message lose';
    } else {
      msgEl.textContent = '平局，势均力敌';
      msgEl.className = 'game-message';
    }
    stateEl.textContent = '本局结束';
  }

  function play(i) {
    if (locked || board[i]) return;
    board[i] = 'X';
    render();
    let result = winner(board);
    if (result) { finish(result); return; }
    locked = true;
    stateEl.textContent = 'AI 思考中…';
    setTimeout(() => {
      const ai = chooseMove();
      if (ai >= 0) board[ai] = 'O';
      render();
      result = winner(board);
      if (result) finish(result);
      else { locked = false; stateEl.textContent = '轮到你（X）'; }
    }, 220);
  }

  function reset() {
    board = Array(9).fill('');
    locked = false;
    stateEl.textContent = '你执 X 先手';
    msgEl.textContent = '连成三子即获胜，战胜 AI 会累计到对应难度的胜场榜。';
    msgEl.className = 'game-message';
    render();
  }

  document.getElementById('g-restart').addEventListener('click', reset);
  document.querySelectorAll('.game-board-tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      difficulty = tab.dataset.board.split(':')[1];
      reset();
    });
  });
  reset();
})();
