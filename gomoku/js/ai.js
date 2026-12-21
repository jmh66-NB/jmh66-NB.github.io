(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.GomokuAI = api;
  }
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  const SIZE = 15;
  const EMPTY = 0;
  const BLACK = 1;
  const WHITE = 2;
  const DRAW = 3;

  const DIRECTIONS = [
    [1, 0],
    [0, 1],
    [1, 1],
    [1, -1],
  ];

  // 以落点为中心、长度为 9 的直线棋型评分。
  // 1 = 己方，0 = 空位，2 = 对方或边界。
  const PATTERN_RULES = [
    { re: /11111/, score: 10000000 },
    { re: /011110/, score: 1000000 },
    { re: /011112|211110|11110|01111|10111|11011|11101/, score: 100000 },
    { re: /001110|011100|010110|011010/, score: 20000 },
    { re: /211100|001112|211010|010112|210110|011012/, score: 2000 },
    { re: /001100|011000|000110|010100|001010|010010/, score: 300 },
    { re: /211000|000112|210100|001012|210010|010012/, score: 30 },
  ];

  function createBoard() {
    return Array.from({ length: SIZE }, function () {
      return new Array(SIZE).fill(EMPTY);
    });
  }

  function inBounds(row, col) {
    return row >= 0 && row < SIZE && col >= 0 && col < SIZE;
  }

  function getWinningLine(board, row, col, player) {
    for (const direction of DIRECTIONS) {
      const dr = direction[0];
      const dc = direction[1];
      const back = [];
      const forward = [];

      for (let step = 1; ; step += 1) {
        const rr = row - dr * step;
        const cc = col - dc * step;
        if (!inBounds(rr, cc) || board[rr][cc] !== player) {
          break;
        }
        back.unshift([rr, cc]);
      }

      for (let step = 1; ; step += 1) {
        const rr = row + dr * step;
        const cc = col + dc * step;
        if (!inBounds(rr, cc) || board[rr][cc] !== player) {
          break;
        }
        forward.push([rr, cc]);
      }

      if (back.length + 1 + forward.length >= 5) {
        return back.concat([[row, col]], forward);
      }
    }

    return null;
  }

  function isWinningMove(board, row, col, player) {
    if (!inBounds(row, col) || board[row][col] !== EMPTY) {
      return false;
    }

    board[row][col] = player;
    try {
      return Boolean(getWinningLine(board, row, col, player));
    } finally {
      board[row][col] = EMPTY;
    }
  }

  function isBoardFull(board) {
    for (let row = 0; row < SIZE; row += 1) {
      for (let col = 0; col < SIZE; col += 1) {
        if (board[row][col] === EMPTY) {
          return false;
        }
      }
    }
    return true;
  }

  function hasStones(board) {
    for (let row = 0; row < SIZE; row += 1) {
      for (let col = 0; col < SIZE; col += 1) {
        if (board[row][col] !== EMPTY) {
          return true;
        }
      }
    }
    return false;
  }

  function getCandidateMoves(board) {
    if (!hasStones(board)) {
      const center = Math.floor(SIZE / 2);
      return [[center, center]];
    }

    const moves = [];
    for (let row = 0; row < SIZE; row += 1) {
      for (let col = 0; col < SIZE; col += 1) {
        if (board[row][col] !== EMPTY) {
          continue;
        }

        let nearby = false;
        for (let dr = -2; dr <= 2 && !nearby; dr += 1) {
          for (let dc = -2; dc <= 2; dc += 1) {
            if (dr === 0 && dc === 0) {
              continue;
            }
            const rr = row + dr;
            const cc = col + dc;
            if (inBounds(rr, cc) && board[rr][cc] !== EMPTY) {
              nearby = true;
              break;
            }
          }
        }

        if (nearby) {
          moves.push([row, col]);
        }
      }
    }
    return moves;
  }

  function buildLine(board, row, col, player, dr, dc) {
    let line = '';
    for (let step = -4; step <= 4; step += 1) {
      if (step === 0) {
        line += '1';
        continue;
      }
      const rr = row + dr * step;
      const cc = col + dc * step;
      if (!inBounds(rr, cc)) {
        line += '2';
        continue;
      }
      const value = board[rr][cc];
      if (value === EMPTY) {
        line += '0';
      } else if (value === player) {
        line += '1';
      } else {
        line += '2';
      }
    }
    return line;
  }

  function evaluatePoint(board, row, col, player) {
    if (board[row][col] !== EMPTY) {
      return -1;
    }

    let total = 0;
    for (const direction of DIRECTIONS) {
      const line = buildLine(board, row, col, player, direction[0], direction[1]);
      for (const rule of PATTERN_RULES) {
        if (rule.re.test(line)) {
          total += rule.score;
          break;
        }
      }
    }
    return total;
  }

  function scoreCandidate(board, row, col, aiPlayer, humanPlayer, defenseWeight) {
    const attack = evaluatePoint(board, row, col, aiPlayer);
    const defense = evaluatePoint(board, row, col, humanPlayer);
    const center = Math.floor(SIZE / 2);
    const centrality = 14 - Math.abs(row - center) - Math.abs(col - center);
    return attack + defense * defenseWeight + centrality * 0.2;
  }

  function pickBestFromBlocks(board, blocks, humanPlayer) {
    let best = blocks[0];
    let bestScore = -Infinity;
    for (const move of blocks) {
      const score = evaluatePoint(board, move[0], move[1], humanPlayer);
      if (score > bestScore) {
        best = move;
        bestScore = score;
      }
    }
    return { row: best[0], col: best[1] };
  }

  function chooseMove(board, aiPlayer, humanPlayer, mode) {
    const isNormal = mode === 'normal';
    const candidates = getCandidateMoves(board);

    if (candidates.length === 0) {
      return null;
    }
    if (candidates.length === 1) {
      return { row: candidates[0][0], col: candidates[0][1] };
    }

    // 能直接连五时先连五。
    for (const move of candidates) {
      if (isWinningMove(board, move[0], move[1], aiPlayer)) {
        return { row: move[0], col: move[1] };
      }
    }

    // 对手下一步能连五时必须堵。
    const blocks = candidates.filter(function (move) {
      return isWinningMove(board, move[0], move[1], humanPlayer);
    });
    if (blocks.length > 0) {
      const bestBlock = pickBestFromBlocks(board, blocks, humanPlayer);
      return bestBlock;
    }

    const defenseWeight = isNormal ? 0.92 : 0.65;
    const scored = candidates.map(function (move) {
      return {
        row: move[0],
        col: move[1],
        score: scoreCandidate(board, move[0], move[1], aiPlayer, humanPlayer, defenseWeight),
      };
    });

    scored.sort(function (a, b) {
      if (b.score !== a.score) {
        return b.score - a.score;
      }
      return a.row - b.row || a.col - b.col;
    });

    if (!isNormal) {
      // 简单模式会从几个不错的落点中随机挑一个，偶尔“放水”。
      const poolSize = Math.min(4, scored.length);
      const weights = [0.55, 0.25, 0.12, 0.08];
      let roll = Math.random();
      let chosen = scored[0];
      for (let index = 0; index < poolSize; index += 1) {
        roll -= weights[index];
        if (roll <= 0) {
          chosen = scored[index];
          break;
        }
      }
      return { row: chosen.row, col: chosen.col };
    }

    return { row: scored[0].row, col: scored[0].col };
  }

  return {
    SIZE: SIZE,
    EMPTY: EMPTY,
    BLACK: BLACK,
    WHITE: WHITE,
    DRAW: DRAW,
    DIRECTIONS: DIRECTIONS,
    createBoard: createBoard,
    inBounds: inBounds,
    getWinningLine: getWinningLine,
    isWinningMove: isWinningMove,
    isBoardFull: isBoardFull,
    getCandidateMoves: getCandidateMoves,
    evaluatePoint: evaluatePoint,
    chooseMove: chooseMove,
  };
});
