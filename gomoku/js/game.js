(function () {
  'use strict';

  const AI = window.GomokuAI;
  const canvas = document.getElementById('board');
  const ctx = canvas && canvas.getContext('2d');
  const statusEl = document.getElementById('status');
  const moveCountEl = document.getElementById('move-count');
  const tipsEl = document.getElementById('tips');
  const whale = window.GomokuWhale;
  let marker, markerTimer;
  const undoBtn = document.getElementById('undo-btn');
  const restartBtn = document.getElementById('restart-btn');
  const modeSelect = document.getElementById('mode-select');

  if (!AI || !canvas || !ctx) {
    return;
  }

  const SIZE = AI.SIZE;
  const EMPTY = AI.EMPTY;
  const BLACK = AI.BLACK;
  const WHITE = AI.WHITE;
  const DRAW = AI.DRAW;
  const MARGIN_RATIO = 0.075;
  const STAR_POINTS = [[3, 3], [3, 11], [7, 7], [11, 3], [11, 11]];

  let online = null;
  let state = {
    board: AI.createBoard(),
    moves: [],
    winner: 0,
    winLine: null,
    gameOver: false,
    aiThinking: false,
    aiTimer: null,
    hover: null,
    lastMove: null,
    geom: null,
  };

  function geometryFor(size) {
    const margin = size * MARGIN_RATIO;
    return {
      size: size,
      margin: margin,
      cell: (size - margin * 2) / (SIZE - 1),
    };
  }

  function isPlayerTurn() {
    if (online) return online.canMove();
    return !state.gameOver && !state.aiThinking && state.moves.length % 2 === 0;
  }

  function resizeCanvas() {
    const rect = canvas.getBoundingClientRect();
    const cssSize = Math.max(1, rect.width || canvas.clientWidth || 600);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const pixelSize = Math.max(1, Math.round(cssSize * dpr));

    if (canvas.width !== pixelSize || canvas.height !== pixelSize) {
      canvas.width = pixelSize;
      canvas.height = pixelSize;
    }

    state.geom = geometryFor(cssSize);
    draw();
  }

  function cellFromPoint(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const geom = geometryFor(rect.width || canvas.clientWidth || 600);
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    const col = Math.round((x - geom.margin) / geom.cell);
    const row = Math.round((y - geom.margin) / geom.cell);

    if (!AI.inBounds(row, col)) {
      return null;
    }

    const dx = x - (geom.margin + col * geom.cell);
    const dy = y - (geom.margin + row * geom.cell);
    const hitRadius = geom.cell * 0.48;

    if (dx * dx + dy * dy > hitRadius * hitRadius) {
      return null;
    }

    return { row: row, col: col };
  }

  function drawGrid(geom) {
    const margin = geom.margin;
    const cell = geom.cell;
    const end = margin + cell * (SIZE - 1);

    ctx.save();
    ctx.strokeStyle = 'rgba(92, 59, 26, 0.68)';
    ctx.lineWidth = Math.max(1, geom.size * 0.0022);

    for (let index = 0; index < SIZE; index += 1) {
      const pos = margin + index * cell;

      ctx.beginPath();
      ctx.moveTo(margin, pos);
      ctx.lineTo(end, pos);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(pos, margin);
      ctx.lineTo(pos, end);
      ctx.stroke();
    }

    ctx.strokeStyle = 'rgba(76, 48, 20, 0.82)';
    ctx.lineWidth = Math.max(1.2, geom.size * 0.003);
    ctx.strokeRect(margin, margin, cell * (SIZE - 1), cell * (SIZE - 1));

    ctx.fillStyle = 'rgba(76, 48, 20, 0.86)';
    for (const point of STAR_POINTS) {
      ctx.beginPath();
      ctx.arc(margin + point[1] * cell, margin + point[0] * cell, Math.max(2, cell * 0.09), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '600 ' + Math.max(9,cell*.38) + 'px system-ui';
    ctx.fillStyle = '#69411f';
    for (let i = 0; i < SIZE; i++) {
      const pos = margin + i*cell;
      ctx.fillText(String.fromCharCode(65+i),pos,margin*.4);
      ctx.fillText(i+1,margin*.4,pos);
    }
    ctx.restore();
  }

  function drawWinLine(geom) {
    if (!state.winLine || state.winLine.length < 2) {
      return;
    }

    const first = state.winLine[0];
    const last = state.winLine[state.winLine.length - 1];

    ctx.save();
    ctx.strokeStyle = 'rgba(255, 205, 105, 0.55)';
    ctx.lineWidth = geom.cell * 0.48;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(geom.margin + first[1] * geom.cell, geom.margin + first[0] * geom.cell);
    ctx.lineTo(geom.margin + last[1] * geom.cell, geom.margin + last[0] * geom.cell);
    ctx.stroke();
    ctx.restore();
  }

  function drawStone(row, col, player) {
    const geom = state.geom;
    const x = geom.margin + col * geom.cell;
    const y = geom.margin + row * geom.cell;
    const radius = geom.cell * 0.43;

    ctx.save();

    ctx.beginPath();
    ctx.ellipse(x + radius * 0.08, y + radius * 0.15, radius, radius * 0.92, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(40, 22, 8, 0.28)';
    ctx.fill();

    const gradient = ctx.createRadialGradient(
      x - radius * 0.35,
      y - radius * 0.4,
      radius * 0.05,
      x,
      y,
      radius * 1.05
    );

    if (player === BLACK) {
      gradient.addColorStop(0, '#6a6a6a');
      gradient.addColorStop(0.4, '#2c2c2c');
      gradient.addColorStop(1, '#070707');
    } else {
      gradient.addColorStop(0, '#ffffff');
      gradient.addColorStop(0.55, '#f1f1f1');
      gradient.addColorStop(1, '#c8c8c8');
    }

    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fillStyle = gradient;
    ctx.fill();

    ctx.lineWidth = Math.max(1, geom.cell * 0.03);
    ctx.strokeStyle = player === BLACK ? 'rgba(0, 0, 0, 0.45)' : 'rgba(95, 75, 50, 0.35)';
    ctx.stroke();

    ctx.beginPath();
    ctx.ellipse(x - radius * 0.33, y - radius * 0.38, radius * 0.22, radius * 0.13, -0.7, 0, Math.PI * 2);
    ctx.fillStyle = player === BLACK ? 'rgba(255, 255, 255, 0.16)' : 'rgba(255, 255, 255, 0.85)';
    ctx.fill();

    ctx.restore();
  }

  function drawWinRings(geom) {
    if (!state.winLine) {
      return;
    }

    ctx.save();
    ctx.strokeStyle = '#ffd166';
    ctx.lineWidth = Math.max(1.6, geom.cell * 0.07);
    ctx.shadowColor = 'rgba(255, 209, 102, 0.75)';
    ctx.shadowBlur = geom.cell * 0.35;

    for (const point of state.winLine) {
      ctx.beginPath();
      ctx.arc(
        geom.margin + point[1] * geom.cell,
        geom.margin + point[0] * geom.cell,
        geom.cell * 0.47,
        0,
        Math.PI * 2
      );
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawLastMoveDot(geom) {
    if (!state.lastMove) {
      return;
    }

    const x = geom.margin + state.lastMove.col * geom.cell;
    const y = geom.margin + state.lastMove.row * geom.cell;
    const radius = Math.max(1.7, geom.cell * 0.1);

    ctx.save();
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fillStyle = '#ff5d5d';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(x - radius * 0.25, y - radius * 0.25, radius * 0.3, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
    ctx.fill();
    ctx.restore();
  }

  function drawStones(geom) {
    for (let row = 0; row < SIZE; row += 1) {
      for (let col = 0; col < SIZE; col += 1) {
        const stone = state.board[row][col];
        if (stone !== EMPTY) {
          drawStone(row, col, stone);
        }
      }
    }

    drawWinRings(geom);
    drawLastMoveDot(geom);
  }

  function draw() {
    const geom = state.geom;
    if (!geom) {
      return;
    }

    const scale = canvas.width / geom.size;
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.clearRect(0, 0, geom.size, geom.size);

    drawGrid(geom);
    drawWinLine(geom);
    drawStones(geom);
    if (marker && !online) {
      ctx.beginPath();
      ctx.arc(geom.margin+marker.col*geom.cell,geom.margin+marker.row*geom.cell,geom.cell*.51,0,Math.PI*2);
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#007897';
      ctx.stroke();
    }

    if (state.hover && isPlayerTurn() && state.board[state.hover.row][state.hover.col] === EMPTY) {
      ctx.save();
      ctx.globalAlpha = 0.36;
      drawStone(state.hover.row, state.hover.col, online ? online.color : BLACK);
      ctx.restore();
    }
  }

  function updateUI() {
    const key = online ? 'online' : modeSelect.value;
    document.querySelector('.back-link[href*="leaderboard"]').href = '../leaderboard.html?board=gomoku:' + key + '#boards';
    if (online) {
      moveCountEl.textContent = state.moves.length + ' 手';
      canvas.classList.toggle('can-play', isPlayerTurn());
      return;
    }
    let statusText = '轮到你了';
    let statusState = 'player';
    let tip = state.lastMove ? '大肥鱼落在 ' + whale.coord(state.lastMove) + '，轮到你执黑。' : '点击交叉点落子，先连成五子就赢。';

    if (state.gameOver) {
      if (state.winner === BLACK) {
        statusText = '你赢了！';
        statusState = 'win';
        tip = '五子连珠！点「重开」再来一局，也可以「悔棋」回去继续下。';
      } else if (state.winner === WHITE) {
        statusText = '大肥鱼赢了';
        statusState = 'lose';
        tip = '大肥鱼先连成了五子。点「重开」再挑战一次吧。';
      } else {
        statusText = '平局';
        statusState = 'draw';
        tip = '棋盘下满了，这一局平局。点「重开」再来一局。';
      }
    } else if (state.aiThinking) {
      statusText = '大肥鱼落子中';
      statusState = 'thinking';
      tip = '黑棋落在 ' + whale.coord(state.lastMove) + '，等待白棋回应。';
    }

    statusEl.textContent = statusText;
    statusEl.dataset.state = statusState;
    modeSelect.disabled = state.moves.length > 0;
    moveCountEl.textContent = state.moves.length + ' 手';
    tipsEl.textContent = tip;
    undoBtn.disabled = state.aiThinking || state.moves.length === 0;
    canvas.classList.toggle('can-play', isPlayerTurn());
  }

  function setHover(cell) {
    const previous = state.hover;
    if (
      (previous === null && cell === null) ||
      (previous && cell && previous.row === cell.row && previous.col === cell.col)
    ) {
      return;
    }
    state.hover = cell;
    draw();
  }

  function makeMove(row, col, player) {
    state.board[row][col] = player;
    if (!state.moves.length) state.startMode = modeSelect.value;
    state.moves.push({ row: row, col: col, player: player });
    state.lastMove = { row: row, col: col };
    state.hover = null;

    const winLine = AI.getWinningLine(state.board, row, col, player);
    if (winLine) {
      state.gameOver = true;
      state.winner = player;
      state.winLine = winLine;
      if (!online && player === BLACK && !state.ranked) {
        state.ranked = true;
        window.Arcade?.record('gomoku:' + state.startMode, (state.moves.length + 1) / 2);
      }
      return;
    }

    if (state.moves.length === SIZE * SIZE) {
      state.gameOver = true;
      state.winner = DRAW;
      state.winLine = null;
      return;
    }

    state.gameOver = false;
    state.winner = 0;
    state.winLine = null;
  }

  function startAI() {
    state.aiThinking = true;
    state.hover = null;
    whale.think();
    updateUI();
    draw();

    state.aiTimer = window.setTimeout(function () {
      state.aiTimer = null;
      const move = AI.chooseMove(state.board, WHITE, BLACK, modeSelect.value);
      if (!move) {
        whale.cancel();
        state.aiThinking = false;
        state.gameOver = true;
        state.winner = DRAW;
        updateUI();
        draw();
        return;
      }
      const black = state.lastMove;
      whale.run(move, geometryFor, function place() {
        // 触盘帧绘制白子，等大肥鱼让开交叉点再交给玩家。
        makeMove(move.row, move.col, WHITE);
        whale.show(whale.readTurn(state.board,black,move,state.moves.length));
        draw();
      }, function ready() {
        state.aiThinking = false;
        updateUI();
        draw();
      });
    }, modeSelect.value === 'easy' ? 155 : 235);
  }

  function playPlayerMove(row, col) {
    whale.cancel();
    marker = null;
    makeMove(row, col, BLACK);
    state.hover = null;

    if (state.gameOver) {
      if (state.winner === BLACK) whale.idle('lost');
      else whale.show({kind:'draw',face:8,text:'满盘啦，平分一条小鱼干吧。'});
      updateUI();
      draw();
      return;
    }

    startAI();
  }

  function undoMove() {
    if (state.aiThinking || state.moves.length === 0) {
      return;
    }

    if (state.aiTimer) {
      window.clearTimeout(state.aiTimer);
      state.aiTimer = null;
    }

    whale.cancel();
    marker = null;
    whale.idle('undo');
    const removeCount = state.moves.length % 2 === 0 ? 2 : 1;
    for (let index = 0; index < removeCount && state.moves.length > 0; index += 1) {
      const move = state.moves.pop();
      state.board[move.row][move.col] = EMPTY;
    }

    state.gameOver = false;
    state.winner = 0;
    state.winLine = null;
    state.aiThinking = false;
    state.hover = null;
    state.lastMove = state.moves.length
      ? { row: state.moves[state.moves.length - 1].row, col: state.moves[state.moves.length - 1].col }
      : null;

    whale.dock(state.lastMove,geometryFor);
    updateUI();
    draw();
  }

  function resetGame() {
    whale.cancel();
    marker = null;
    whale.dock(null,geometryFor);
    whale.idle('reset');
    state.ranked = false;
    document.getElementById('rank-note').textContent = '';
    if (state.aiTimer) {
      window.clearTimeout(state.aiTimer);
      state.aiTimer = null;
    }

    state.board = AI.createBoard();
    state.moves = [];
    state.winner = 0;
    state.winLine = null;
    state.gameOver = false;
    state.aiThinking = false;
    state.hover = null;
    state.lastMove = null;

    updateUI();
    draw();
  }

  canvas.addEventListener('click', function (event) {
    if (!isPlayerTurn()) {
      return;
    }

    const cell = cellFromPoint(event.clientX, event.clientY);
    if (!cell || state.board[cell.row][cell.col] !== EMPTY) {
      return;
    }

    if (online) online.move(cell.row, cell.col);
    else playPlayerMove(cell.row, cell.col);
  });

  canvas.addEventListener('pointermove', function (event) {
    if (event.pointerType && event.pointerType !== 'mouse') {
      return;
    }

    if (!isPlayerTurn()) {
      setHover(null);
      return;
    }

    const cell = cellFromPoint(event.clientX, event.clientY);
    if (cell && state.board[cell.row][cell.col] === EMPTY) {
      setHover(cell);
    } else {
      setHover(null);
    }
  });

  canvas.addEventListener('pointerleave', function () {
    setHover(null);
  });

  undoBtn.addEventListener('click', undoMove);
  restartBtn.addEventListener('click', resetGame);

  if (typeof ResizeObserver !== 'undefined') {
    const observer = new ResizeObserver(function () {
      resizeCanvas();
    });
    observer.observe(canvas);
  }

  window.addEventListener('resize', resizeCanvas);
  window.addEventListener('load', resizeCanvas);

  whale.dock(null,geometryFor);
  whale.interact(function highlight(point) {
    clearTimeout(markerTimer);
    marker = point;
    draw();
    markerTimer = setTimeout(() => { marker = null; draw(); },3200);
  });
  resizeCanvas();
  updateUI();

  // Keep the AI board independent, including an interrupted thinking turn.
  const local = state;
  window.setupGomokuOnline(function renderRoom(controller, room) {
    if (!controller) {
      online = null;
      state = local;
      if (state.aiThinking) startAI();
    } else {
      if (!online) {
        whale.cancel();
        // 停靠途中切换模式时，已落下的白子不能在恢复时再下一次。
        if (local.moves.length % 2 === 0) local.aiThinking = false;
        marker = null;
        window.clearTimeout(local.aiTimer);
        local.aiTimer = null;
        local.hover = null;
      }
      online = controller;
      if (!room) {
        state = { board: AI.createBoard(), moves: [], hover: null, geom: local.geom };
        return;
      }
      if (state === local || state.version !== room.version || state.code !== room.code) {
        state = { ...room, board: AI.createBoard(), geom: state.geom, hover: null,
          lastMove: room.moves.at(-1), winLine: null };
        for (const move of room.moves) state.board[move.row][move.col] = move.player;
        if (room.reason === 'five') {
          const { row, col, player } = state.lastMove;
          state.winLine = AI.getWinningLine(state.board, row, col, player);
        }
      }
    }
    resizeCanvas();
    updateUI();
  });
})();
