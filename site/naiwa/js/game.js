(() => {
  'use strict';

  const GAME_KEY = 'naiwa';
  const PAIRS = 6;              // 6 对，4×3 布局
  const TIMED_START = 90;       // 挑战模式起始秒数
  const BONUS_PER_PAIR = 6;     // 挑战模式每消一对补时
  const PENALTY_WRONG = 3;      // 挑战模式翻错扣时
  const CLASSIC_BONUS_LIMIT = 90; // 经典模式按 90 秒内完成给完成分

  const BOARDS = {
    classic: 'naiwa:classic',
    timed: 'naiwa:timed',
  };

  const sdk = window.GameSdk.setup({
    gameKey: GAME_KEY,
    title: '奶娃记牌',
    subtitle: '翻开卡片，凑齐 6 对奶娃伙伴；配对越快分越高',
    boards: [
      { key: BOARDS.classic, label: '经典模式', metric: 'score' },
      { key: BOARDS.timed, label: '90 秒挑战', metric: 'score' },
    ],
  });

  const stage = document.getElementById('game-stage');
  stage.innerHTML = `
    <div class="naiwa-game">
      <div class="game-info-row">
        <span>模式 <strong id="g-mode">经典</strong></span>
        <span>得分 <strong id="g-score">0</strong></span>
        <span>步数 <strong id="g-moves">0</strong></span>
        <span><span id="g-time-label">用时</span> <strong id="g-time">0s</strong></span>
      </div>
      <div class="naiwa-shell">
        <div class="naiwa-board" id="g-board"></div>
      </div>
      <div class="game-controls">
        <button id="g-classic" class="game-btn" type="button" aria-pressed="true">经典模式</button>
        <button id="g-timed" class="game-btn" type="button" aria-pressed="false">90 秒挑战</button>
        <button id="g-restart" class="game-btn primary" type="button">重新开始</button>
        <button id="g-sound" class="game-btn" type="button" aria-pressed="true">音效：开</button>
      </div>
      <p id="g-msg" class="game-message">点开两张牌，找齐 6 对奶娃伙伴。</p>
    </div>`;

  const boardEl = document.getElementById('g-board');
  const scoreEl = document.getElementById('g-score');
  const movesEl = document.getElementById('g-moves');
  const timeEl = document.getElementById('g-time');
  const timeLabelEl = document.getElementById('g-time-label');
  const modeEl = document.getElementById('g-mode');
  const msgEl = document.getElementById('g-msg');
  const btnClassic = document.getElementById('g-classic');
  const btnTimed = document.getElementById('g-timed');
  const btnSound = document.getElementById('g-sound');

  const IMAGES = [
    { src: './assets/huang1.png', name: '蛋奶娃' },
    { src: './assets/huang2.png', name: '鸡奶娃' },
    { src: './assets/huang3.png', name: '墩奶娃' },
    { src: './assets/huang4.png', name: '狗奶娃' },
    { src: './assets/huang5.png', name: '球奶娃' },
    { src: './assets/huang6.png', name: '鼠奶娃' },
  ];

  const state = {
    mode: 'classic',
    sound: true,
    first: null,
    lock: false,
    score: 0,
    moves: 0,
    seconds: 0,
    left: TIMED_START,
    matched: 0,
    streak: 0,
    started: false,
    over: false,
    submitted: 0,
    timer: null,
  };

  /* ================= 音效：Web Audio 现场合成 ================= */
  let actx = null;

  function audio() {
    if (!state.sound) return null;
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    if (!actx) actx = new Ctx();
    if (actx.state === 'suspended') actx.resume();
    return actx;
  }

  function tone(freq, duration, type = 'sine', delay = 0, peak = 0.16) {
    const ctx = audio();
    if (!ctx) return;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(peak, t0 + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + duration + 0.02);
  }

  const sfx = {
    flip() { tone(520, 0.07, 'triangle', 0, 0.1); },
    match() { tone(660, 0.1, 'sine', 0, 0.14); tone(990, 0.16, 'sine', 0.09, 0.12); },
    wrong() { tone(240, 0.13, 'sawtooth', 0, 0.08); tone(180, 0.16, 'sawtooth', 0.08, 0.06); },
    win() { [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.16, 'sine', i * 0.11, 0.14)); tone(1319, 0.3, 'triangle', 0.46, 0.11); },
    lose() { tone(392, 0.18, 'sine', 0, 0.12); tone(262, 0.32, 'sine', 0.16, 0.12); },
  };

  /* ================= 工具 ================= */
  function shuffle(list) {
    for (let i = list.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [list[i], list[j]] = [list[j], list[i]];
    }
    return list;
  }

  function boardKey() { return state.mode === 'timed' ? BOARDS.timed : BOARDS.classic; }

  function render() {
    scoreEl.textContent = state.score;
    movesEl.textContent = state.moves;
    modeEl.textContent = state.mode === 'timed' ? '90 秒挑战' : '经典';
    if (state.mode === 'timed') {
      timeLabelEl.textContent = '剩余';
      timeEl.textContent = `${state.left}s`;
      timeEl.classList.toggle('is-danger', state.left <= 15);
    } else {
      timeLabelEl.textContent = '用时';
      timeEl.textContent = `${state.seconds}s`;
      timeEl.classList.remove('is-danger');
    }
  }

  function syncTabs() {
    const tab = document.querySelector(`.game-board-tab[data-board="${boardKey()}"]`);
    if (tab) tab.click();
  }

  /* ================= 建局 ================= */
  function buildBoard() {
    const deck = [];
    for (let i = 0; i < PAIRS; i += 1) deck.push(i, i);
    shuffle(deck);

    boardEl.innerHTML = '';
    deck.forEach((index, pos) => {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'naiwa-card';
      card.dataset.key = String(index);
      card.setAttribute('aria-label', `第 ${pos + 1} 张牌，未翻开`);

      const inner = document.createElement('span');
      inner.className = 'naiwa-card-inner';

      const back = document.createElement('span');
      back.className = 'naiwa-face naiwa-back';
      back.innerHTML = '<span class="naiwa-q">?</span>';

      const front = document.createElement('span');
      front.className = 'naiwa-face naiwa-front';
      const img = document.createElement('img');
      img.src = IMAGES[index].src;
      img.alt = IMAGES[index].name;
      img.loading = 'lazy';
      img.style.animationDelay = `${(Math.random() * 3).toFixed(2)}s`;
      front.appendChild(img);

      inner.appendChild(back);
      inner.appendChild(front);
      card.appendChild(inner);
      card.addEventListener('click', () => pick(card));
      boardEl.appendChild(card);
    });
  }

  function reset(mode) {
    if (mode) state.mode = mode;
    clearInterval(state.timer);
    state.timer = null;
    state.first = null;
    state.lock = false;
    state.score = 0;
    state.moves = 0;
    state.seconds = 0;
    state.left = TIMED_START;
    state.matched = 0;
    state.streak = 0;
    state.started = false;
    state.over = false;
    state.submitted = 0;

    buildBoard();
    render();
    btnClassic.setAttribute('aria-pressed', String(state.mode === 'classic'));
    btnTimed.setAttribute('aria-pressed', String(state.mode === 'timed'));
    msgEl.className = 'game-message';
    msgEl.textContent = state.mode === 'timed'
      ? '90 秒内找齐 6 对：配对成功补 6 秒，翻错扣 3 秒。'
      : '不限时间，慢慢找；90 秒内完成有额外完成分。';
    syncTabs();
  }

  function startClock() {
    if (state.started) return;
    state.started = true;
    state.timer = setInterval(() => {
      if (state.over) return;
      if (state.mode === 'timed') {
        state.left -= 1;
        if (state.left <= 0) {
          state.left = 0;
          render();
          finish(false);
          return;
        }
      } else {
        state.seconds += 1;
      }
      render();
    }, 1000);
  }

  /* ================= 翻牌 ================= */
  function pick(card) {
    if (state.lock || state.over) return;
    if (card.classList.contains('is-flipped') || card.classList.contains('is-matched')) return;

    startClock();
    card.classList.add('is-flipped');
    sfx.flip();

    if (!state.first) {
      state.first = card;
      return;
    }

    state.moves += 1;
    render();
    state.lock = true;

    const first = state.first;
    const same = first.dataset.key === card.dataset.key;

    if (same) {
      setTimeout(() => {
        first.classList.add('is-matched');
        card.classList.add('is-matched');
        first.setAttribute('aria-label', `${IMAGES[Number(first.dataset.key)].name}，已配对`);
        card.setAttribute('aria-label', `${IMAGES[Number(card.dataset.key)].name}，已配对`);

        state.streak += 1;
        state.matched += 1;
        state.score += 10 + (state.streak > 1 ? (state.streak - 1) * 5 : 0);
        if (state.mode === 'timed') state.left += BONUS_PER_PAIR;

        sfx.match();
        render();

        state.first = null;
        state.lock = false;

        if (state.matched === PAIRS) finish(true);
      }, 320);
    } else {
      setTimeout(() => {
        card.classList.add('is-wrong');
        sfx.wrong();
        if (state.mode === 'timed') {
          state.left = Math.max(0, state.left - PENALTY_WRONG);
          render();
          if (state.left === 0) { finish(false); return; }
        }
        setTimeout(() => {
          first.classList.remove('is-flipped');
          card.classList.remove('is-flipped', 'is-wrong');
          state.first = null;
          state.lock = false;
        }, 420);
      }, 380);
    }
  }

  /* ================= 结算 ================= */
  function finish(win) {
    if (state.over) return;
    state.over = true;
    clearInterval(state.timer);
    state.timer = null;

    let bonus = 0;
    if (win) {
      bonus = state.mode === 'timed'
        ? state.left
        : Math.max(0, CLASSIC_BONUS_LIMIT - state.seconds);
      state.score += bonus;
      sfx.win();
    } else {
      sfx.lose();
    }

    render();

    if (win) {
      msgEl.className = 'game-message win';
      msgEl.textContent = `全部找齐！本局 ${state.score} 分（配对 ${state.matched} 对、${state.moves} 步${bonus ? `、完成奖励 +${bonus}` : ''}）`;
    } else {
      msgEl.className = 'game-message lose';
      msgEl.textContent = `时间到，只找齐 ${state.matched} 对，本局 ${state.score} 分。再试一次吧。`;
    }

    if (state.score > state.submitted) state.submitted = state.score;
    submit(state.score);
  }

  async function submit(value) {
    try {
      const result = await sdk.submitResult({
        gameKey: GAME_KEY,
        boardKey: boardKey(),
        metric: 'score',
        value,
      });
      if (!result) return;
      const best = result.stat && result.stat.bestValue;
      const suffix = result.guest
        ? '（游客模式，本局成绩只保存在当前标签页）'
        : result.rank
          ? `（当前第 ${result.rank} 名，+${result.jimihuaPoints} 鸡米花分）`
          : `（继续加油，最佳 ${best} 分）`;
      msgEl.textContent = `${msgEl.textContent} ${suffix}`;
    } catch {
      msgEl.textContent = `${msgEl.textContent} 成绩上报失败，稍后可再试。`;
    }
  }

  /* ================= 交互 ================= */
  btnClassic.addEventListener('click', () => reset('classic'));
  btnTimed.addEventListener('click', () => reset('timed'));
  document.getElementById('g-restart').addEventListener('click', () => reset());

  btnSound.addEventListener('click', () => {
    state.sound = !state.sound;
    btnSound.setAttribute('aria-pressed', String(state.sound));
    btnSound.textContent = state.sound ? '音效：开' : '音效：关';
    if (state.sound) tone(700, 0.08, 'triangle', 0, 0.1);
  });

  reset('classic');
})();
