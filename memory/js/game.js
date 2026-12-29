(() => {
  'use strict';
  const sdk = window.GameSdk.setup({
    gameKey: 'memory', title: '数字记忆', icon: '🧠',
    subtitle: '记住依次亮起的数字顺序并重复输入，每通过一轮分数更高',
    boards: [{ key: 'memory', label: '数字记忆 · 经典', metric: 'score' }],
  });

  const stage = document.getElementById('game-stage');
  stage.innerHTML = `
    <div class="game-info-row"><span>当前轮次 <strong id="g-round">1</strong></span><span>本局得分 <strong id="g-score">0</strong></span></div>
    <div id="g-board" class="game-grid-board" style="grid-template-columns:repeat(3,1fr);max-width:330px;"></div>
    <div class="game-controls"><button id="g-start" class="game-btn primary" type="button">开始游戏</button></div>
    <p id="g-msg" class="game-message">点击“开始游戏”，记住亮起的数字顺序。</p>`;

  const boardEl = document.getElementById('g-board');
  const roundEl = document.getElementById('g-round');
  const scoreEl = document.getElementById('g-score');
  const msgEl = document.getElementById('g-msg');
  let cells = [];
  for (let i = 0; i < 9; i += 1) {
    const cell = document.createElement('button');
    cell.type = 'button';
    cell.className = 'game-cell';
    cell.style.cursor = 'pointer';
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

  function clearTimers() { timers.forEach(clearTimeout); timers = []; }
  function wait(ms) { return new Promise((resolve) => { timers.push(setTimeout(resolve, ms)); }); }

  function render() {
    roundEl.textContent = round;
    scoreEl.textContent = score;
  }

  async function showSequence() {
    showing = true;
    playing = false;
    step = 0;
    msgEl.textContent = `第 ${round} 轮：仔细看…`;
    msgEl.className = 'game-message';
    cells.forEach((c) => c.classList.remove('is-active'));
    await wait(450);
    for (const value of sequence) {
      cells[value - 1].style.background = 'var(--brand-gradient)';
      cells[value - 1].style.color = '#fff';
      await wait(Math.max(320, 620 - round * 15));
      cells[value - 1].style.background = '';
      cells[value - 1].style.color = '';
      await wait(180);
    }
    showing = false;
    playing = true;
    msgEl.textContent = `轮到你了：按顺序点击 ${sequence.length} 个数字`;
  }

  async function nextRound() {
    sequence.push(1 + Math.floor(Math.random() * 9));
    score += round * 10;
    render();
    if (score > submitted) {
      submitted = score;
      void sdk.submitResult({ gameKey: 'memory', boardKey: 'memory', metric: 'score', value: score });
    }
    void sdk.saveProgress('memory', { sequence, round, score });
    await showSequence();
  }

  function input(value) {
    if (!playing || showing) return;
    if (value !== sequence[step]) {
      playing = false;
      msgEl.textContent = `记错啦，正确顺序是 ${sequence.join(' → ')}，本局得分 ${score}`;
      msgEl.className = 'game-message lose';
      void sdk.submitResult({ gameKey: 'memory', boardKey: 'memory', metric: 'score', value: score });
      void sdk.saveProgress('memory', null);
      return;
    }
    step += 1;
    if (step === sequence.length) {
      playing = false;
      msgEl.textContent = `第 ${round} 轮通过！`;
      msgEl.className = 'game-message win';
      round += 1;
      timers.push(setTimeout(() => { void nextRound(); }, 800));
    }
  }

  function start() {
    clearTimers();
    sequence = [];
    round = 1;
    score = 0;
    submitted = 0;
    render();
    void nextRound();
  }

  document.getElementById('g-start').addEventListener('click', start);

  void sdk.loadProgress('memory').then((saved) => {
    if (saved && Array.isArray(saved.sequence) && saved.sequence.length) {
      sequence = saved.sequence;
      round = Number(saved.round) || sequence.length;
      score = Number(saved.score) || 0;
      submitted = score;
      render();
      msgEl.textContent = `已恢复第 ${round} 轮进度，点击“开始新局”重来或继续输入顺序`;
      void showSequence();
    }
  });
})();
