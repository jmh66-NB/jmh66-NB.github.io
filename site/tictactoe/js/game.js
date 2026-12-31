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
    <div class="tictactoe-game">
      <div class="game-info-row"><span>难度 <strong id="g-diff">困难</strong></span><span>本局 <strong id="g-state">你执 X 先手</strong></span></div>
      <div class="ttt-shell">
        <div id="g-board" class="game-grid-board"></div>
        <svg class="ttt-winline" id="g-winline" viewBox="0 0 300 300" preserveAspectRatio="none" aria-hidden="true">
          <line id="g-winline-el" x1="0" y1="0" x2="0" y2="0"></line>
        </svg>
        <div class="ttt-toast" id="g-toast" aria-live="polite"></div>
      </div>
      <div class="game-controls"><button id="g-restart" class="game-btn primary" type="button">再来一局</button></div>
      <p id="g-msg" class="game-message">连成三子即获胜，战胜 AI 会累计到对应难度的胜场榜。</p>
    </div>`;

  const boardEl = document.getElementById('g-board');
  const diffEl = document.getElementById('g-diff');
  const stateEl = document.getElementById('g-state');
  const msgEl = document.getElementById('g-msg');
  const winLineBox = document.getElementById('g-winline');
  const winLineEl = document.getElementById('g-winline-el');
  const toastEl = document.getElementById('g-toast');
  let board = Array(9).fill('');
  let difficulty = 'hard';
  let locked = false;
  const LINES = [[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]];

  /* ---------------- 表现层（SVG 描边、胜线、提示） ---------------- */
  const SVG_X = '<svg viewBox="0 0 100 100" class="ttt-svg x" aria-hidden="true"><line class="s1" x1="24" y1="24" x2="76" y2="76"/><line class="s2" x1="76" y1="24" x2="24" y2="76"/></svg>';
  const SVG_O = '<svg viewBox="0 0 100 100" class="ttt-svg o" aria-hidden="true"><circle cx="50" cy="50" r="27"/></svg>';
  let currentCombo = null;
  let toastTimer = null;

  const cells = Array.from({ length: 9 }, (_, i) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'game-cell';
    btn.dataset.i = String(i);
    btn.innerHTML = '<span class="ttt-mark" aria-hidden="true"></span><span class="ttt-sr"></span>';
    btn.addEventListener('click', () => play(i));
    boardEl.appendChild(btn);
    return btn;
  });

  function winner(b) {
    for (const [a, c, d] of LINES) if (b[a] && b[a] === b[c] && b[a] === b[d]) return b[a];
    return b.every(Boolean) ? 'draw' : null;
  }

  function winningLine(mark) {
    for (const [a, b, c] of LINES) {
      if (board[a] === mark && board[a] === board[b] && board[a] === board[c]) return [a, b, c];
    }
    return null;
  }

  function render() {
    cells.forEach((cell, i) => {
      const mark = board[i];
      if (cell.dataset.mark === mark) return;
      cell.dataset.mark = mark;
      const markEl = cell.querySelector('.ttt-mark');
      const srEl = cell.querySelector('.ttt-sr');
      cell.classList.toggle('is-filled', !!mark);
      cell.classList.toggle('is-x', mark === 'X');
      cell.classList.toggle('is-o', mark === 'O');
      if (mark === 'X') { markEl.innerHTML = SVG_X; srEl.textContent = 'X'; }
      else if (mark === 'O') { markEl.innerHTML = SVG_O; srEl.textContent = 'O'; }
      else {
        markEl.innerHTML = '';
        srEl.textContent = '';
        cell.classList.remove('is-win', 'is-draw');
      }
    });
    diffEl.textContent = DIFFS.find((d) => d.key === difficulty).label;
  }

  function showToast(text) {
    toastEl.textContent = text;
    toastEl.classList.add('show');
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => toastEl.classList.remove('show'), 1200);
  }

  function drawWinLine(combo) {
    if (!combo) return;
    currentCombo = combo;
    const br = boardEl.getBoundingClientRect();
    if (!br.width) return;
    const a = cells[combo[0]].getBoundingClientRect();
    const c = cells[combo[2]].getBoundingClientRect();
    const x1 = (a.left + a.width / 2 - br.left) / br.width * 300;
    const y1 = (a.top + a.height / 2 - br.top) / br.height * 300;
    const x2 = (c.left + c.width / 2 - br.left) / br.width * 300;
    const y2 = (c.top + c.height / 2 - br.top) / br.height * 300;
    const dx = x2 - x1; const dy = y2 - y1;
    const len = Math.hypot(dx, dy) || 1;
    const ux = dx / len; const uy = dy / len;
    const ext = 20;
    winLineEl.setAttribute('x1', (x1 - ux * ext).toFixed(1));
    winLineEl.setAttribute('y1', (y1 - uy * ext).toFixed(1));
    winLineEl.setAttribute('x2', (x2 + ux * ext).toFixed(1));
    winLineEl.setAttribute('y2', (y2 + uy * ext).toFixed(1));
    const total = len + 2 * ext;
    winLineBox.classList.remove('show');
    winLineEl.style.transition = 'none';
    winLineEl.style.strokeDasharray = total.toFixed(1);
    winLineEl.style.strokeDashoffset = total.toFixed(1);
    void winLineEl.getBoundingClientRect();
    winLineBox.classList.add('show');
    winLineEl.style.transition = '';
    window.requestAnimationFrame(() => { winLineEl.style.strokeDashoffset = '0'; });
  }

  function hideWinLine() {
    currentCombo = null;
    winLineBox.classList.remove('show');
    winLineEl.style.strokeDashoffset = '0';
  }

  /* ---------------- 规则层（原样保留） ---------------- */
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

    if (result === 'X' || result === 'O') {
      const combo = winningLine(result);
      if (combo) {
        currentCombo = combo;
        combo.forEach((i) => cells[i].classList.add('is-win'));
        drawWinLine(combo);
      }
      showToast(result === 'X' ? '三连成功！' : '电脑三连');
    } else {
      cells.forEach((c) => c.classList.add('is-draw'));
      showToast('平局');
    }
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
    hideWinLine();
    toastEl.classList.remove('show');
    render();
  }

  document.getElementById('g-restart').addEventListener('click', reset);
  document.querySelectorAll('.game-board-tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      difficulty = tab.dataset.board.split(':')[1];
      reset();
    });
  });
  window.addEventListener('resize', () => { if (currentCombo) drawWinLine(currentCombo); });
  reset();
})();
