/* ============================================================
   小游戏共享 SDK：登录态、游客会话记录、战绩、进度与鸡米花总榜
   游客数据仅保存在 sessionStorage，关闭标签页后自动清空
   ============================================================ */

(() => {
  'use strict';

  const GUEST_PREFIX = 'game-guest:';
  const api = window.WeatherApi;
  if (!api) throw new Error('WeatherApi 未加载');
  const escapeHtml = api.escapeHtml;
  let sessionCache = null;
  let sessionCacheAt = 0;

  function readSessionRaw() {
    const { session } = api.readSession();
    if (!session || !session.token) return null;
    return { token: session.token, user: session.user || null };
  }

  async function request(path, options) {
    return api.request(path, options);
  }

  async function getSession({ force = false } = {}) {
    const raw = readSessionRaw();
    if (!raw || !api.isConfigured) return { loggedIn: false, token: null, user: null };
    const now = Date.now();
    if (!force && sessionCache && sessionCacheAt && now - sessionCacheAt < 60000
        && sessionCache.token === raw.token) {
      return sessionCache;
    }
    try {
      const me = await request('/auth/me', { token: raw.token });
      sessionCache = { loggedIn: true, token: raw.token, user: me.user || raw.user };
      sessionCacheAt = now;
      return sessionCache;
    } catch {
      sessionCache = null;
      return { loggedIn: false, token: null, user: null };
    }
  }

  function guestGet(key, fallback = null) {
    try {
      const raw = sessionStorage.getItem(GUEST_PREFIX + key);
      return raw ? JSON.parse(raw) : fallback;
    } catch { return fallback; }
  }

  function guestSet(key, value) {
    try { sessionStorage.setItem(GUEST_PREFIX + key, JSON.stringify(value)); } catch { /* ignore */ }
  }

  function clearGuestData() {
    try {
      const keys = [];
      for (let i = 0; i < sessionStorage.length; i += 1) {
        const key = sessionStorage.key(i);
        if (key && key.startsWith(GUEST_PREFIX)) keys.push(key);
      }
      keys.forEach((key) => sessionStorage.removeItem(key));
    } catch { /* ignore */ }
  }

  function betterValue(metric, candidate, current) {
    if (current == null) return candidate;
    if (metric === 'time') return Math.min(current, candidate);
    if (metric === 'wins') return current + candidate;
    return Math.max(current, candidate);
  }

  function defaultFormat(metric, value) {
    if (value == null) return '—';
    if (metric === 'time') return `${(value / 1000).toFixed(2)} 秒`;
    if (metric === 'wins') return `${value} 胜`;
    return String(value);
  }

  async function getMyGames() {
    const session = await getSession();
    if (!session.loggedIn) return null;
    return request('/games/me', { token: session.token });
  }

  async function getBest(boardKey, metric = 'score') {
    const session = await getSession();
    if (session.loggedIn) {
      const data = await getMyGames();
      const stat = (data && data.stats || []).find((item) => item.boardKey === boardKey);
      return stat ? stat.bestValue : null;
    }
    const guest = guestGet(`best:${boardKey}`);
    return guest == null ? null : guest;
  }

  async function submitResult({ gameKey, boardKey, metric = 'score', value, delta }) {
    const session = await getSession();
    if (session.loggedIn) {
      const body = { gameKey, boardKey, metric };
      if (metric === 'wins') body.delta = delta == null ? 1 : delta;
      else body.value = value;
      return request('/games/result', { method: 'POST', body, token: session.token });
    }
    const amount = metric === 'wins' ? (delta == null ? 1 : delta) : value;
    const previous = guestGet(`best:${boardKey}`);
    const updated = betterValue(metric, amount, previous);
    guestSet(`best:${boardKey}`, updated);
    return {
      guest: true,
      stat: { gameKey, boardKey, metric, bestValue: updated },
      improved: previous == null || (metric === 'wins' ? true : metric === 'time' ? amount < previous : amount > previous),
      rank: null,
      jimihuaPoints: 0,
    };
  }

  async function loadProgress(gameKey) {
    const session = await getSession();
    if (session.loggedIn) {
      try {
        const data = await request(`/games/progress?game=${encodeURIComponent(gameKey)}`, { token: session.token });
        return data && data.state ? data.state : null;
      } catch { return null; }
    }
    return guestGet(`progress:${gameKey}`);
  }

  async function saveProgress(gameKey, state) {
    const session = await getSession();
    if (session.loggedIn) {
      return request('/games/progress', {
        method: 'PUT', body: { gameKey, state }, token: session.token,
      });
    }
    if (state === null) {
      try { sessionStorage.removeItem(GUEST_PREFIX + `progress:${gameKey}`); } catch { /* ignore */ }
    } else {
      guestSet(`progress:${gameKey}`, state);
    }
    return { gameKey, state };
  }

  async function getLeaderboard(boardKey, limit = 10) {
    return request(`/games/leaderboard?board=${encodeURIComponent(boardKey)}&limit=${limit}`);
  }

  async function getTotalRanking(limit = 50) {
    return request(`/games/leaderboard?scope=total&limit=${limit}`);
  }

  function loginHref(returnPath) {
    const home = new URL('../', window.location.href);
    const target = returnPath || window.location.pathname + window.location.search;
    home.searchParams.set('auth', '1');
    home.searchParams.set('return', target);
    return home.pathname + home.search;
  }

  function renderBoardTable(container, board, { metric, format, currentUserId } = {}) {
    if (!container) return;
    const fmt = format || ((value) => defaultFormat(board && board.metric ? board.metric : metric, value));
    const entries = (board && board.entries) || [];
    if (!entries.length) {
      container.innerHTML = '<p class="game-board-empty">还没有人上榜，来拿第一个鸡米花分吧</p>';
      return;
    }
    const rows = entries.map((entry) => {
      const isMe = currentUserId && Number(entry.userId) === Number(currentUserId);
      return `
      <tr class="${isMe ? 'is-me' : ''}">
        <td class="game-rank">${entry.rank <= 3 ? ['🥇', '🥈', '🥉'][entry.rank - 1] : entry.rank}</td>
        <td class="game-player">${escapeHtml(entry.displayName || '玩家')}${isMe ? '<span class="me-tag">我</span>' : ''}</td>
        <td class="game-value">${escapeHtml(fmt(entry.value))}</td>
        <td class="game-points">+${entry.jimihuaPoints}</td>
      </tr>`;
    }).join('');
    container.innerHTML = `<table class="game-board-table">
      <thead><tr><th>名次</th><th>玩家</th><th>成绩</th><th>鸡米花分</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>`;
  }

  // 各游戏共用的 Web Audio 合成音效：按需创建 AudioContext，enabled 返回 false 时不发声。
  function createToneSynth({ enabled = () => true } = {}) {
    let ctx = null;
    function audio() {
      if (!enabled()) return null;
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return null;
      try {
        if (!ctx) ctx = new Ctx();
        if (ctx.state === 'suspended') ctx.resume().catch(() => {});
        return ctx;
      } catch {
        return null;
      }
    }
    function tone(freq, duration, type = 'sine', delay = 0, peak = 0.16) {
      const actx = audio();
      if (!actx) return;
      const t0 = actx.currentTime + delay;
      const osc = actx.createOscillator();
      const gain = actx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, t0);
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.exponentialRampToValueAtTime(peak, t0 + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
      osc.connect(gain);
      gain.connect(actx.destination);
      osc.start(t0);
      osc.stop(t0 + duration + 0.02);
    }
    return { tone, resume: () => { audio(); } };
  }

  function setup(options) {
    const {
      gameKey,
      title,
      subtitle,
      boards = [],
      format,
      metric,
    } = options;
    const state = { session: null, activeBoard: boards[0] ? boards[0].key : null, myStats: {} };

    const top = document.getElementById('game-topbar');
    if (top) {
      top.innerHTML = `
        <div class="game-topbar-inner">
          <a class="game-back" href="../">← 返回小项目基地</a>
          <div class="game-title-wrap">
            <img class="game-title-icon" alt="" width="44" height="44" src="../assets/arcade/icons/${escapeHtml(gameKey)}.png">
            <div><h1>${escapeHtml(title || '小游戏')}</h1><p>${escapeHtml(subtitle || '')}</p></div>
          </div>
          <div class="game-topbar-actions">
            <a class="game-nav-link" href="../leaderboard.html">🏆 总榜</a>
            <span id="game-auth-state" class="game-auth-chip"></span>
          </div>
        </div>`;
    }

    const hud = document.getElementById('game-hud');
    if (hud) {
      const tabs = boards.length > 1
        ? `<div class="game-board-tabs">${boards.map((b) =>
            `<button type="button" class="game-board-tab" data-board="${escapeHtml(b.key)}">${escapeHtml(b.label)}</button>`).join('')}</div>`
        : '';
      hud.innerHTML = `
        <div class="game-hud-row">
          <div class="game-best-box"><span>我的最佳</span><strong id="game-my-best">—</strong></div>
          <div class="game-hud-right">
            <span id="game-guest-tip" class="game-guest-tip" hidden>游客模式 · 关闭标签页后记录清空</span>
            <a id="game-login-tag" class="game-login-tag" href="${escapeHtml(loginHref())}" hidden>登录上榜</a>
          </div>
        </div>
        ${tabs}
        <div id="game-board-panel" class="game-board-panel">
          <div class="game-board-head"><span>本项前十榜</span><small>前十名次获鸡米花分：100 / 80 / 65 / 55 / 45 / 35 / 25 / 20 / 15 / 10</small></div>
          <div id="game-board-table"></div>
        </div>`;
    }

    const tabButtons = Array.from(document.querySelectorAll('.game-board-tab'));
    tabButtons.forEach((button) => {
      button.addEventListener('click', () => {
        state.activeBoard = button.dataset.board;
        void refreshBoard();
      });
    });

    function formatValue(value) {
      const board = boards.find((b) => b.key === state.activeBoard);
      const m = (board && board.metric) || metric || 'score';
      return format ? format(value, state.activeBoard) : defaultFormat(m, value);
    }

    function updateAuthUi() {
      const chip = document.getElementById('game-auth-state');
      const tip = document.getElementById('game-guest-tip');
      const tag = document.getElementById('game-login-tag');
      const loggedIn = Boolean(state.session && state.session.loggedIn);
      if (chip) {
        chip.textContent = loggedIn
          ? `已登录：${(state.session.user && state.session.user.displayName) || state.session.user.email || '玩家'}`
          : '游客';
      }
      if (tip) tip.hidden = loggedIn;
      if (tag) {
        tag.hidden = loggedIn;
        tag.href = loginHref();
      }
      updateMyBest();
    }

    function updateMyBest() {
      const el = document.getElementById('game-my-best');
      if (!el) return;
      const value = state.myStats[state.activeBoard];
      const board = boards.find((b) => b.key === state.activeBoard) || {};
      const m = board.metric || metric || 'score';
      el.textContent = value == null ? '—'
        : format ? format(value, state.activeBoard) : defaultFormat(m, value);
    }

    async function refreshBoard() {
      tabButtons.forEach((button) => {
        button.classList.toggle('is-active', button.dataset.board === state.activeBoard);
      });
      if (!state.activeBoard) return;
      const key=state.activeBoard;
      try {
        const board = await getLeaderboard(key, 10);
        if(key!==state.activeBoard)return;
        renderBoardTable(document.getElementById('game-board-table'), board, {
          currentUserId: state.session && state.session.user && state.session.user.id,
          format: formatValue,
        });
      } catch {
        if(key!==state.activeBoard)return;
        const el = document.getElementById('game-board-table');
        if (el) el.innerHTML = '<p class="game-board-empty">榜单暂时无法加载，请稍后再试</p>';
      }
    }

    async function refresh() {
      state.session = await getSession();
      if (state.session.loggedIn) {
        try {
          const mine = await getMyGames();
          state.myStats = {};
          (mine && mine.stats || []).forEach((item) => { state.myStats[item.boardKey] = item.bestValue; });
        } catch { state.myStats = {}; }
      } else {
        state.myStats = {};
        boards.forEach((b) => {
          const value = guestGet(`best:${b.key}`);
          if (value != null) state.myStats[b.key] = value;
        });
      }
      updateAuthUi();
      await refreshBoard();
    }

    async function submitResult(payload) {
      const boardKey = payload.boardKey || state.activeBoard;
      const result = await window.GameSdk.submitResult(payload);
      const metricType = payload.metric || 'score';
      state.myStats[boardKey] = result.stat && result.stat.bestValue;
      updateMyBest();
      setTimeout(() => { void refreshBoard(); }, 150);
      return { ...result, formatValue: (v) => defaultFormat(metricType, v) };
    }

    void refresh();
    return {
      submitResult,
      loadProgress,
      saveProgress,
      getSession,
      refresh,
      refreshBoard,
      getBest: (boardKey) => getBest(boardKey, metric),
      clearGuestData,
      formatValue,
    };
  }

  window.GameSdk = {
    getSession,
    getMyGames,
    getBest,
    submitResult,
    loadProgress,
    saveProgress,
    clearGuestData,
    getLeaderboard,
    getTotalRanking,
    loginHref,
    defaultFormat,
    escapeHtml,
    renderBoardTable,
    createToneSynth,
    setup,
  };
})();
