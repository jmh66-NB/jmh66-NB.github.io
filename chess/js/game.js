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
    <div class="game-info-row"><span>难度 <strong id="g-diff">困难</strong></span><span>回合 <strong id="g-turn">红方先行</strong></span></div>
    <div id="g-board" class="game-grid-board" style="grid-template-columns:repeat(9,1fr);max-width:450px;"></div>
    <div class="game-controls"><button id="g-undo" class="game-btn" type="button">悔棋</button><button id="g-restart" class="game-btn primary" type="button">重新开始</button></div>
    <p id="g-msg" class="game-message">红方为你，黑方为 AI。点击己方棋子再点目标格走子；将死或困毙对方即获胜。</p>`;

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

  function render() {
    boardEl.innerHTML = board.flat().map((ch, idx) => {
      const r = Math.floor(idx / 9); const c = idx % 9;
      const isSel = selected && selected[0] === r && selected[1] === c;
      const target = selected && legalMoves(board, selected[0], selected[1])
        .some(([tr, tc]) => tr === r && tc === c);
      const color = sideOf(ch) === 'r' ? '#dc2626' : '#1e293b';
      const bg = isSel ? 'var(--brand-gradient)' : target ? 'rgba(16,185,129,.28)' : (r === 4 || r === 5) ? 'rgba(99,102,241,.08)' : 'rgba(120,130,160,.12)';
      return `<button type="button" class="game-cell" data-r="${r}" data-c="${c}" style="background:${bg};color:${isSel ? '#fff' : color};font-size:20px;cursor:pointer;border-radius:4px;aspect-ratio:1;">${GLYPH[ch] || ''}</button>`;
    }).join('');
    boardEl.querySelectorAll('[data-r]').forEach((btn) => {
      btn.addEventListener('click', () => clickCell(Number(btn.dataset.r), Number(btn.dataset.c)));
    });
    diffEl.textContent = DIFFS.find((d) => d.key === difficulty).label;
    turnEl.textContent = over ? '对局结束' : turn === 'r' ? '轮到你（红）' : 'AI 思考中（黑）';
  }

  function finish(humanWon) {
    over = true;
    if (humanWon) {
      msgEl.textContent = '将死 / 困毙黑方，你赢了！胜场 +1';
      msgEl.className = 'game-message win';
      void sdk.submitResult({
        gameKey: 'chess', boardKey: `chess:${difficulty}`, metric: 'wins', delta: 1,
      });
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
      board = applyMove(board, [selected[0], selected[1], r, c]);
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
    msgEl.textContent = '红方为你，黑方为 AI。点击己方棋子再点目标格走子。';
    msgEl.className = 'game-message';
    void sdk.saveProgress('chess', null);
    render();
  }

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
    over = false; selected = null;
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
      msgEl.textContent = '已恢复上次对局';
      render();
      const tab = Array.from(document.querySelectorAll('.game-board-tab'))
        .find((b) => b.dataset.board === `chess:${difficulty}`);
      if (tab) tab.click();
      if (turn === 'b') {
        busy = true;
        setTimeout(() => {
          const move = aiMove();
          if (move) board = applyMove(board, move);
          busy = false; turn = 'r'; render();
        }, 200);
      }
    } else reset();
  });
})();
