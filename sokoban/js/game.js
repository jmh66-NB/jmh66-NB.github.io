(() => {
  'use strict';
  const LEVELS = window.SOKOBAN_LEVELS || [];
  const boardKeys = LEVELS.map((_, i) => `sokoban:${String(i + 1).padStart(2, '0')}`);
  let activeLevel = 0;
  const sdk = window.GameSdk.setup({
    gameKey: 'sokoban', title: '推箱子', icon: '📦',
    subtitle: '10 个由易到难的关卡，每关单独记录最快通关时间并上榜',
    boards: LEVELS.map((_, i) => ({
      key: boardKeys[i], label: `第 ${i + 1} 关`, metric: 'time',
    })),
    metric: 'time',
    format: (v) => `${(v / 1000).toFixed(2)} 秒`,
  });

  const stage = document.getElementById('game-stage');
  stage.innerHTML = `
    <div class="game-info-row"><span>关卡 <strong id="g-level">1 / 10</strong></span><span>步数 <strong id="g-moves">0</strong></span><span>用时 <strong id="g-time">0.0 秒</strong></span></div>
    <div id="g-levels" class="game-level-list"></div>
    <div id="g-board" class="game-grid-board"></div>
    <div class="game-controls">
      <button id="g-undo" class="game-btn" type="button">撤销一步</button>
      <button id="g-reset" class="game-btn" type="button">重置本关</button>
    </div>
    <div class="game-dpad" aria-label="移动控制">
      <button class="up" data-dir="up" type="button">↑</button>
      <button class="left" data-dir="left" type="button">←</button>
      <button class="down" data-dir="down" type="button">↓</button>
      <button class="right" data-dir="right" type="button">→</button>
    </div>
    <p id="g-msg" class="game-message">把所有箱子推到目标点上即可通关；每关单独计时与排行。</p>`;

  const boardEl = document.getElementById('g-board');
  const levelsEl = document.getElementById('g-levels');
  const levelLabel = document.getElementById('g-level');
  const movesEl = document.getElementById('g-moves');
  const timeEl = document.getElementById('g-time');
  const msgEl = document.getElementById('g-msg');
  let rows = [];
  let history = [];
  let moves = 0;
  let cleared = new Set();
  let startTime = null;
  let elapsed = 0;
  let ticker = null;
  let solved = false;
  let saveTimer = null;

  function parseLevel(text) {
    return text.split('\n').map((line) => line.split(''));
  }
  function findPlayer() {
    for (let r = 0; r < rows.length; r += 1) for (let c = 0; c < rows[r].length; c += 1) {
      if (rows[r][c] === '@' || rows[r][c] === '+') return [r, c];
    }
    return null;
  }
  function isSolved() {
    return !rows.some((row) => row.includes('$'));
  }
  function currentMs() {
    return elapsed + (startTime != null ? Date.now() - startTime : 0);
  }

  function renderLevels() {
    levelsEl.innerHTML = LEVELS.map((_, i) => `
      <button type="button" class="game-level-btn ${i === activeLevel ? 'is-active' : ''} ${cleared.has(i) ? 'is-cleared' : ''}" data-level="${i}">${i + 1}</button>`).join('');
    levelsEl.querySelectorAll('[data-level]').forEach((btn) => {
      btn.addEventListener('click', () => switchLevel(Number(btn.dataset.level)));
    });
  }

  function render() {
    const cols = rows[0] ? rows[0].length : 1;
    boardEl.style.gridTemplateColumns = `repeat(${cols}, 1fr)`;
    boardEl.style.maxWidth = `${Math.min(cols * 36, 420)}px`;
    boardEl.innerHTML = rows.flat().map((ch) => {
      const cls = ch === '#' ? 'game-cell' : 'game-cell';
      const bg = ch === '#' ? 'rgba(30,41,59,.85)' : (ch === '.' || ch === '*' || ch === '+') ? 'rgba(99,102,241,.24)' : 'rgba(120,130,160,.12)';
      const icon = { '$': '📦', '*': '📦', '@': '🙂', '+': '🙂', '.': '•' }[ch] || '';
      return `<div class="${cls}" style="background:${bg};font-size:${cols > 10 ? 15 : 19}px">${icon}</div>`;
    }).join('');
    levelLabel.textContent = `${activeLevel + 1} / ${LEVELS.length}`;
    movesEl.textContent = moves;
    timeEl.textContent = `${(currentMs() / 1000).toFixed(1)} 秒`;
    renderLevels();
  }

  function scheduleSave() {
    if (solved) return;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      void sdk.saveProgress('sokoban', {
        activeLevel, rows, moves, elapsed: currentMs(), cleared: [...cleared],
      });
    }, 450);
  }

  function stopTicker() {
    clearInterval(ticker);
    ticker = null;
    if (startTime != null) { elapsed += Date.now() - startTime; startTime = null; }
  }

  function startTicker() {
    if (ticker) return;
    startTime = Date.now();
    ticker = setInterval(() => { timeEl.textContent = `${(currentMs() / 1000).toFixed(1)} 秒`; }, 200);
  }

  function win() {
    solved = true;
    stopTicker();
    const ms = Math.max(200, Math.round(currentMs()));
    cleared.add(activeLevel);
    msgEl.textContent = `第 ${activeLevel + 1} 关通关！用时 ${(ms / 1000).toFixed(2)} 秒，共 ${moves} 步`;
    msgEl.className = 'game-message win';
    void sdk.submitResult({
      gameKey: 'sokoban', boardKey: boardKeys[activeLevel], metric: 'time', value: ms,
    }).then((res) => {
      if (!res.guest && res.improved) {
        msgEl.textContent += ` · 新纪录，鸡米花分 +${res.jimihuaPoints}`;
      }
    }).catch(() => {});
    const next = { activeLevel, rows, moves, elapsed, cleared: [...cleared] };
    void sdk.saveProgress('sokoban', next);
    render();
    if (activeLevel + 1 < LEVELS.length) {
      setTimeout(() => {
        if (solved && activeLevel + 1 < LEVELS.length) switchLevel(activeLevel + 1);
      }, 1800);
    }
  }

  function move(dir) {
    if (solved || !rows.length) return;
    const player = findPlayer();
    if (!player) return;
    const delta = { up: [-1, 0], down: [1, 0], left: [0, -1], right: [0, 1] }[dir];
    const r = player[0] + delta[0]; const c = player[1] + delta[1];
    if (rows[r] == null || rows[r][c] == null || rows[r][c] === '#') return;
    const target = rows[r][c];
    if (target === '$' || target === '*') {
      const br = r + delta[0]; const bc = c + delta[1];
      if (rows[br] == null || ![' ', '.'].includes(rows[br][bc])) return;
      history.push(rows.map((row) => [...row]));
      rows[br][bc] = rows[br][bc] === '.' ? '*' : '$';
      rows[r][c] = rows[r][c] === '.' ? '+' : '@';
      rows[player[0]][player[1]] = ' ';
    } else {
      history.push(rows.map((row) => [...row]));
      rows[r][c] = target === '.' ? '+' : '@';
      rows[player[0]][player[1]] = rows[player[0]][player[1]] === '+' ? '.' : ' ';
    }
    moves += 1;
    startTicker();
    if (isSolved()) win();
    else { render(); scheduleSave(); }
  }

  function switchLevel(index) {
    if (!LEVELS[index]) return;
    stopTicker();
    activeLevel = index;
    rows = parseLevel(LEVELS[index]);
    history = [];
    moves = 0;
    elapsed = 0;
    solved = false;
    msgEl.textContent = `第 ${index + 1} 关：把所有箱子推到圆点目标上。`;
    msgEl.className = 'game-message';
    render();
    scheduleSave();
    const tabs = document.querySelectorAll('.game-board-tab');
    if (tabs[index]) tabs[index].click();
  }

  function undo() {
    if (!history.length || solved) return;
    rows = history.pop();
    moves = Math.max(0, moves - 1);
    render();
    scheduleSave();
  }

  const keys = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', w: 'up', s: 'down', a: 'left', d: 'right' };
  document.addEventListener('keydown', (e) => {
    const dir = keys[e.key] || keys[e.key.toLowerCase()];
    if (dir && !['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName)) {
      e.preventDefault(); move(dir);
    }
  });
  document.querySelectorAll('[data-dir]').forEach((btn) => btn.addEventListener('click', () => move(btn.dataset.dir)));
  document.getElementById('g-undo').addEventListener('click', undo);
  document.getElementById('g-reset').addEventListener('click', () => switchLevel(activeLevel));
  document.querySelectorAll('.game-board-tab').forEach((tab, index) => {
    tab.addEventListener('click', () => {
      if (index !== activeLevel) switchLevel(index);
    });
  });
  window.addEventListener('visibilitychange', () => {
    if (document.hidden && !solved && rows.length) {
      void sdk.saveProgress('sokoban', { activeLevel, rows, moves, elapsed: currentMs(), cleared: [...cleared] });
    }
  });

  void sdk.loadProgress('sokoban').then((saved) => {
    cleared = new Set(saved && Array.isArray(saved.cleared) ? saved.cleared : []);
    if (saved && Array.isArray(saved.rows) && saved.rows.length && LEVELS[saved.activeLevel || 0]) {
      activeLevel = Number(saved.activeLevel) || 0;
      rows = saved.rows;
      moves = Number(saved.moves) || 0;
      elapsed = Number(saved.elapsed) || 0;
      solved = isSolved();
      render();
      const tabs = document.querySelectorAll('.game-board-tab');
      if (tabs[activeLevel]) tabs[activeLevel].click();
      msgEl.textContent = `已恢复第 ${activeLevel + 1} 关进度`;
    } else switchLevel(0);
  });
})();
