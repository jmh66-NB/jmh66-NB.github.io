const ChessEngine = (() => {
  'use strict';
  const VALUE = { K: 10000, A: 220, E: 220, H: 420, R: 900, C: 450, P: 110 };
  const START = [
    'rheakaehr', '.........', '.c.....c.', 'p.p.p.p.p', '.........',
    '.........', 'P.P.P.P.P', '.C.....C.', '.........', 'RHEAKAEHR',
  ];
  const sideOf = (ch) => (ch === '.' ? null : ch === ch.toUpperCase() ? 'r' : 'b');
  const inBoard = (r, c) => r >= 0 && r < 10 && c >= 0 && c < 9;
  const inPalace = (r, c, side) => c >= 3 && c <= 5 && (side === 'r' ? r >= 7 && r <= 9 : r <= 2);
  const crossedRiver = (r, side) => (side === 'r' ? r <= 4 : r >= 5);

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
    return out;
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

  // 在九宫内从将帅向外找攻击源。象、士无法跨河。
  const rays = [[1,0],[-1,0],[0,1],[0,-1]];
  const horses = [[1,2],[1,-2],[-1,2],[-1,-2],[2,1],[-2,1],[2,-1],[-2,-1]];
  function inCheck(b, side) {
    const red = side === 'r';
    const king = red ? 'K' : 'k';
    const pawn = red ? 'p' : 'P';
    const horse = red ? 'h' : 'H';
    const rook = red ? 'r' : 'R';
    const cannon = red ? 'c' : 'C';
    const general = red ? 'k' : 'K';
    let r = red ? 7 : 0;
    while (r < (red ? 10 : 3) && !b[r].includes(king)) r++;
    if (r === (red ? 10 : 3)) return true;
    const c = b[r].indexOf(king);
    if (b[r + (red ? -1 : 1)][c] === pawn || b[r][c-1] === pawn || b[r][c+1] === pawn) return true;
    for (const [dr, dc] of horses) {
      if (b[r+dr]?.[c+dc] === horse && b[r+Math.sign(dr)][c+Math.sign(dc)] === '.') return true;
    }
    for (const [dr, dc] of rays) {
      let screen = false;
      for (let i = r+dr, j = c+dc; inBoard(i, j); i+=dr, j+=dc) {
        const ch = b[i][j];
        if (ch === '.') continue;
        if (screen) {
          if (ch === cannon) return true;
          break;
        }
        if (ch === rook || (!dc && ch === general)) return true;
        screen = true;
      }
    }
    return false;
  }

  // 黑方为正。逐步鼓励出动马车、占中、过河，避免只按吃子价值走棋。
  function evaluate(b) {
    let score = 0;
    for (let r = 0; r < 10; r++) for (let c = 0; c < 9; c++) {
      const ch = b[r][c];
      if (ch === '.') continue;
      const black = sideOf(ch) === 'b';
      const rank = black ? r : 9-r;
      const centre = 4 - Math.abs(4-c);
      const type = ch.toUpperCase();
      let value = VALUE[type];
      if (type === 'P') value += rank * 7 + (rank >= 5 ? 50 + centre * 6 : centre * 2);
      if (type === 'H') value += centre * 5 + (rank ? 15 : 0) - Math.abs(rank-5)*2;
      if (type === 'C') value += centre * 3 + (rank === 2 && c === 4 ? 9 : 0);
      if (type === 'R') value += rank ? 12 : centre * 5;
      if (type === 'E' || type === 'A') value += c === 4 ? 10 : 0;
      if (type === 'K') value -= rank * 12;
      score += black ? value : -value;
    }
    return score;
  }

  const MATE = 100000;
  const target = (b, m) => VALUE[b[m[2]][m[3]].toUpperCase()] || 0;
  // 在普通应手后继续计算吃回和应将，避免把有保护的棋子当成白送。
  function search(b, side, depth, alpha, beta) {
    const black = side === 'b';
    const checked = inCheck(b, side);
    const tactical = depth <= 0 && !checked;
    let best = black ? -Infinity : Infinity;
    if (depth <= -4 || tactical) {
      best = evaluate(b) + (checked ? (black ? -32 : 32) : 0);
      if (depth <= -4) return best;
      if (black) alpha = Math.max(best, alpha);
      else beta = Math.min(best, beta);
      if (beta <= alpha) return best;
    }
    const moves = [];
    for (let r = 0; r < 10; r++) for (let c = 0; c < 9; c++) {
      if (sideOf(b[r][c]) !== side) continue;
      for (const [tr, tc] of pseudoMoves(b, r, c)) {
        if (!tactical || b[tr][tc] !== '.') moves.push([r,c,tr,tc]);
      }
    }
    moves.sort((a, z) => target(b,z) - target(b,a));
    for (const move of moves) {
      const next = applyMove(b, move);
      if (inCheck(next, side)) continue;
      const v = search(next, black ? 'r' : 'b', depth-1, alpha, beta);
      if (black) { best = Math.max(best,v); alpha = Math.max(best,alpha); }
      else { best = Math.min(best,v); beta = Math.min(best,beta); }
      if (beta <= alpha) break;
    }
    return Number.isFinite(best) ? best : (black ? -1 : 1) * (MATE + depth);
  }

  function choose(board, difficulty, style, history, random = Math.random) {
    const moves = allLegalMoves(board, 'b');
    if (!moves.length) return null;
    const hard = difficulty === 'hard';
    const recent = history.slice(-12).map(h => h.board.join('/'));
    const candidates = moves.map(move => {
      const [r,c,tr,tc] = move;
      const piece = board[r][c];
      const next = applyMove(board, move);
      const check = inCheck(next, 'r');
      // 黑走完一定由红方应手。简单档只看当下局面和红方直接吃子。
      let value = !hard && !allLegalMoves(next,'r').length
        ? MATE : search(next,'r',hard ? 1 : 0,-Infinity,Infinity);
      if (Math.abs(value) < MATE - 10) {
        if (recent.includes(next.join('/'))) value -= 85;
        if (check) value += style === 'attack' ? 40 : 10;
        if (style === 'attack') {
          if (piece === 'c' && tc === 4) value += 28;
          if ('rhp'.includes(piece) && tr > r) value += 12;
        } else if (style === 'guard') {
          if ('ea'.includes(piece) && tc === 4) value += 30;
          if (piece === 'h' && r === 0 && (tc === 2 || tc === 6)) value += 10;
          if (tr > 4) value -= 15;
        }
      }
      return {move,value};
    });
    candidates.sort((a,b) => b.value - a.value);
    const best = candidates[0].value;
    const margin = Math.abs(best) > MATE - 10 ? 0 : hard ? 16 : 55;
    const viable = candidates.filter(v => best-v.value <= margin);
    // 仅在相近的好棋中按权重抽取，必胜着法不参与普通随机扰动。
    const weights = viable.map(v => Math.exp((v.value-best)/(hard ? 10 : 30)));
    let draw = random() * weights.reduce((a,b) => a+b);
    const pick = weights.findIndex(w => (draw -= w) <= 0);
    return viable[Math.max(0,pick)].move;
  }

  return { START, sideOf, inCheck, legalMoves, allLegalMoves, applyMove, choose };
})();
if (typeof module !== 'undefined') module.exports = ChessEngine;
