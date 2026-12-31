(() => {
  'use strict';
  const DIFFS = [{ key: 'easy', label: '简单' }, { key: 'hard', label: '困难' }];
  const sdk = window.GameSdk.setup({
    gameKey: 'chess', title: '中国象棋', icon: '♟️',
    subtitle: '简单 / 困难两档人机对弈，战胜 AI 累计对应难度的胜场',
    boards: DIFFS.map((d) => ({ key: `chess:${d.key}`, label: `象棋 · ${d.label}`, metric: 'wins' })),
    metric: 'wins',
    format: (v) => `${v} 胜`,
  });

  const stage = document.getElementById('game-stage');
  stage.innerHTML = `
    <div class="chess-game">
      <div class="game-info-row"><span>难度 <strong id="g-diff">困难</strong></span><span>回合 <strong id="g-turn">红方先行</strong></span></div>
      <div id="g-board" class="game-grid-board"></div>
      <div class="game-controls">
        <label class="strategy">AI 棋风<select id="g-style"><option value="mixed">多变 · 灵活布局</option><option value="attack">进攻 · 抢占中路</option><option value="guard">稳健 · 固守九宫</option></select></label><button id="g-undo" class="game-btn" type="button">悔棋</button><button id="g-restart" class="game-btn primary" type="button">重新开始</button></div>
      <p id="g-msg" class="game-message">红方为你，黑方为 AI。点击己方棋子再点目标格走子；将死或困毙对方即获胜。</p>
    </div>`;

  const boardEl = document.getElementById('g-board');
  const diffEl = document.getElementById('g-diff');
  const turnEl = document.getElementById('g-turn');
  const msgEl = document.getElementById('g-msg');
  const GLYPH = {
    K: '帅', A: '仕', E: '相', H: '马', R: '车', C: '炮', P: '兵',
    k: '将', a: '士', e: '象', h: '马', r: '车', c: '炮', p: '卒',
  };
  const { START, sideOf, inCheck, legalMoves, allLegalMoves, applyMove, choose } = ChessEngine;
  let replyTimer;
  let board = START.map((row) => row.split(''));
  let turn = 'r';
  let selected = null;
  let history = [];
  let difficulty = 'hard';
  let busy = false;
  let over = false;

  /* ---------------- 表现层状态（不参与规则） ---------------- */
  const reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let linesCanvas = null;
  let lctx = null;
  let piecesEl = null;
  let fxEl = null;
  let cells = [];
  let pieceMap = new Map();      // id -> { el, ch }
  let pieceGrid = [];            // 10 x 9 的棋子 id
  let uid = 0;
  let lastMove = null;           // [fr, fc, tr, tc]，供 render 消费
  let lastMoveAt = null;         // [[fr, fc], [tr, tc]] 角标

  /* ---------------- 表现层：Canvas 静态棋盘 + DOM 复用棋子 ---------------- */

  function buildBoard() {
    const hot = [];
    for (let r = 0; r < 10; r += 1) for (let c = 0; c < 9; c += 1) {
      hot.push(`<button type="button" class="game-cell" data-r="${r}" data-c="${c}"><span class="chess-mark"></span></button>`);
    }
    boardEl.innerHTML = `<canvas class="chess-lines"></canvas><div class="chess-pieces"></div><div class="chess-fx"></div>${hot.join('')}`;
    linesCanvas = boardEl.querySelector('.chess-lines');
    lctx = linesCanvas.getContext('2d');
    piecesEl = boardEl.querySelector('.chess-pieces');
    fxEl = boardEl.querySelector('.chess-fx');
    cells = Array.from(boardEl.querySelectorAll('.game-cell'));
    cells.forEach((el) => {
      el.addEventListener('click', () => clickCell(Number(el.dataset.r), Number(el.dataset.c)));
    });
    if ('ResizeObserver' in window) new ResizeObserver(drawLines).observe(boardEl);
    else window.addEventListener('resize', drawLines);
  }

  // 移植自新版：真实棋盘线条、九宫斜线、兵炮位标记、楚河汉界（纯绘制）
  function drawLines() {
    if (!lctx || !cells.length) return;
    // 以实际点击区的中心画线，避免重复计算边框、内边距和小数格宽。
    const rect = linesCanvas.getBoundingClientRect();
    const first = cells[0].getBoundingClientRect();
    if (!first.width || !rect.width || !rect.height) return;
    const cell = (cells[8].getBoundingClientRect().left - first.left) / 8;
    const row = (cells[81].getBoundingClientRect().top - first.top) / 9;
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    linesCanvas.width = Math.round(rect.width * dpr);
    linesCanvas.height = Math.round(rect.height * dpr);
    lctx.setTransform(linesCanvas.width/rect.width, 0, 0, linesCanvas.height/rect.height, 0, 0);
    const W = rect.width; const H = rect.height;
    const px = (c) => first.left - rect.left + first.width/2 + c * cell;
    const py = (r) => first.top - rect.top + first.height/2 + r * row;
    const line = (x1, y1, x2, y2) => {
      lctx.beginPath(); lctx.moveTo(x1, y1); lctx.lineTo(x2, y2); lctx.stroke();
    };
    const drawMarker = (r, c) => {
      const x = px(c); const y = py(r);
      const d1 = 0.09 * cell; const d2 = 0.2 * cell;
      lctx.beginPath();
      for (let sx = -1; sx <= 1; sx += 2) for (let sy = -1; sy <= 1; sy += 2) {
        if (c === 0 && sx < 0) continue;
        if (c === 8 && sx > 0) continue;
        lctx.moveTo(x + sx * d1, y + sy * d2);
        lctx.lineTo(x + sx * d1, y + sy * d1);
        lctx.lineTo(x + sx * d2, y + sy * d1);
      }
      lctx.stroke();
    };
    lctx.clearRect(0, 0, W, H);

    const off = 0.2 * cell;
    lctx.strokeStyle = 'rgba(214, 178, 115, .35)';
    lctx.lineWidth = 1.2;
    lctx.strokeRect(px(0) - off, py(0) - off, 8 * cell + 2 * off, 9 * row + 2 * off);

    lctx.strokeStyle = 'rgba(206, 172, 112, .55)';
    lctx.lineWidth = 1.1;
    lctx.lineCap = 'round';
    for (let r = 0; r < 10; r += 1) line(px(0), py(r), px(8), py(r));
    for (let c = 0; c < 9; c += 1) {
      if (c === 0 || c === 8) line(px(c), py(0), px(c), py(9));
      else { line(px(c), py(0), px(c), py(4)); line(px(c), py(5), px(c), py(9)); }
    }

    lctx.strokeStyle = 'rgba(222, 186, 122, .85)';
    lctx.lineWidth = 2;
    lctx.strokeRect(px(0), py(0), 8 * cell, 9 * row);

    lctx.strokeStyle = 'rgba(206, 172, 112, .55)';
    lctx.lineWidth = 1.1;
    line(px(3), py(0), px(5), py(2));
    line(px(5), py(0), px(3), py(2));
    line(px(3), py(7), px(5), py(9));
    line(px(5), py(7), px(3), py(9));

    const marks = [[2,1],[2,7],[7,1],[7,7],[3,0],[3,2],[3,4],[3,6],[3,8],[6,0],[6,2],[6,4],[6,6],[6,8]];
    lctx.strokeStyle = 'rgba(206, 172, 112, .6)';
    lctx.lineWidth = 1.2;
    for (const [r, c] of marks) drawMarker(r, c);

    lctx.fillStyle = 'rgba(206, 172, 112, .70)';
    lctx.font = `700 ${Math.round(0.56 * cell)}px "KaiTi","STKaiti","Kaiti SC","SimSun","Noto Serif SC",serif`;
    lctx.textAlign = 'center';
    lctx.textBaseline = 'middle';
    lctx.fillText('楚', px(1.7), py(4.5));
    lctx.fillText('河', px(2.75), py(4.5));
    lctx.fillText('汉', px(5.25), py(4.5));
    lctx.fillText('界', px(6.3), py(4.5));
  }

  function makePieceEl(ch, r, c, appear) {
    const el = document.createElement('div');
    el.className = `chess-piece ${sideOf(ch) === 'r' ? 'is-red' : 'is-black'}${appear ? ' is-new' : ''}`;
    el.style.setProperty('--r', r);
    el.style.setProperty('--c', c);
    const face = document.createElement('div');
    face.className = 'face';
    face.textContent = GLYPH[ch] || '';
    el.appendChild(face);
    piecesEl.appendChild(el);
    return el;
  }

  function rebuildPieces(appear) {
    piecesEl.innerHTML = '';
    fxEl.innerHTML = '';
    pieceMap = new Map();
    pieceGrid = Array.from({ length: 10 }, () => Array(9).fill(null));
    for (let r = 0; r < 10; r += 1) for (let c = 0; c < 9; c += 1) {
      const ch = board[r][c];
      if (ch === '.') continue;
      const id = ++uid;
      const el = makePieceEl(ch, r, c, appear);
      pieceMap.set(id, { el, ch });
      pieceGrid[r][c] = id;
    }
  }

  function spawnRipple(r, c, ring) {
    const el = document.createElement('div');
    el.className = ring ? 'chess-ripple' : 'chess-ripple no-ring';
    el.style.setProperty('--r', r);
    el.style.setProperty('--c', c);
    fxEl.appendChild(el);
    window.setTimeout(() => el.remove(), 480);
    return el;
  }

  function spawnSparks(r, c) {
    const box = spawnRipple(r, c, false);
    for (let i = 0; i < 8; i += 1) {
      const s = document.createElement('div');
      s.className = 'chess-spark';
      const a = (Math.PI * 2 * i) / 8 + Math.random() * 0.4;
      s.style.setProperty('--dx', `${Math.cos(a) * 30}px`);
      s.style.setProperty('--dy', `${Math.sin(a) * 30}px`);
      box.appendChild(s);
    }
  }

  function shakeBoard(cls) {
    if (reducedMotion) return;
    boardEl.classList.remove(cls);
    void boardEl.offsetWidth;
    boardEl.classList.add(cls);
    window.setTimeout(() => boardEl.classList.remove(cls), cls === 'is-celebrate' ? 1150 : 320);
  }

  // 走子时复用棋子 DOM，仅改 --r/--c 触发 CSS transform 过渡
  function syncPieces(move) {
    const [fr, fc, tr, tc] = move;
    const id = pieceGrid[fr][fc];
    const eatenId = pieceGrid[tr][tc];
    if (eatenId) {
      const p = pieceMap.get(eatenId);
      if (p) {
        p.el.classList.add('is-captured');
        const el = p.el;
        window.setTimeout(() => el.remove(), reducedMotion ? 0 : 280);
        pieceMap.delete(eatenId);
      }
      if (!reducedMotion) spawnSparks(tr, tc);
    }
    if (id) {
      const p = pieceMap.get(id);
      if (p) {
        p.el.style.setProperty('--r', tr);
        p.el.style.setProperty('--c', tc);
        p.el.classList.remove('is-moving');
        void p.el.offsetWidth;
        p.el.classList.add('is-moving');
        window.setTimeout(() => p.el.classList.remove('is-moving'), reducedMotion ? 0 : 280);
      }
      pieceGrid[fr][fc] = null;
      pieceGrid[tr][tc] = id;
    }
    if (!reducedMotion) spawnRipple(tr, tc, true);
  }

  function findKingPos(side) {
    const king = side === 'r' ? 'K' : 'k';
    for (let r = 0; r < 10; r += 1) for (let c = 0; c < 9; c += 1) {
      if (board[r][c] === king) return [r, c];
    }
    return null;
  }

  function render() {
    const move = lastMove;
    lastMove = null;
    const count = board.flat().filter((ch) => ch !== '.').length;
    if (move) {
      lastMoveAt = [[move[0], move[1]], [move[2], move[3]]];
      syncPieces(move);
    } else if (pieceMap.size !== count) rebuildPieces(false);

    const targets = new Set(); const captures = new Set();
    if (selected) {
      for (const [tr, tc] of legalMoves(board, selected[0], selected[1])) {
        (board[tr][tc] === '.' ? targets : captures).add(`${tr},${tc}`);
      }
    }
    const checkedKing = over ? null : (inCheck(board, turn) ? findKingPos(turn) : null);
    cells.forEach((el) => {
      const r = Number(el.dataset.r); const c = Number(el.dataset.c); const k = `${r},${c}`;
      const ch = board[r][c];
      el.setAttribute('aria-label', `${r+1}行${c+1}列 ${ch === '.' ? '空位' : (sideOf(ch) === 'r' ? '红' : '黑') + GLYPH[ch]}`);
      el.classList.toggle('is-selected', !!selected && selected[0] === r && selected[1] === c);
      el.classList.toggle('is-target', targets.has(k));
      el.classList.toggle('is-capture', captures.has(k));
      el.classList.toggle('is-check', !!checkedKing && checkedKing[0] === r && checkedKing[1] === c);
      el.classList.toggle('is-last-from', !!lastMoveAt && lastMoveAt[0][0] === r && lastMoveAt[0][1] === c);
      el.classList.toggle('is-last-to', !!lastMoveAt && lastMoveAt[1][0] === r && lastMoveAt[1][1] === c);
    });
    diffEl.textContent = DIFFS.find((d) => d.key === difficulty).label;
    turnEl.textContent = over ? '对局结束' : turn === 'r' ? '轮到你（红）' : 'AI 思考中（黑）';
    document.getElementById('g-undo').disabled = busy || over || !history.length;
    drawLines();
    if (move && checkedKing) shakeBoard('is-shake');
  }

  function finish(humanWon) {
    over = true;
    if (humanWon) {
      msgEl.textContent = '将死 / 困毙黑方，你赢了！胜场 +1';
      msgEl.className = 'game-message win';
      void sdk.submitResult({
        gameKey: 'chess', boardKey: `chess:${difficulty}`, metric: 'wins', delta: 1,
      });
      shakeBoard('is-celebrate');
    } else {
      msgEl.textContent = '红方无子可走，你输了，再来一局吧';
      msgEl.className = 'game-message lose';
    }
    void sdk.saveProgress('chess', null);
    render();
  }

  function clickCell(r, c) {
    if (busy || over || turn !== 'r') return;
    const ch = board[r][c];
    if (selected && legalMoves(board, selected[0], selected[1]).some(([tr, tc]) => tr === r && tc === c)) {
      history.push({ board: board.map((row) => [...row]), turn });
      lastMove = [selected[0], selected[1], r, c];
      board = applyMove(board, lastMove);
      selected = null;
      if (!allLegalMoves(board, 'b').length) { finish(true); return; }
      turn = 'b';
      queueReply();
      render();
      void saveState();
      return;
    }
    if (sideOf(ch) === 'r') { selected = [r, c]; render(); }
    else { selected = null; render(); }
  }

  const styleEl = document.getElementById('g-style');
  styleEl.addEventListener('change', saveState);

  function queueReply() {
    clearTimeout(replyTimer);
    busy = true;
    replyTimer = setTimeout(() => {
      if (over || turn !== 'b') return;
      lastMove = choose(board, difficulty, styleEl.value, history);
      busy = false;
      if (!lastMove) { finish(true); return; }
      if (history.length) history.push({ board, turn });
      board = applyMove(board, lastMove);
      turn = 'r';
      if (!allLegalMoves(board, 'r').length) { finish(false); return; }
      msgEl.textContent = inCheck(board, 'r') ? '将军！请先解围。' : '金色角标标出黑方上一步的起点和落点。';
      render();
      void saveState();
    }, 400);
  }

  async function saveState() {
    if (over) return;
    await sdk.saveProgress('chess', {
      board: board.map((row) => row.join('')), turn, difficulty, style: styleEl.value,
    });
  }

  function reset() {
    clearTimeout(replyTimer);
    board = START.map((row) => row.split(''));
    turn = 'r'; selected = null; history = []; busy = false; over = false;
    lastMove = null; lastMoveAt = null;
    msgEl.textContent = '红方为你，黑方为 AI。点击己方棋子再点目标格走子。';
    msgEl.className = 'game-message';
    void sdk.saveProgress('chess', null);
    rebuildPieces(true);
    render();
  }

  buildBoard();

  document.getElementById('g-restart').addEventListener('click', reset);
  document.getElementById('g-undo').addEventListener('click', () => {
    if (busy || over || !history.length) return;
    const prev = history.pop();
    if (turn === 'r' && history.length) {
      // 回退到玩家上一步之前，连 AI 应手一起撤销
      const earlier = history.pop();
      board = earlier.board; turn = earlier.turn;
    } else {
      board = prev.board; turn = prev.turn;
    }
    msgEl.textContent = '已悔棋，轮到红方。';
    over = false; selected = null; lastMove = null; lastMoveAt = null;
    rebuildPieces(false);
    render();
    void saveState();
  });
  document.querySelectorAll('.game-board-tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      const next = tab.dataset.board.split(':')[1];
      if (next !== difficulty) { difficulty = next; reset(); }
    });
  });

  void sdk.loadProgress('chess').then((saved) => {
    if (saved && Array.isArray(saved.board) && saved.board.length === 10) {
      board = saved.board.map((row) => row.split(''));
      turn = saved.turn === 'b' ? 'b' : 'r';
      difficulty = saved.difficulty === 'easy' ? 'easy' : 'hard';
      selected = null; busy = false; over = false;
      lastMove = null; lastMoveAt = null;
      styleEl.value = ['attack','guard'].includes(saved.style) ? saved.style : 'mixed';
      msgEl.textContent = '已恢复上次对局';
      if (turn === 'b') queueReply();
      rebuildPieces(false);
      render();
      const tab = Array.from(document.querySelectorAll('.game-board-tab'))
        .find((b) => b.dataset.board === `chess:${difficulty}`);
      if (tab) tab.click();
    } else {
      reset();
      document.querySelector('.game-board-tab[data-board="chess:hard"]')?.click();
    }
  });
})();
