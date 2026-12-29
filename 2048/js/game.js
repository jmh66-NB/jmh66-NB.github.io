(() => {
  'use strict';
  const sdk = window.GameSdk.setup({
    gameKey: '2048', title: '2048', icon: '🔢',
    subtitle: '方向键 / WASD 或滑动合并数字，冲击最高分',
    boards: [{ key: '2048', label: '2048 · 经典', metric: 'score' }],
  });

  const stage = document.getElementById('game-stage');
  stage.innerHTML = `
    <div class="game-info-row"><span>当前得分 <strong id="g-score">0</strong></span><span>最大方块 <strong id="g-max">2</strong></span></div>
    <div id="g-board" class="game-grid-board" style="grid-template-columns:repeat(4,1fr);max-width:360px;background:rgba(120,130,160,.22);padding:6px;border-radius:14px;"></div>
    <div class="game-controls"><button id="g-restart" class="game-btn primary" type="button">重新开始</button></div>
    <p id="g-msg" class="game-message"></p>`;

  const boardEl = document.getElementById('g-board');
  const scoreEl = document.getElementById('g-score');
  const maxEl = document.getElementById('g-max');
  const msgEl = document.getElementById('g-msg');
  const COLORS = {
    0: 'rgba(120,130,160,.12)', 2: '#eee4da', 4: '#ede0c8', 8: '#f2b179',
    16: '#f59563', 32: '#f67c5f', 64: '#f65e3b', 128: '#edcf72',
    256: '#edcc61', 512: '#edc850', 1024: '#edc53f', 2048: '#edc22e',
  };
  let grid = [];
  let score = 0;
  let submittedScore = 0;
  let saveTimer = null;
  let over = false;

  function emptyGrid() { return Array.from({ length: 4 }, () => [0, 0, 0, 0]); }
  function newCell() {
    const empty = [];
    grid.forEach((row, r) => row.forEach((v, c) => { if (!v) empty.push([r, c]); }));
    if (!empty.length) return;
    const [r, c] = empty[Math.floor(Math.random() * empty.length)];
    grid[r][c] = Math.random() < 0.9 ? 2 : 4;
  }

  function render() {
    boardEl.innerHTML = grid.flat().map((v) => `
      <div class="game-cell" style="background:${COLORS[v] || '#3c3a32'};color:${v > 4 ? '#fff' : 'var(--text)'}">${v || ''}</div>`).join('');
    scoreEl.textContent = score;
    maxEl.textContent = Math.max(...grid.flat());
  }

  function canMove() {
    for (let r = 0; r < 4; r += 1) {
      for (let c = 0; c < 4; c += 1) {
        if (!grid[r][c]) return true;
        if (c < 3 && grid[r][c] === grid[r][c + 1]) return true;
        if (r < 3 && grid[r][c] === grid[r + 1][c]) return true;
      }
    }
    return false;
  }

  function slideLine(line) {
    const parts = line.filter(Boolean);
    let gained = 0;
    const out = [];
    for (let i = 0; i < parts.length; i += 1) {
      if (parts[i] === parts[i + 1]) {
        const merged = parts[i] * 2;
        out.push(merged);
        gained += merged;
        i += 1;
      } else out.push(parts[i]);
    }
    while (out.length < 4) out.push(0);
    return { out, gained };
  }

  function move(direction) {
    if (over) return;
    const before = JSON.stringify(grid);
    let gained = 0;
    for (let i = 0; i < 4; i += 1) {
      let line;
      if (direction === 'left') line = grid[i];
      else if (direction === 'right') line = [...grid[i]].reverse();
      else if (direction === 'up') line = grid.map((row) => row[i]);
      else line = grid.map((row) => row[i]).reverse();
      const result = slideLine(line);
      gained += result.gained;
      if (direction === 'left') grid[i] = result.out;
      else if (direction === 'right') grid[i] = [...result.out].reverse();
      else if (direction === 'up') result.out.forEach((v, r) => { grid[r][i] = v; });
      else result.out.reverse().forEach((v, r) => { grid[r][i] = v; });
    }
    if (JSON.stringify(grid) === before) return;
    score += gained;
    newCell();
    render();
    scheduleSave();
    if (score > submittedScore) {
      submittedScore = score;
      void sdk.submitResult({ gameKey: '2048', boardKey: '2048', metric: 'score', value: score })
        .then((res) => {
          if (res.improved && !res.guest) msgEl.textContent = `新纪录！鸡米花分 +${res.jimihuaPoints}`;
        }).catch(() => {});
    }
    if (!canMove()) {
      over = true;
      msgEl.textContent = `没有可合并的数字了，本局得分 ${score}`;
      msgEl.className = 'game-message lose';
      void sdk.saveProgress('2048', null);
    }
  }

  function scheduleSave() {
    if (over) return;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      void sdk.saveProgress('2048', { grid, score, over });
    }, 400);
  }

  function reset(saved) {
    grid = saved && Array.isArray(saved.grid) && saved.grid.length === 4 ? saved.grid : emptyGrid();
    score = saved && Number(saved.score) ? Number(saved.score) : 0;
    submittedScore = score;
    over = Boolean(saved && saved.over) || !canMove();
    if (!grid.flat().some(Boolean)) { newCell(); newCell(); }
    msgEl.textContent = '';
    msgEl.className = 'game-message';
    render();
  }

  const keys = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down', a: 'left', d: 'right', w: 'up', s: 'down' };
  document.addEventListener('keydown', (event) => {
    const dir = keys[event.key] || keys[event.key.toLowerCase()];
    if (dir && !['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName)) {
      event.preventDefault();
      move(dir);
    }
  });

  let touchStart = null;
  boardEl.addEventListener('touchstart', (e) => {
    touchStart = { x: e.touches[0].clientX, y: e.touches[0].clientY };
  }, { passive: true });
  boardEl.addEventListener('touchend', (e) => {
    if (!touchStart) return;
    const dx = e.changedTouches[0].clientX - touchStart.x;
    const dy = e.changedTouches[0].clientY - touchStart.y;
    if (Math.max(Math.abs(dx), Math.abs(dy)) > 25) {
      move(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up'));
    }
    touchStart = null;
  }, { passive: true });

  document.getElementById('g-restart').addEventListener('click', () => {
    void sdk.saveProgress('2048', null).then(() => reset(null));
  });

  void sdk.loadProgress('2048').then((saved) => reset(saved));
})();
