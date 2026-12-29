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
      <div class="game-controls"><button id="g-undo" class="game-btn" type="button">悔棋</button><button id="g-restart" class="game-btn primary" type="button">重新开始</button></div>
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
  const VALUE = { K: 10000, A: 220, E: 220, H: 420, R: 900, C: 450, P: 110 };
  const START = [
    'rheakaehr', '.........', '.c.....c.', 'p.p.p.p.p', '.........',
    '.........', 'P.P.P.P.P', '.C.....C.', '.........', 'RHEAKAEHR',
  ];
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

  const sideOf = (ch) => (ch === '.' ? null : ch === ch.toUpperCase() ? 'r' : 'b');
  const inBoard = (r, c) => r >= 0 && r < 10 && c >= 0 && c < 9;
  const inPalace = (r, c, side) => c >= 3 && c <= 5 && (side === 'r' ? r >= 7 && r <= 9 : r <= 2);
  const crossedRiver = (r, side) => (side === 'r' ? r <= 4 : r >= 5);

  function kingsFacing(b) {
    let red = null; let black = null;
    for (let r = 0; r < 10; r += 1) for (let c = 0; c < 9; c += 1) {
      if (b[r][c] === 'K') red = [r, c];
      if (b[r][c] === 'k') black = [r, c];
    }
    if (!red || !black || red[1] !== black[1]) return false;
    const c = red[1];
    const lo = Math.min(red[0], black[0]); const hi = Math.max(red[0], black[0]);
    for (let r = lo + 1; r < hi; r += 1) if (b[r][c] !== '.') return false;
    return true;
  }

  function inCheck(b, side) {
    if (kingsFacing(b)) return true;
    const king = side === 'r' ? 'K' : 'k';
    let kr = -1; let kc = -1;
    for (let r = 0; r < 10; r += 1) for (let c = 0; c < 9; c += 1) {
      if (b[r][c] === king) { kr = r; kc = c; }
    }
    if (kr < 0) return true;
    for (let r = 0; r < 10; r += 1) for (let c = 0; c < 9; c += 1) {
      const ch = b[r][c];
      if (sideOf(ch) === side) continue;
      const moves = pseudoMoves(b, r, c);
      if (moves.some(([tr, tc]) => tr === kr && tc === kc)) return true;
    }
    return false;
  }

  function pseudoMoves(b, r, c) {
    const ch = b[r][c];
    const side = sideOf(ch);
    if (!side) return [];
    const type = ch.toUpperCase();
    const enemy = side === 'r' ? 'b' : 'r';
    const out = [];
    const add = (tr, tc) => {
      if (!inBoard(tr, tc)) return false;
      const target = b[tr][tc];
      if (sideOf(target) !== side) out.push([tr, tc]);
      return target === '.';
    };

    if (type === 'K') {
      [[1,0],[-1,0],[0,1],[0,-1]].forEach(([dr, dc]) => {
        const tr = r + dr; const tc = c + dc;
        if (inPalace(tr, tc, side)) add(tr, tc);
      });
    } else if (type === 'A') {
      [[1,1],[1,-1],[-1,1],[-1,-1]].forEach(([dr, dc]) => {
        const tr = r + dr; const tc = c + dc;
        if (inPalace(tr, tc, side)) add(tr, tc);
      });
    } else if (type === 'E') {
      [[2,2],[2,-2],[-2,2],[-2,-2]].forEach(([dr, dc]) => {
        const tr = r + dr; const tc = c + dc;
        const ownSide = side === 'r' ? tr >= 5 : tr <= 4;
        if (inBoard(tr, tc) && ownSide && b[r + dr / 2][c + dc / 2] === '.') add(tr, tc);
      });
    } else if (type === 'H') {
      [[2,1,1,0],[2,-1,1,0],[-2,1,-1,0],[-2,-1,-1,0],
       [1,2,0,1],[-1,2,0,1],[1,-2,0,-1],[-1,-2,0,-1]].forEach(([dr, dc, br, bc]) => {
        if (inBoard(r + br, c + bc) && b[r + br][c + bc] === '.') add(r + dr, c + dc);
      });
    } else if (type === 'R' || type === 'C') {
      for (const [dr, dc] of [[1,0],[-1,0],[0,1],[0,-1]]) {
        let tr = r + dr; let tc = c + dc;
        let screen = false;
        while (inBoard(tr, tc)) {
          const target = b[tr][tc];
          if (!screen) {
            if (target === '.') out.push([tr, tc]);
            else {
              if (type === 'C') screen = true;
              else if (sideOf(target) === enemy) out.push([tr, tc]);
              if (type === 'R') break;
            }
          } else if (target !== '.') {
            if (sideOf(target) === enemy) out.push([tr, tc]);
            break;
          }
          tr += dr; tc += dc;
        }
      }
    } else if (type === 'P') {
      const forward = side === 'r' ? -1 : 1;
      add(r + forward, c);
      if (crossedRiver(r, side)) { add(r, c - 1); add(r, c + 1); }
    }
    return out.filter(([tr, tc]) => inBoard(tr, tc) && sideOf(b[tr][tc]) !== side);
  }

  function legalMoves(b, r, c) {
    const side = sideOf(b[r][c]);
    if (!side) return [];
    return pseudoMoves(b, r, c).filter(([tr, tc]) => {
      const next = b.map((row) => [...row]);
      next[tr][tc] = next[r][c];
      next[r][c] = '.';
      return !inCheck(next, side);
    });
  }

  function allLegalMoves(b, side) {
    const out = [];
    for (let r = 0; r < 10; r += 1) for (let c = 0; c < 9; c += 1) {
      if (sideOf(b[r][c]) !== side) continue;
      for (const [tr, tc] of legalMoves(b, r, c)) out.push([r, c, tr, tc]);
    }
    return out;
  }

  function applyMove(b, move) {
    const [r, c, tr, tc] = move;
    const next = b.map((row) => [...row]);
    next[tr][tc] = next[r][c];
    next[r][c] = '.';
    return next;
  }

  function evaluate(b) {
    let score = 0;
    for (let r = 0; r < 10; r += 1) for (let c = 0; c < 9; c += 1) {
      const ch = b[r][c];
      if (ch === '.') continue;
      const v = VALUE[ch.toUpperCase()] || 0;
      const adv = sideOf(ch) === 'r' ? (9 - r) : r;
      score += (sideOf(ch) === 'r' ? 1 : -1) * (v + (ch.toUpperCase() === 'P' ? adv * 8 : 0));
    }
    return score;
  }

  function minimax(b, depth, alpha, beta, maximizing) {
    const side = maximizing ? 'r' : 'b';
    const moves = allLegalMoves(b, side);
    if (!moves.length) return maximizing ? -100000 - depth : 100000 + depth;
    if (depth === 0) return evaluate(b);
    if (maximizing) {
      let best = -Infinity;
      for (const m of moves) {
        best = Math.max(best, minimax(applyMove(b, m), depth - 1, alpha, beta, false));
        alpha = Math.max(alpha, best);
        if (beta <= alpha) break;
      }
      return best;
    }
    let best = Infinity;
    for (const m of moves) {
      best = Math.min(best, minimax(applyMove(b, m), depth - 1, alpha, beta, true));
      beta = Math.min(beta, best);
      if (beta <= alpha) break;
    }
    return best;
  }

  function aiMove() {
    const moves = allLegalMoves(board, 'b');
    if (!moves.length) return null;
    if (difficulty === 'easy' && Math.random() < 0.4) {
      return moves[Math.floor(Math.random() * moves.length)];
    }
    const depth = difficulty === 'hard' ? 2 : 1;
    let best = -Infinity;
    let bestMoves = [];
    for (const m of moves) {
      const score = minimax(applyMove(board, m), depth, -Infinity, Infinity, false)
        + (Math.random() * 6 - 3);
      if (score > best) { best = score; bestMoves = [m]; }
      else if (score === best) bestMoves.push(m);
    }
    return bestMoves[Math.floor(Math.random() * bestMoves.length)];
  }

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
    const rect = boardEl.getBoundingClientRect();
    const cell = cells[0].getBoundingClientRect().width;
    if (!cell || !rect.width) return;
    const pad = (rect.width - 9 * cell) / 2;
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    linesCanvas.width = Math.round(rect.width * dpr);
    linesCanvas.height = Math.round(rect.height * dpr);
    lctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const W = rect.width; const H = rect.height;
    const px = (c) => pad + c * cell;
    const py = (r) => pad + r * cell;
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
    lctx.strokeRect(px(0) - off, py(0) - off, 8 * cell + 2 * off, 9 * cell + 2 * off);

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
    lctx.strokeRect(px(0), py(0), 8 * cell, 9 * cell);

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

    lctx.fillStyle = 'rgba(206, 172, 112, .34)';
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
    if (pieceMap.size !== count) rebuildPieces(false);
    else if (move) {
      lastMoveAt = [[move[0], move[1]], [move[2], move[3]]];
      syncPieces(move);
    }

    const targets = new Set(); const captures = new Set();
    if (selected) {
      for (const [tr, tc] of legalMoves(board, selected[0], selected[1])) {
        (board[tr][tc] === '.' ? targets : captures).add(`${tr},${tc}`);
      }
    }
    const checkedKing = over ? null : (inCheck(board, turn) ? findKingPos(turn) : null);
    cells.forEach((el) => {
      const r = Number(el.dataset.r); const c = Number(el.dataset.c); const k = `${r},${c}`;
      el.classList.toggle('is-selected', !!selected && selected[0] === r && selected[1] === c);
      el.classList.toggle('is-target', targets.has(k));
      el.classList.toggle('is-capture', captures.has(k));
      el.classList.toggle('is-check', !!checkedKing && checkedKing[0] === r && checkedKing[1] === c);
      el.classList.toggle('is-last-from', !!lastMoveAt && lastMoveAt[0][0] === r && lastMoveAt[0][1] === c);
      el.classList.toggle('is-last-to', !!lastMoveAt && lastMoveAt[1][0] === r && lastMoveAt[1][1] === c);
    });
    diffEl.textContent = DIFFS.find((d) => d.key === difficulty).label;
    turnEl.textContent = over ? '对局结束' : turn === 'r' ? '轮到你（红）' : 'AI 思考中（黑）';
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
      busy = true;
      render();
      void saveState();
      setTimeout(() => {
        const move = aiMove();
        if (move) {
          history.push({ board: board.map((row) => [...row]), turn });
          lastMove = move;
          board = applyMove(board, move);
        }
        busy = false;
        if (!allLegalMoves(board, 'r').length) { finish(false); return; }
        turn = 'r';
        render();
        void saveState();
      }, 180);
      return;
    }
    if (sideOf(ch) === 'r') { selected = [r, c]; render(); }
    else { selected = null; render(); }
  }

  async function saveState() {
    if (over) return;
    await sdk.saveProgress('chess', {
      board: board.map((row) => row.join('')), turn, difficulty,
    });
  }

  function reset() {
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
    if (busy || !history.length) return;
    const prev = history.pop();
    if (turn === 'r' && history.length) {
      // 回退到玩家上一步之前，连 AI 应手一起撤销
      const earlier = history.pop();
      board = earlier.board; turn = earlier.turn;
    } else {
      board = prev.board; turn = prev.turn;
    }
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
      msgEl.textContent = '已恢复上次对局';
      rebuildPieces(false);
      render();
      const tab = Array.from(document.querySelectorAll('.game-board-tab'))
        .find((b) => b.dataset.board === `chess:${difficulty}`);
      if (tab) tab.click();
      if (turn === 'b') {
        busy = true;
        setTimeout(() => {
          const move = aiMove();
          if (move) { lastMove = move; board = applyMove(board, move); }
          busy = false; turn = 'r'; render();
        }, 200);
      }
    } else reset();
  });
})();
