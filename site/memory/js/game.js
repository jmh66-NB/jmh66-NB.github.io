(() => {
  'use strict';
  const sdk = window.GameSdk.setup({
    gameKey: 'memory', title: '数字记忆', icon: '🧠',
    subtitle: '记住依次亮起的数字顺序并重复输入，每通过一轮分数更高',
    boards: [{ key: 'memory', label: '数字记忆 · 经典', metric: 'score' }],
  });

  const stage = document.getElementById('game-stage');
  stage.innerHTML = `
    <div class="memory-game">
      <div class="game-info-row"><span>当前轮次 <strong id="g-round">1</strong></span><span>本局得分 <strong id="g-score">0</strong></span></div>
      <div class="mem-shell">
        <div id="g-board" class="game-grid-board"></div>
        <div class="mem-toast" id="g-toast" aria-live="polite"></div>
      </div>
      <div class="mem-progress" id="g-progress" aria-hidden="true"><i id="g-progress-fill"></i></div>
      <div class="game-controls"><button id="g-start" class="game-btn primary" type="button">开始游戏</button></div>
      <p id="g-msg" class="game-message">每轮多记一位，整串数字重新随机，亮起速度逐渐加快。</p>
    </div>`;

  const boardEl = document.getElementById('g-board');
  const roundEl = document.getElementById('g-round');
  const scoreEl = document.getElementById('g-score');
  const msgEl = document.getElementById('g-msg');
  const progressEl = document.getElementById('g-progress');
  const progressFill = document.getElementById('g-progress-fill');
  const toastEl = document.getElementById('g-toast');
  let cells = [];
  for (let i = 0; i < 9; i += 1) {
    const cell = document.createElement('button');
    cell.type = 'button';
    cell.className = 'game-cell';
    cell.textContent = i + 1;
    cell.dataset.index = i + 1;
    cell.addEventListener('click', () => input(i + 1));
    cells.push(cell);
    boardEl.appendChild(cell);
  }

  let sequence = [];
  let round = 1;
  let score = 0;
  let step = 0;
  let showing = false;
  let playing = false;
  let submitted = 0;
  let timers = [];
  let toastTimer = null;

  function clearTimers() { timers.forEach(clearTimeout); timers = []; }
  function wait(ms) { return new Promise((resolve) => { timers.push(setTimeout(resolve, ms)); }); }

  function showToast(text) {
    toastEl.textContent = text;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('show'), 1100);
  }

  function startProgress(total) {
    progressEl.classList.add('show');
    progressFill.style.transition = 'none';
    progressFill.style.width = '100%';
    void progressFill.offsetWidth;
    progressFill.style.transition = `width ${total}ms linear`;
    progressFill.style.width = '0%';
  }

  function endProgress() {
    progressEl.classList.remove('show');
    progressFill.style.transition = 'none';
    progressFill.style.width = '0%';
  }

  function bumpScore() {
    scoreEl.classList.remove('is-bump');
    void scoreEl.offsetWidth;
    scoreEl.classList.add('is-bump');
    window.setTimeout(() => scoreEl.classList.remove('is-bump'), 360);
  }

  function bumpBoard() {
    boardEl.classList.remove('is-passed');
    void boardEl.offsetWidth;
    boardEl.classList.add('is-passed');
    window.setTimeout(() => boardEl.classList.remove('is-passed'), 700);
  }

  function render() {
    roundEl.textContent = round;
    scoreEl.textContent = score;
  }

  async function showSequence() {
    showing = true;
    playing = false;
    step = 0;
    msgEl.textContent = `第 ${round} 轮 · 请记住 ${sequence.length} 个新数字`;
    msgEl.className = 'game-message';
    cells.forEach((c) => c.classList.remove('is-active', 'is-correct', 'is-wrong'));
    const per = Math.max(320, 620 - round * 15);
    const total = 450 + sequence.length * (per + 180);
    startProgress(total);
    await wait(450);
    for (const value of sequence) {
      cells[value - 1].classList.add('is-active');
      await wait(per);
      cells[value - 1].classList.remove('is-active');
      await wait(180);
    }
    endProgress();
    showing = false;
    playing = true;
    msgEl.textContent = `轮到你了：按顺序点击 ${sequence.length} 个数字`;
  }

  async function nextRound() {
    // 整轮重抽。首位避开上一轮的首位，同一轮避免连续点亮同一格。
    let avoid = sequence[0];
    sequence = Array.from({ length: round }, () => {
      const n = 1 + Math.floor(Math.random() * (avoid ? 8 : 9));
      const value = avoid && n >= avoid ? n + 1 : n;
      avoid = value;
      return value;
    });
    score += round * 10;
    render();
    bumpScore();
    if (score > submitted) {
      submitted = score;
      void sdk.submitResult({ gameKey: 'memory', boardKey: 'memory', metric: 'score', value: score });
    }
    void sdk.saveProgress('memory', { sequence, round, score });
    await showSequence();
  }

  function input(value) {
    if (!playing || showing) return;
    const clicked = cells[value - 1];
    if (value !== sequence[step]) {
      playing = false;
      clicked.classList.add('is-wrong');
      msgEl.textContent = `记错啦，正确顺序是 ${sequence.join(' → ')}，本局得分 ${score}`;
      msgEl.className = 'game-message lose';
      showToast('记错啦');
      void sdk.submitResult({ gameKey: 'memory', boardKey: 'memory', metric: 'score', value: score });
      void sdk.saveProgress('memory', null);
      return;
    }
    step += 1;
    clicked.classList.add('is-correct');
    window.setTimeout(() => clicked.classList.remove('is-correct'), 480);
    if (step === sequence.length) {
      playing = false;
      msgEl.textContent = `第 ${round} 轮通过！`;
      msgEl.className = 'game-message win';
      showToast(`第 ${round} 轮通过`);
      bumpBoard();
      round += 1;
      timers.push(setTimeout(() => { void nextRound(); }, 800));
    }
  }

  function start() {
    clearTimers();
    clearTimeout(toastTimer);
    toastEl.classList.remove('show');
    sequence = [];
    round = 1;
    score = 0;
    submitted = 0;
    cells.forEach((c) => c.classList.remove('is-active', 'is-correct', 'is-wrong'));
    boardEl.classList.remove('is-passed');
    endProgress();
    render();
    void nextRound();
  }

  document.getElementById('g-start').addEventListener('click', start);

  void sdk.loadProgress('memory').then((saved) => {
    if (sequence.length) return; // 等待读档期间已手动开始。
    if (saved && Array.isArray(saved.sequence) && saved.sequence.length
        && saved.sequence.every(v => Number.isInteger(v) && v >= 1 && v <= 9)) {
      sequence = saved.sequence;
      round = sequence.length;
      score = Number(saved.score) || 0;
      submitted = score;
      render();
      void showSequence();
    }
  });
})();
