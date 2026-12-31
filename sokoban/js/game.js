(() => {
  'use strict';
  const LEVELS = SokobanGenerator.levels;
  const RANK = window.SokobanScore;
  const TOTAL_BOARD = 'sokoban:total';
  const lastLayouts = [];
  let layout;
  let nextTimer;
  let gameId = 0;
  let activeLevel = 0;
  const sdk = window.GameSdk.setup({
    gameKey: 'sokoban', title: '推箱子', icon: '📦',
    subtitle: `${LEVELS.length} 关随机地图，难度逐级提升，按通关难度累计冲一个总榜`,
    boards: [{ key: TOTAL_BOARD, label: '推箱子 · 闯关', metric: 'score' }],
    metric: 'score',
    format: (v) => RANK.label(v),
  });

  const stage = document.getElementById('game-stage');
  stage.innerHTML = `
    <div class="sokoban" id="g-root">
      <div class="game-info-row"><span>关卡 <strong id="g-level">1 / ${LEVELS.length}</strong></span><span>步数 <strong id="g-moves">0</strong></span><span>用时 <strong id="g-time">0.0 秒</strong></span></div>
      <div id="g-levels" class="game-level-list"></div>
      <div id="g-board" class="sokoban-board" aria-label="推箱子棋盘">
        <div id="g-grid" class="sokoban-grid"></div>
        <div id="g-entities" class="sokoban-entities"></div>
      </div>
      <div class="game-controls">
        <button id="g-undo" class="game-btn" type="button">撤销</button>
        <button id="g-reset" class="game-btn" type="button">原图重置</button>
        <button id="g-shuffle" class="game-btn primary" type="button">换一张</button>
      </div>
      <div class="game-dpad" aria-label="移动控制">
        <button class="up" data-dir="up" type="button">↑</button>
        <button class="left" data-dir="left" type="button">←</button>
        <button class="down" data-dir="down" type="button">↓</button>
        <button class="right" data-dir="right" type="button">→</button>
      </div>
      <p id="g-msg" class="game-message">正在准备随机地图…</p>
    </div>`;

  const boardEl = document.getElementById('g-board');
  const gridEl = document.getElementById('g-grid');
  const entitiesEl = document.getElementById('g-entities');
  const levelsEl = document.getElementById('g-levels');
  const levelLabel = document.getElementById('g-level');
  const movesEl = document.getElementById('g-moves');
  const timeEl = document.getElementById('g-time');
  const msgEl = document.getElementById('g-msg');
  let rows = [];
  let history = [];
  let moves = 0;
  let cleared = new Set();
  let best = {}; // 每关个人最佳用时（毫秒），只在本机/账号进度里展示，不进公共榜
  let startTime = null;
  let elapsed = 0;
  let ticker = null;
  let solved = false;
  let saveTimer = null;
  let playerEl = null;
  let boxEls = [];
  let animTimers = [];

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
  function validRows(data, levelText) {
    if (!Array.isArray(data) || !data.length || typeof levelText !== 'string' || levelText.length > 200) return false;
    const origin = parseLevel(levelText);
    if (data.length !== origin.length) return false;
    const width = origin[0].length;
    if (width < 3 || width > 12 || origin.some(row => row.length !== width)) return false;
    let players = 0;
    let boxes = 0;
    let goals = 0;
    let initialBoxes = 0;
    let initialPlayers = 0;
    for (let r = 0; r < origin.length; r += 1) {
      const row = data[r];
      if (!Array.isArray(row) || row.length !== width) return false;
      for (let c = 0; c < width; c += 1) {
        const ch = row[c];
        const oc = origin[r][c];
        if (typeof ch !== 'string' || ch.length !== 1 || !'# @+.$*'.includes(ch) || !'# @+.$*'.includes(oc)) return false;
        if ((ch === '#') !== (oc === '#') || '.*+'.includes(ch) !== '.*+'.includes(oc)) return false;
        if ('$*'.includes(oc)) initialBoxes++;
        if ('@+'.includes(oc)) initialPlayers++;
        if (ch === '@' || ch === '+') players += 1;
        if (ch === '$' || ch === '*') boxes += 1;
        if (ch === '.' || ch === '*' || ch === '+') goals += 1;
      }
    }
    return players === 1 && initialPlayers === 1 && boxes > 0 && goals === boxes && boxes === initialBoxes;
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

  function updateHud() {
    levelLabel.textContent = `${activeLevel + 1} / ${LEVELS.length}`;
    movesEl.textContent = moves;
    timeEl.textContent = `${(currentMs() / 1000).toFixed(1)} 秒`;
    document.getElementById('g-undo').disabled = solved || !history.length;
  }

  function renderTerrain() {
    animTimers.forEach(clearTimeout);
    animTimers = [];
    const cols = rows[0] ? rows[0].length : 1;
    const lineCount = rows.length || 1;
    boardEl.style.setProperty('--cols', cols);
    boardEl.style.setProperty('--rows', lineCount);
    gridEl.innerHTML = rows.flat().map((ch) => {
      const cls = ['sokoban-tile'];
      if (ch === '#') cls.push('is-wall');
      else if (ch === '.' || ch === '*' || ch === '+') cls.push('is-target');
      return `<div class="${cls.join(' ')}"></div>`;
    }).join('');
    entitiesEl.innerHTML = '';
    playerEl = null;
    boxEls = [];
  }

  function placeEntity(el, r, c, animate) {
    if (!animate) el.classList.add('no-anim');
    el.style.transform = `translate(${c * 100}%, ${r * 100}%)`;
    if (!animate) {
      void el.offsetWidth;
      el.classList.remove('no-anim');
    }
  }

  function pulse(el, cls) {
    el.classList.remove(cls);
    void el.offsetWidth;
    el.classList.add(cls);
    animTimers.push(setTimeout(() => el.classList.remove(cls), 220));
  }

  function syncEntities({ animate = true, pushed = null } = {}) {
    const p = findPlayer();
    const boxes = [];
    for (let r = 0; r < rows.length; r += 1) {
      for (let c = 0; c < rows[r].length; c += 1) {
        const ch = rows[r][c];
        if (ch === '$' || ch === '*') boxes.push({ r, c, onGoal: ch === '*' });
      }
    }

    if (!playerEl) {
      playerEl = document.createElement('div');
      playerEl.className = 'sokoban-entity sokoban-player';
      playerEl.innerHTML = '<div class="sokoban-entity-inner" role="img" aria-label="搬运工"></div>';
      entitiesEl.appendChild(playerEl);
      placeEntity(playerEl, p ? p[0] : 0, p ? p[1] : 0, false);
    } else if (p) {
      placeEntity(playerEl, p[0], p[1], animate);
      if (animate) pulse(playerEl, 'step');
    }

    const pool = boxEls.slice();
    const matched = new Map();
    boxes.forEach((box) => {
      let bestIdx = -1;
      let bestDist = Infinity;
      pool.forEach((item, idx) => {
        const d = Math.abs(item.r - box.r) + Math.abs(item.c - box.c);
        if (d < bestDist) { bestDist = d; bestIdx = idx; }
      });
      if (bestIdx >= 0 && bestDist <= 3) {
        matched.set(box, pool.splice(bestIdx, 1)[0]);
      }
    });
    pool.forEach((item) => item.el.remove());
    boxEls = [];

    boxes.forEach((box) => {
      let item = matched.get(box);
      if (!item) {
        const el = document.createElement('div');
        el.className = 'sokoban-entity sokoban-box';
        el.innerHTML = '<div class="sokoban-entity-inner" role="img" aria-label="木箱"></div>';
        entitiesEl.appendChild(el);
        item = { el, r: box.r, c: box.c };
        placeEntity(el, box.r, box.c, false);
      } else if (animate) {
        placeEntity(item.el, box.r, box.c, true);
      }
      const isPushed = pushed && pushed.r === box.r && pushed.c === box.c;
      if (animate && (isPushed || (box.onGoal && (item.onGoal === false)))) {
        pulse(item.el, 'settle');
      }
      item.el.classList.toggle('is-on-goal', box.onGoal);
      item.r = box.r;
      item.c = box.c;
      item.onGoal = box.onGoal;
      boxEls.push(item);
    });
  }

  function renderFull() {
    renderTerrain();
    renderLevels();
    updateHud();
    syncEntities({ animate: false });
  }

  function renderChange({ animate = true, pushed = null } = {}) {
    updateHud();
    syncEntities({ animate, pushed });
  }

  function save() {
    clearTimeout(saveTimer);
    if (!layout) return;
    void sdk.saveProgress('sokoban', {
      activeLevel, layout, rows: rows.map(row => row.slice()), moves, elapsed: currentMs(),
      cleared: [...cleared], best,
    });
  }

  function scheduleSave() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(save, 300);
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
    const wonId = gameId;
    solved = true;
    stopTicker();
    const ms = Math.max(200, Math.round(currentMs()));
    cleared.add(activeLevel);
    const previousBest = best[activeLevel];
    best[activeLevel] = previousBest == null ? ms : Math.min(previousBest, ms);
    const total = RANK.value(cleared, LEVELS);
    msgEl.textContent = `第 ${activeLevel + 1} 关通关！用时 ${(ms / 1000).toFixed(2)} 秒（本关最佳 ${(best[activeLevel] / 1000).toFixed(2)} 秒），共 ${moves} 步 · 累计 ${RANK.label(total)}`;
    msgEl.className = 'game-message win';
    void sdk.submitResult({
      gameKey: 'sokoban', boardKey: TOTAL_BOARD, metric: 'score', value: total,
    }).then((res) => {
      if (wonId === gameId && !res.guest && res.improved) {
        msgEl.textContent += ` · 新纪录，鸡米花分 +${res.jimihuaPoints}`;
      }
    }).catch(() => {});
    save();
    renderLevels();
    renderChange({ animate: true });
    if (activeLevel + 1 < LEVELS.length) {
      nextTimer = setTimeout(() => {
        if (solved && activeLevel + 1 < LEVELS.length) switchLevel(activeLevel + 1);
      }, 1800);
    }
  }

  function bump() {
    if (playerEl) pulse(playerEl, 'bump');
  }

  function move(dir) {
    if (solved || !rows.length) return;
    const player = findPlayer();
    if (!player) return;
    const delta = { up: [-1, 0], down: [1, 0], left: [0, -1], right: [0, 1] }[dir];
    const r = player[0] + delta[0]; const c = player[1] + delta[1];
    if (rows[r] == null || rows[r][c] == null || rows[r][c] === '#') { bump(); return; }
    const target = rows[r][c];
    let pushed = null;
    if (target === '$' || target === '*') {
      const br = r + delta[0]; const bc = c + delta[1];
      if (rows[br] == null || ![' ', '.'].includes(rows[br][bc])) { bump(); return; }
      history.push(rows.map((row) => [...row]));
      rows[br][bc] = rows[br][bc] === '.' ? '*' : '$';
      rows[r][c] = target === '*' ? '+' : '@';
      rows[player[0]][player[1]] = rows[player[0]][player[1]] === '+' ? '.' : ' ';
      pushed = { r: br, c: bc };
    } else {
      history.push(rows.map((row) => [...row]));
      rows[r][c] = target === '.' ? '+' : '@';
      rows[player[0]][player[1]] = rows[player[0]][player[1]] === '+' ? '.' : ' ';
    }
    moves += 1;
    startTicker();
    if (isSolved()) win();
    else { renderChange({ animate: true, pushed }); scheduleSave(); }
  }

  function switchLevel(index, reset = false) {
    if (!LEVELS[index]) return;
    clearTimeout(nextTimer);
    stopTicker();
    gameId++;
    activeLevel = index;
    if (!reset) {
      layout = SokobanGenerator.generate(index,lastLayouts[index]).layout;
      lastLayouts[index] = layout;
    }
    rows = parseLevel(layout);
    history = [];
    moves = 0;
    elapsed = 0;
    solved = false;
    const [,,count,,pushes] = LEVELS[index];
    const record = best[index];
    msgEl.textContent = layout === window.SOKOBAN_LEVELS[index] ? '旧版关卡 · 点击「换一张」挑战随机地图'
      : `第 ${index + 1} 关 · ${count} 个箱子 · 最少推 ${pushes} 次${record == null ? '' : ` · 本关最佳 ${(record / 1000).toFixed(2)} 秒`}`;
    msgEl.className = 'game-message';
    renderFull();
    scheduleSave();
  }

  function undo() {
    if (!history.length || solved) return;
    rows = history.pop();
    moves = Math.max(0, moves - 1);
    renderChange({ animate: true });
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
  document.getElementById('g-reset').addEventListener('click', () => {
    if (layout) switchLevel(activeLevel,true);
  });
  document.getElementById('g-shuffle').addEventListener('click', () => switchLevel(activeLevel));
  document.querySelectorAll('.game-board-tab').forEach((tab, index) => {
    tab.addEventListener('click', () => {
      if (index !== activeLevel) switchLevel(index);
    });
  });

  let sx = 0;
  let sy = 0;
  let tracking = false;
  boardEl.addEventListener('pointerdown', (e) => {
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
    if (Math.max(ax, ay) < 24) return;
    if (ax > ay) move(dx > 0 ? 'right' : 'left');
    else move(dy > 0 ? 'down' : 'up');
  });
  boardEl.addEventListener('pointercancel', () => { tracking = false; });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && !solved) save();
  });

  void sdk.loadProgress('sokoban').then((saved) => {
    if (gameId) return;
    cleared = new Set(Array.isArray(saved?.cleared) ? saved.cleared : []);
    best = {};
    if (saved && saved.best && typeof saved.best === 'object') {
      for (const [level, ms] of Object.entries(saved.best)) {
        const value = Number(ms);
        if (Number.isFinite(value) && value > 0) best[Number(level)] = value;
      }
    }
    const index = Number(saved?.activeLevel);
    activeLevel = Number.isInteger(index) && LEVELS[index] ? index : 0;
    const original = saved?.layout ?? window.SOKOBAN_LEVELS[activeLevel];
    if (!validRows(saved?.rows, original)) {
      switchLevel(activeLevel);
      return;
    }
    layout = lastLayouts[activeLevel] = original;
    rows = saved.rows;
    moves = Number(saved.moves) || 0;
    elapsed = Number(saved.elapsed) || 0;
    if (isSolved()) {
      switchLevel((activeLevel+1) % LEVELS.length);
    } else if (!moves) {
      switchLevel(activeLevel);
    } else {
      renderFull();
      msgEl.textContent = `已恢复第 ${activeLevel + 1} 关进度 · 原图重置可从头挑战`;
    }
  });
})();
