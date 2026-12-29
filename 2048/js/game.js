/* 2048 精细玩法版：保留站点 GameSdk 登录态、游客规则、成绩与排行榜 */
(() => {
  'use strict';

  const SIZE = 4;
  const MOVE_MS = 140;

  const PUZZLES = [
    {
      id: 'warmup',
      name: '热身残局',
      desc: '斜向递进的阵列里藏着连锁，顺手合成 256。',
      goal: { type: 'tile', value: 256 },
      maxMoves: 30,
      board: [
        [2, 4, 8, 16],
        [4, 8, 16, 32],
        [8, 16, 32, 64],
        [16, 32, 64, 0],
      ],
    },
    {
      id: 'last-stand',
      name: '背水一战',
      desc: '棋盘几乎塞满，只剩一个空位。抓住唯一的缝隙，冲一个 256 出来。',
      goal: { type: 'tile', value: 256 },
      maxMoves: 40,
      board: [
        [64, 64, 32, 16],
        [8, 16, 32, 64],
        [64, 32, 16, 8],
        [16, 8, 4, 0],
      ],
    },
    {
      id: 'razor-edge',
      name: '生死一线',
      desc: '2 和 4 交错成死结，只有一个空位，稳住阵脚撑满 24 步。',
      goal: { type: 'survive' },
      maxMoves: 24,
      board: [
        [2, 4, 2, 4],
        [4, 2, 4, 2],
        [2, 4, 2, 4],
        [4, 2, 4, 0],
      ],
    },
  ];

  const sdk = window.GameSdk.setup({
    gameKey: '2048',
    title: '2048',
    icon: '🔢',
    subtitle: '方向键 / WASD 或滑动合并数字，冲击最高分',
    boards: [{ key: '2048', label: '2048 · 经典', metric: 'score' }],
  });

  const stage = document.getElementById('game-stage');
  stage.innerHTML = `
    <div class="g2048" id="g-root">
      <div class="g2048-bar">
        <div class="g2048-tabs">
          <button type="button" class="g2048-tab is-active" id="g-tab-classic">经典 2048</button>
          <button type="button" class="g2048-tab" id="g-tab-puzzle">残局挑战</button>
        </div>
        <div class="g2048-actions">
          <button type="button" class="g2048-btn ghost" id="g-undo" disabled>撤销</button>
          <button type="button" class="g2048-btn" id="g-new">新游戏</button>
        </div>
      </div>

      <div class="g2048-puzzles" id="g-puzzles" hidden>
        <div class="g2048-pz-head">
          <h2>残局挑战</h2>
          <span class="g2048-pz-progress" id="g-pz-progress">已通关 0 / ${PUZZLES.length}</span>
        </div>
        <div class="g2048-pz-list" id="g-pz-list"></div>
      </div>

      <div id="g-play">
        <div class="g2048-scores">
          <div class="g2048-score-box">
            <span class="label">分数</span>
            <strong id="g-score">0</strong>
            <span class="g2048-plus" id="g-plus" aria-hidden="true"></span>
          </div>
          <div class="g2048-score-box">
            <span class="label">最高</span>
            <strong id="g-best">0</strong>
          </div>
        </div>
        <p class="g2048-sub" id="g-sub">合并相同数字，拼出 2048</p>
        <div class="g2048-board" id="g-board" aria-label="2048 棋盘">
          <div class="g2048-grid" id="g-grid" aria-hidden="true"></div>
          <div class="g2048-tiles" id="g-tiles"></div>
          <div class="g2048-overlay" id="g-overlay">
            <div class="g2048-panel" role="dialog" aria-modal="true" aria-labelledby="g-ov-title">
              <h2 id="g-ov-title">游戏结束</h2>
              <p id="g-ov-sub"></p>
              <div class="g2048-panel-actions">
                <button type="button" class="g2048-btn" id="g-ov-a"></button>
                <button type="button" class="g2048-btn ghost" id="g-ov-b"></button>
              </div>
            </div>
          </div>
        </div>
        <p class="g2048-foot">方向键 / WASD 移动 · 触屏滑动 · 进度自动保存</p>
        <p id="g-msg" class="game-message"></p>
      </div>

      <div class="g2048-modal" id="g-modal" aria-hidden="true">
        <div class="g2048-modal-card" role="dialog" aria-modal="true" aria-labelledby="g-modal-title">
          <h2 id="g-modal-title"></h2>
          <p id="g-modal-text"></p>
          <div class="g2048-modal-actions" id="g-modal-actions"></div>
          <button type="button" class="g2048-link-btn" id="g-modal-close">取消</button>
        </div>
      </div>
    </div>`;

  const $ = (id) => document.getElementById(id);
  const boardEl = $('g-board');
  const gridEl = $('g-grid');
  const tilesEl = $('g-tiles');
  const scoreEl = $('g-score');
  const scoreBoxEl = scoreEl.closest('.g2048-score-box');
  const bestEl = $('g-best');
  const plusEl = $('g-plus');
  const overlayEl = $('g-overlay');
  const ovTitle = $('g-ov-title');
  const ovSub = $('g-ov-sub');
  const ovA = $('g-ov-a');
  const ovB = $('g-ov-b');
  const undoBtn = $('g-undo');
  const newBtn = $('g-new');
  const subEl = $('g-sub');
  const msgEl = $('g-msg');
  const tabClassic = $('g-tab-classic');
  const tabPuzzle = $('g-tab-puzzle');
  const puzzlesEl = $('g-puzzles');
  const playEl = $('g-play');
  const pzList = $('g-pz-list');
  const pzProgress = $('g-pz-progress');
  const modalEl = $('g-modal');
  const modalTitle = $('g-modal-title');
  const modalText = $('g-modal-text');
  const modalActions = $('g-modal-actions');
  const modalClose = $('g-modal-close');

  let grid = emptyGrid();
  let cells = [];
  let score = 0;
  let submittedScore = 0;
  let best = 0;
  let uid = 0;
  let busy = false;
  let ready = false;
  let timer = 0;
  let saveTimer = 0;
  let status = 'playing'; // playing | won | over | done
  let wonOnce = false;
  let history = null;
  let pendingDir = null;
  let bumpTimer = 0;
  let mode = 'classic'; // classic | puzzle
  let view = 'play'; // play | puzzles
  let puzzle = null;
  let movesUsed = 0;
  let puzzlesDone = {};
  let classicState = null;
  let overlayActions = { a: null, b: null };
  let modalOpen = false;
  let modalCancelFn = null;

  for (let i = 0; i < SIZE * SIZE; i += 1) {
    const el = document.createElement('div');
    el.className = 'g2048-cell';
    gridEl.appendChild(el);
    cells.push(el);
  }

  /* ---------------- 状态与 SDK 存储 ---------------- */

  function emptyGrid() {
    return Array.from({ length: SIZE }, () => [null, null, null, null]);
  }

  function validValues(vals) {
    if (!Array.isArray(vals) || vals.length !== SIZE) return false;
    let count = 0;
    for (let r = 0; r < SIZE; r += 1) {
      const row = vals[r];
      if (!Array.isArray(row) || row.length !== SIZE) return false;
      for (let c = 0; c < SIZE; c += 1) {
        const v = row[c];
        if (typeof v !== 'number' || Math.floor(v) !== v) return false;
        if (v === 0) continue;
        if (v < 2 || v > 131072 || (v & (v - 1)) !== 0) return false;
        count += 1;
      }
    }
    return count > 0;
  }

  function playableValues(vals) {
    for (let r = 0; r < SIZE; r += 1) {
      for (let c = 0; c < SIZE; c += 1) {
        const v = vals[r][c];
        if (!v) return true;
        if (c + 1 < SIZE && vals[r][c + 1] === v) return true;
        if (r + 1 < SIZE && vals[r + 1][c] === v) return true;
      }
    }
    return false;
  }

  function snapshot() {
    return {
      values: grid.map((row) => row.map((t) => (t ? t.value : 0))),
      score,
      wonOnce,
      movesUsed,
    };
  }

  function normalizeSaved(saved) {
    if (!saved) return null;
    const puzzlesDone = saved.puzzlesDone && typeof saved.puzzlesDone === 'object' ? saved.puzzlesDone : {};
    let values = saved.values;
    if (!values && Array.isArray(saved.grid) && saved.grid.length === SIZE) {
      values = saved.grid.map((row) => (Array.isArray(row) ? row.map((v) => Number(v) || 0) : []));
    }
    if (!validValues(values) || !playableValues(values)) {
      return Object.keys(puzzlesDone).length ? { v: 2, values: null, score: 0, status: 'playing', history: null, wonOnce: false, puzzlesDone } : null;
    }
    if (typeof saved.score !== 'number' || saved.score < 0) return null;
    let statusValue = saved.status;
    if (!statusValue) statusValue = saved.over ? 'over' : 'playing';
    if (statusValue !== 'playing' && statusValue !== 'won' && statusValue !== 'over') statusValue = 'playing';
    let hist = null;
    if (saved.history && validValues(saved.history.values) && typeof saved.history.score === 'number') {
      hist = {
        values: saved.history.values,
        score: saved.history.score,
        wonOnce: Boolean(saved.history.wonOnce),
        movesUsed: Number(saved.history.movesUsed) || 0,
      };
    }
    return {
      v: 2,
      values,
      score: saved.score,
      wonOnce: Boolean(saved.wonOnce),
      status: statusValue,
      history: hist,
      puzzlesDone,
    };
  }

  function saveStateNow() {
    if (mode !== 'classic') return;
    if (status === 'over') {
      classicState = null;
      void sdk.saveProgress('2048', null).catch(() => {});
      return;
    }
    const state = {
      ...snapshot(),
      v: 2,
      status,
      puzzlesDone,
    };
    classicState = state;
    void sdk.saveProgress('2048', state).catch(() => {});
  }

  function scheduleSave() {
    window.clearTimeout(saveTimer);
    saveTimer = window.setTimeout(saveStateNow, 300);
  }

  function refreshBest() {
    bestEl.textContent = best > 0 ? String(best) : '0';
  }

  async function loadBest() {
    try {
      const value = await sdk.getBest('2048', 'score');
      best = Number(value) > 0 ? Number(value) : 0;
    } catch {
      best = 0;
    }
    refreshBest();
  }

  function submitScoreIfNeeded() {
    if (mode !== 'classic' || score <= submittedScore) return;
    submittedScore = score;
    void sdk.submitResult({
      gameKey: '2048',
      boardKey: '2048',
      metric: 'score',
      value: score,
    }).then((res) => {
      if (res && res.stat && Number(res.stat.bestValue) > best) {
        best = Number(res.stat.bestValue);
        refreshBest();
      }
      if (res && res.improved && !res.guest) {
        msgEl.textContent = `新纪录！鸡米花分 +${res.jimihuaPoints || 0}`;
      }
      setTimeout(() => { void sdk.refreshBoard(); }, 150);
    }).catch(() => {});
  }

  /* ---------------- 棋盘渲染（百分比定位，缩放自动对齐） ---------------- */

  function placeTile(t, animate) {
    if (!t || !t.el) return;
    if (!animate) t.el.classList.add('no-anim');
    t.el.style.setProperty('--r', String(t.row));
    t.el.style.setProperty('--c', String(t.col));
    if (!animate) {
      void t.el.offsetWidth;
      t.el.classList.remove('no-anim');
    }
  }

  function updateLook(t) {
    t.el.dataset.value = t.value > 2048 ? 'super' : String(t.value);
    t.el.dataset.len = String(Math.min(6, String(t.value).length));
    t.inner.textContent = String(t.value);
  }

  function createTile(row, col, value, appear) {
    const el = document.createElement('div');
    el.className = 'g2048-tile';
    const inner = document.createElement('div');
    inner.className = 'inner';
    el.appendChild(inner);
    const t = { id: ++uid, row, col, value, el, inner };
    updateLook(t);
    if (appear) el.classList.add('appear');
    tilesEl.appendChild(el);
    placeTile(t, false);
    return t;
  }

  function renderValues(values, appear) {
    tilesEl.innerHTML = '';
    grid = emptyGrid();
    if (!values) return;
    for (let r = 0; r < SIZE; r += 1) {
      for (let c = 0; c < SIZE; c += 1) {
        const v = values[r][c];
        if (v) grid[r][c] = createTile(r, c, v, appear);
      }
    }
  }

  /* 撤销时复用已有方块，让它们平滑滑回原位 */
  function animateToValues(values) {
    const pool = [];
    for (let r = 0; r < SIZE; r += 1) {
      for (let c = 0; c < SIZE; c += 1) {
        if (grid[r][c]) pool.push(grid[r][c]);
      }
    }
    const next = emptyGrid();
    for (let r = 0; r < SIZE; r += 1) {
      for (let c = 0; c < SIZE; c += 1) {
        const v = values[r][c];
        if (!v) continue;
        let idx = pool.findIndex((t) => t.value === v && t.row === r && t.col === c);
        if (idx < 0) idx = pool.findIndex((t) => t.value === v);
        let t;
        if (idx >= 0) {
          t = pool.splice(idx, 1)[0];
          t.row = r;
          t.col = c;
          t.el.classList.remove('appear');
          placeTile(t, true);
        } else {
          t = createTile(r, c, v, true);
        }
        next[r][c] = t;
      }
    }
    for (const t of pool) t.el.remove();
    grid = next;
  }

  function bumpBoard(dir) {
    boardEl.style.setProperty('--bx', dir === 'left' ? '-5px' : dir === 'right' ? '5px' : '0px');
    boardEl.style.setProperty('--by', dir === 'up' ? '-5px' : dir === 'down' ? '5px' : '0px');
    boardEl.classList.remove('is-bump');
    void boardEl.offsetWidth;
    boardEl.classList.add('is-bump');
    window.clearTimeout(bumpTimer);
    bumpTimer = window.setTimeout(() => boardEl.classList.remove('is-bump'), 160);
  }

  /* ---------------- 玩法规则 ---------------- */

  function addRandomTile() {
    const empty = [];
    for (let r = 0; r < SIZE; r += 1) {
      for (let c = 0; c < SIZE; c += 1) {
        if (!grid[r][c]) empty.push([r, c]);
      }
    }
    if (!empty.length) return null;
    const spot = empty[Math.floor(Math.random() * empty.length)];
    const t = createTile(spot[0], spot[1], Math.random() < 0.9 ? 2 : 4, true);
    grid[spot[0]][spot[1]] = t;
    return t;
  }

  function movesAvailable() {
    for (let r = 0; r < SIZE; r += 1) {
      for (let c = 0; c < SIZE; c += 1) {
        const t = grid[r][c];
        if (!t) return true;
        if (c + 1 < SIZE && grid[r][c + 1] && grid[r][c + 1].value === t.value) return true;
        if (r + 1 < SIZE && grid[r + 1][c] && grid[r + 1][c].value === t.value) return true;
      }
    }
    return false;
  }

  function applyScore(gained) {
    score += gained;
    scoreEl.textContent = String(score);
    if (score > best) {
      best = score;
      refreshBest();
    }
    plusEl.textContent = `+${gained}`;
    plusEl.classList.remove('show');
    void plusEl.offsetWidth;
    plusEl.classList.add('show');
    if (scoreBoxEl) {
      scoreBoxEl.classList.remove('bump');
      void scoreBoxEl.offsetWidth;
      scoreBoxEl.classList.add('bump');
    }
    submitScoreIfNeeded();
  }

  function maxValue() {
    let maxVal = 0;
    for (let r = 0; r < SIZE; r += 1) {
      for (let c = 0; c < SIZE; c += 1) {
        if (grid[r][c] && grid[r][c].value > maxVal) maxVal = grid[r][c].value;
      }
    }
    return maxVal;
  }

  function tryMove(dir) {
    if (busy || !ready || view !== 'play' || status !== 'playing') return;

    const before = snapshot();
    const newGrid = emptyGrid();
    const movedTiles = [];
    const merges = [];
    let gained = 0;
    let moved = false;

    for (let i = 0; i < SIZE; i += 1) {
      const line = [];
      for (let j = 0; j < SIZE; j += 1) {
        let r, c;
        if (dir === 'left') { r = i; c = j; }
        else if (dir === 'right') { r = i; c = SIZE - 1 - j; }
        else if (dir === 'up') { r = j; c = i; }
        else { r = SIZE - 1 - j; c = i; }
        line.push([r, c]);
      }

      const items = [];
      for (let k = 0; k < line.length; k += 1) {
        const t = grid[line[k][0]][line[k][1]];
        if (!t) continue;
        const last = items[items.length - 1];
        if (last && last.sources.length === 1 && last.value === t.value) {
          last.value *= 2;
          last.sources.push(t);
        } else {
          items.push({ value: t.value, sources: [t] });
        }
      }

      for (let n = 0; n < items.length; n += 1) {
        const item = items[n];
        const tr = line[n][0];
        const tc = line[n][1];
        if (item.sources.length === 1) {
          const one = item.sources[0];
          if (one.row !== tr || one.col !== tc) moved = true;
          one.row = tr;
          one.col = tc;
          newGrid[tr][tc] = one;
          movedTiles.push(one);
        } else {
          const keep = item.sources[0];
          const drop = item.sources[1];
          keep.row = tr;
          keep.col = tc;
          drop.row = tr;
          drop.col = tc;
          newGrid[tr][tc] = keep;
          movedTiles.push(keep, drop);
          merges.push({ keep, drop, value: item.value });
          gained += item.value;
          moved = true;
        }
      }
    }

    if (!moved) {
      bumpBoard(dir);
      return;
    }

    history = before;
    grid = newGrid;
    busy = true;
    for (let m = 0; m < movedTiles.length; m += 1) placeTile(movedTiles[m], true);

    timer = window.setTimeout(() => {
      for (let a = 0; a < merges.length; a += 1) {
        const mg = merges[a];
        mg.drop.el.remove();
        mg.keep.value = mg.value;
        mg.keep.el.classList.remove('appear');
        updateLook(mg.keep);
        mg.keep.inner.classList.remove('merged');
        void mg.keep.inner.offsetWidth;
        mg.keep.inner.classList.add('merged');
      }

      addRandomTile();
      if (gained > 0) applyScore(gained);
      if (mode === 'puzzle') movesUsed += 1;
      undoBtn.disabled = !history;
      busy = false;

      const maxVal = maxValue();
      if (mode === 'classic') {
        if (maxVal >= 2048 && !wonOnce) {
          wonOnce = true;
          status = 'won';
          showWinOverlay();
          scheduleSave();
        } else if (!movesAvailable()) {
          status = 'over';
          showLoseOverlay();
          scheduleSave();
        } else {
          scheduleSave();
        }
      } else if (puzzle) {
        updateSub();
        const cleared = puzzle.goal.type === 'tile'
          ? maxVal >= puzzle.goal.value
          : movesUsed >= puzzle.maxMoves;
        if (cleared) {
          status = 'done';
          markPuzzleDone(puzzle.id, movesUsed);
          showPuzzleWinOverlay();
        } else if (movesUsed >= puzzle.maxMoves || !movesAvailable()) {
          status = 'done';
          showPuzzleFailOverlay();
        }
      }

      const pd = pendingDir;
      pendingDir = null;
      if (pd && status === 'playing' && view === 'play') tryMove(pd);
    }, MOVE_MS);
  }

  function requestDir(dir) {
    if (!ready || view !== 'play' || status !== 'playing') return;
    if (busy) { pendingDir = dir; return; }
    tryMove(dir);
  }

  /* ---------------- 弹层 ---------------- */

  function showOverlay(title, sub, actions) {
    ovTitle.textContent = title;
    ovSub.textContent = sub;
    ovA.textContent = actions.a.label;
    ovB.textContent = actions.b.label;
    ovB.hidden = Boolean(actions.b.hidden);
    overlayActions = { a: actions.a.fn || null, b: actions.b.fn || null };
    overlayEl.classList.add('show');
  }

  function hideOverlay() {
    overlayEl.classList.remove('show');
    overlayActions = { a: null, b: null };
  }

  function showWinOverlay() {
    showOverlay('你赢了！', `已合成 2048 · 本局得分 ${score}`, {
      a: { label: '继续挑战', fn: continueAfterWin },
      b: { label: '再来一局', fn: () => startClassic(true) },
    });
  }

  function showLoseOverlay() {
    showOverlay('游戏结束', `本局得分 ${score} · 最高 ${best}`, {
      a: { label: '再来一局', fn: () => startClassic(true) },
      b: { label: '撤销一步', fn: undo, hidden: !history },
    });
  }

  function showPuzzleWinOverlay() {
    const p = puzzle;
    if (!p) return;
    const idx = PUZZLES.indexOf(p);
    const next = idx >= 0 && idx + 1 < PUZZLES.length ? PUZZLES[idx + 1] : null;
    showOverlay('挑战成功！', `${p.name} · 用了 ${movesUsed} 步`, next
      ? {
        a: { label: `下一关：${next.name}`, fn: () => startPuzzle(next.id) },
        b: { label: '再玩一次', fn: () => startPuzzle(p.id) },
      }
      : {
        a: { label: '返回残局列表', fn: goPuzzleList },
        b: { label: '返回经典模式', fn: switchToClassic },
      });
  }

  function showPuzzleFailOverlay() {
    const p = puzzle;
    if (!p) return;
    const reason = !movesAvailable() ? '棋盘已无路可走' : '步数已用尽';
    showOverlay('挑战失败', `${reason} · 目标：${goalBrief(p)}`, {
      a: { label: '再试一次', fn: () => startPuzzle(p.id) },
      b: { label: '返回残局列表', fn: goPuzzleList },
    });
  }

  function goalBrief(p) {
    return p.goal.type === 'tile' ? `合成 ${p.goal.value}` : `存活 ${p.maxMoves} 步`;
  }

  function goalLine(p) {
    return p.goal.type === 'tile'
      ? `目标：合成 ${p.goal.value} · 限 ${p.maxMoves} 步`
      : `目标：撑满 ${p.maxMoves} 步`;
  }

  function openModal(opts) {
    modalTitle.textContent = opts.title;
    modalText.textContent = opts.text || '';
    modalText.hidden = !opts.text;
    modalActions.innerHTML = '';
    let first = null;
    opts.actions.forEach((a) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'g2048-btn' + (a.ghost ? ' ghost' : '');
      btn.textContent = a.label;
      btn.addEventListener('click', () => {
        if (a.fn) a.fn(); else closeModal();
      });
      modalActions.appendChild(btn);
      if (!first) first = btn;
    });
    modalCancelFn = opts.cancel ? (opts.cancel.fn || closeModal) : null;
    modalClose.textContent = opts.cancel ? (opts.cancel.label || '取消') : '取消';
    modalClose.hidden = !opts.cancel;
    modalEl.classList.add('show');
    modalEl.setAttribute('aria-hidden', 'false');
    modalOpen = true;
    if (first) { try { first.focus(); } catch { /* ignore */ } }
  }

  function closeModal() {
    if (!modalOpen) return;
    modalOpen = false;
    modalCancelFn = null;
    modalEl.classList.remove('show');
    modalEl.setAttribute('aria-hidden', 'true');
    modalActions.innerHTML = '';
  }

  /* ---------------- 流程控制 ---------------- */

  function findPuzzle(id) {
    return PUZZLES.find((p) => p.id === id) || null;
  }

  function updateSub() {
    if (mode === 'puzzle' && puzzle) {
      const left = Math.max(0, puzzle.maxMoves - movesUsed);
      subEl.textContent = puzzle.goal.type === 'tile'
        ? `目标 合成 ${puzzle.goal.value} · 剩余 ${left} 步`
        : `目标 撑过 ${puzzle.maxMoves} 步 · 剩余 ${left} 步`;
    } else {
      subEl.textContent = '合并相同数字，拼出 2048';
    }
  }

  function setView(name) {
    view = name;
    puzzlesEl.hidden = name !== 'puzzles';
    playEl.hidden = name === 'puzzles';
    tabClassic.classList.toggle('is-active', name === 'play' && mode === 'classic');
    tabPuzzle.classList.toggle('is-active', name === 'puzzles' || mode === 'puzzle');
  }

  function markPuzzleDone(id, used) {
    if (!puzzlesDone[id] || used < puzzlesDone[id]) {
      puzzlesDone[id] = used;
      if (classicState) {
        classicState.puzzlesDone = puzzlesDone;
        void sdk.saveProgress('2048', classicState).catch(() => {});
      } else {
        void sdk.saveProgress('2048', { v: 2, puzzlesDone }).catch(() => {});
      }
    }
  }

  function renderPuzzleList() {
    pzList.innerHTML = '';
    let count = 0;
    PUZZLES.forEach((p) => {
      const item = document.createElement('article');
      item.className = 'g2048-pz-item';

      const mini = document.createElement('div');
      mini.className = 'g2048-mini';
      mini.setAttribute('aria-hidden', 'true');
      for (let r = 0; r < SIZE; r += 1) {
        for (let c = 0; c < SIZE; c += 1) {
          const cell = document.createElement('i');
          const v = p.board[r][c];
          if (v) {
            cell.dataset.v = v > 512 ? '512' : String(v);
            cell.textContent = String(v);
          }
          mini.appendChild(cell);
        }
      }

      const info = document.createElement('div');
      info.className = 'g2048-pz-info';
      const nameRow = document.createElement('div');
      nameRow.className = 'g2048-pz-name';
      const nameTxt = document.createElement('span');
      nameTxt.textContent = p.name;
      nameRow.appendChild(nameTxt);
      if (puzzlesDone[p.id]) {
        const badge = document.createElement('span');
        badge.className = 'g2048-pz-badge';
        badge.textContent = `已通关 · 最佳 ${puzzlesDone[p.id]} 步`;
        nameRow.appendChild(badge);
        count += 1;
      }
      const desc = document.createElement('p');
      desc.className = 'g2048-pz-desc';
      desc.textContent = p.desc;
      const goal = document.createElement('p');
      goal.className = 'g2048-pz-goal';
      goal.textContent = goalLine(p);
      info.append(nameRow, desc, goal);

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'g2048-btn';
      btn.textContent = puzzlesDone[p.id] ? '再玩一次' : '开始挑战';
      btn.addEventListener('click', () => startPuzzle(p.id));

      item.append(mini, info, btn);
      pzList.appendChild(item);
    });
    pzProgress.textContent = `已通关 ${count} / ${PUZZLES.length}`;
  }

  function goPuzzleList() {
    if (busy) return;
    hideOverlay();
    renderPuzzleList();
    setView('puzzles');
  }

  function switchToClassic() {
    if (busy) return;
    hideOverlay();
    restoreClassic();
  }

  function applyClassicState(state, submitExisting) {
    window.clearTimeout(timer);
    busy = false;
    pendingDir = null;
    mode = 'classic';
    puzzle = null;
    movesUsed = 0;
    score = state ? state.score : 0;
    submittedScore = submitExisting ? score : 0;
    wonOnce = Boolean(state && state.wonOnce);
    status = state ? state.status : 'playing';
    history = state ? state.history : null;
    undoBtn.disabled = !history;
    newBtn.textContent = '新游戏';
    scoreEl.textContent = String(score);
    plusEl.classList.remove('show');
    hideOverlay();
    updateSub();
    setView('play');
    renderValues(state ? state.values : null, false);
    if (!state || !state.values) {
      addRandomTile();
      addRandomTile();
    }
    if (status === 'won') showWinOverlay();
    else if (status === 'over') showLoseOverlay();
    if (state && state.values) scheduleSave();
  }

  function startClassic(askConfirm) {
    if (busy && view === 'play') return;
    if (askConfirm && mode === 'classic' && view === 'play' && (score > 0 || maxValue() > 0)) {
      openModal({
        title: '开始新游戏？',
        text: '当前这局的进度将被清除，确定重新开始吗？',
        actions: [
          { label: '确定重新开始', fn: () => { closeModal(); startClassic(false); } },
          { label: '继续当前进度', ghost: true, fn: closeModal },
        ],
        cancel: { label: '取消', fn: closeModal },
      });
      return;
    }
    window.clearTimeout(saveTimer);
    classicState = null;
    void sdk.saveProgress('2048', null).catch(() => {});
    applyClassicState(null, false);
    saveStateNow();
  }

  function restoreClassic() {
    window.clearTimeout(saveTimer);
    applyClassicState(classicState, true);
  }

  function startPuzzle(id) {
    const p = findPuzzle(id);
    if (!p || busy) return;
    window.clearTimeout(timer);
    busy = false;
    pendingDir = null;
    history = null;
    mode = 'puzzle';
    puzzle = p;
    movesUsed = 0;
    score = 0;
    wonOnce = false;
    status = 'playing';
    newBtn.textContent = '重来';
    scoreEl.textContent = '0';
    plusEl.classList.remove('show');
    undoBtn.disabled = true;
    hideOverlay();
    updateSub();
    setView('play');
    renderValues(p.board, true);
  }

  function continueAfterWin() {
    status = 'playing';
    hideOverlay();
    saveStateNow();
  }

  function undo() {
    if (!history || busy || view !== 'play') return;
    const h = history;
    history = null;
    window.clearTimeout(timer);
    busy = false;
    pendingDir = null;
    animateToValues(h.values);
    score = h.score;
    wonOnce = h.wonOnce;
    movesUsed = h.movesUsed || 0;
    status = 'playing';
    scoreEl.textContent = String(score);
    plusEl.classList.remove('show');
    undoBtn.disabled = true;
    hideOverlay();
    updateSub();
    if (mode === 'classic') saveStateNow();
  }

  /* ---------------- 事件绑定 ---------------- */

  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && modalOpen) { closeModal(); return; }
    if (modalOpen || e.altKey || e.ctrlKey || e.metaKey) return;
    const k = e.key;
    let dir = null;
    if (k === 'ArrowLeft' || k === 'a' || k === 'A') dir = 'left';
    else if (k === 'ArrowRight' || k === 'd' || k === 'D') dir = 'right';
    else if (k === 'ArrowUp' || k === 'w' || k === 'W') dir = 'up';
    else if (k === 'ArrowDown' || k === 's' || k === 'S') dir = 'down';
    if (!dir) return;
    const tag = document.activeElement && document.activeElement.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;
    if (view === 'play') e.preventDefault();
    requestDir(dir);
  });

  tabClassic.addEventListener('click', () => { if (!busy) switchToClassic(); });
  tabPuzzle.addEventListener('click', () => { if (!busy) goPuzzleList(); });
  undoBtn.addEventListener('click', undo);
  newBtn.addEventListener('click', () => {
    if (mode === 'puzzle' && puzzle) startPuzzle(puzzle.id);
    else startClassic(true);
  });
  ovA.addEventListener('click', () => { if (overlayActions.a) overlayActions.a(); });
  ovB.addEventListener('click', () => { if (overlayActions.b) overlayActions.b(); });
  modalClose.addEventListener('click', () => { if (modalCancelFn) modalCancelFn(); else closeModal(); });
  modalEl.addEventListener('click', (e) => { if (e.target === modalEl) closeModal(); });

  let sx = 0;
  let sy = 0;
  let tracking = false;
  boardEl.addEventListener('pointerdown', (e) => {
    if (e.target && e.target.closest && e.target.closest('button')) return;
    tracking = true;
    sx = e.clientX;
    sy = e.clientY;
    if (boardEl.setPointerCapture) {
      try { boardEl.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    }
  });
  boardEl.addEventListener('pointerup', (e) => {
    if (!tracking) return;
    tracking = false;
    const dx = e.clientX - sx;
    const dy = e.clientY - sy;
    const ax = Math.abs(dx);
    const ay = Math.abs(dy);
    if (Math.max(ax, ay) < 18) return;
    if (ax > ay) requestDir(dx > 0 ? 'right' : 'left');
    else requestDir(dy > 0 ? 'down' : 'up');
  });
  boardEl.addEventListener('pointercancel', () => { tracking = false; });

  /* ---------------- 初始化 ---------------- */

  void (async () => {
    try {
      const saved = normalizeSaved(await sdk.loadProgress('2048'));
      puzzlesDone = saved ? saved.puzzlesDone : {};
      classicState = saved;
      applyClassicState(saved, true);
      if (saved) scheduleSave();
    } catch {
      applyClassicState(null, false);
    }
    ready = true;
    void loadBest();
  })();
})();
