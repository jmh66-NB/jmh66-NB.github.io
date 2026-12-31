window.setupGomokuOnline = function (render) {
  'use strict';

  const el = id => document.getElementById(id);
  // 联机入口开关（site/js/config.js）：关闭时只隐藏入口并拦下旧链接，联机代码原样保留。
  if (window.WEATHER_CONFIG?.gomokuOnline !== true) {
    const modeSwitch = document.querySelector('.mode-switch');
    if (modeSwitch) modeSwitch.style.display = 'none';
    el('lobby').hidden = true;
    const boardLink = document.querySelector('a[href*="gomoku:online"]');
    if (boardLink) boardLink.href = '../leaderboard.html?board=gomoku:easy#boards';
    const foot = document.querySelector('.page-foot');
    if (foot) foot.textContent = '与鱼对弈 · 人机对战';
    const desc = document.querySelector('meta[name="description"]');
    if (desc) desc.content = '和 AI「大肥鱼」下五子棋。';
    const params = new URLSearchParams(location.search);
    if (params.has('mode') || params.has('room')) history.replaceState(null, '', location.pathname);
    return;
  }
  const main = document.querySelector('.game-layout');
  const subtitle = document.querySelector('.subtitle');
  const originalSubtitle = subtitle.textContent;
  const localOnly = document.querySelectorAll('#ai-controls, .mode-field, #fish-card');
  const onlineOnly = document.querySelectorAll('#online-controls, #room-bar, #my-color, #room-help');
  const service = window.WEATHER_CONFIG?.arcadeBase;
  const api = (service || window.WEATHER_CONFIG?.apiBase)?.replace(/\/+$/, '');
  const roomKey = code => 'gomoku.seat.' + code;
  let active = null;
  let inLobby = false;
  let timer;
  let busy = false;
  let offline = false;

  function save(code, token) {
    try {
      if (token) sessionStorage.setItem(roomKey(code), token);
      else sessionStorage.removeItem(roomKey(code));
    } catch { /* Play without reload recovery if storage is disabled. */ }
  }

  function stored(code) {
    try { return sessionStorage.getItem(roomKey(code)); } catch { return null; }
  }

  function newToken() {
    return Array.from(crypto.getRandomValues(new Uint8Array(32)), n => n.toString(16).padStart(2, '0')).join('');
  }

  function urlFor(code) {
    const url = new URL(location.pathname, location.origin);
    if (code) url.searchParams.set('room', code);
    return url.href;
  }

  function screen(mode) {
    const local = mode === 'local';
    inLobby = mode === 'lobby';
    main.hidden = inLobby;
    el('lobby').hidden = !inLobby;
    el('local-mode').setAttribute('aria-pressed', String(local));
    el('online-mode').setAttribute('aria-pressed', String(!local));
    localOnly.forEach(node => { node.hidden = !local; });
    onlineOnly.forEach(node => { node.hidden = local; });
    subtitle.textContent = local ? originalSubtitle : '好友对弈 · 黑棋先手，五子连珠获胜。';
    el('board').setAttribute('aria-label', '十五路五子棋棋盘，你执黑子');
    if (inLobby) render(controller, null);
    if (local) render(null);
  }

  function lobby(message = '') {
    clearTimeout(timer);
    if (el('share-panel').open) el('share-panel').close();
    active = null;
    busy = offline = false;
    el('lobby-note').textContent = message;
    el('create-room').disabled = el('join-room').disabled = false;
    el('local-mode').disabled = false;
    screen('lobby');
  }

  const controller = {
    get color() { return active?.room?.color; },
    canMove() {
      return !!active?.room && !busy && !offline && active.room.turn === active.room.color;
    },
    move(row, col) { sync('move', { row, col }); },
  };

  function paint() {
    const room = active.room;
    if (!room.waiting && el('share-panel').open) el('share-panel').close();
    const { color, winner, waiting, again, code, round, turn } = room;
    const mine = color === 1 ? '黑' : '白';
    const result = winner === 3 ? '平局' : winner === color ? '你赢了！' : '对方获胜';
    const playing = !waiting && !winner;
    const status = el('status');
    status.textContent = offline ? '正在重连' : busy ? '提交中…' : waiting ? '等待好友加入'
      : winner ? result : turn === color ? '轮到你了' : '等待对方落子';
    status.dataset.state = winner && winner === color ? 'win' : 'player';
    let tip = waiting ? '把邀请链接或房间号发给好友，加入后自动开局。'
      : playing ? '第 ' + round + ' 局 · ' + (turn === color ? '点击空白交叉点落子。' : '对方落子后会自动更新。')
      : room.reason === 'resign' ? (winner === color ? '对方已认输。' : '你已认输。')
      : winner === 3 ? '棋盘已满。' : '五子连珠！';
    if (room.reason === 'leave') tip = '对方已离开，本局结束。';
    if (again) tip = again === color ? '已邀请对方再来一局。' : '对方想再来一局，同意后将交换黑白。';
    el('tips').textContent = offline ? '暂时无法同步，正在自动重试。' : tip;
    el('my-color').textContent = '你执' + mine;
    el('my-color').classList.toggle('white', color === 2);
    el('board').setAttribute('aria-label', '十五路五子棋棋盘，你执' + mine + '子');
    el('room-code').textContent = '房间 ' + code;
    el('invite').hidden = !waiting;
    el('room-action').hidden = waiting || room.reason === 'leave';
    el('room-action').textContent = playing ? '认输' : again === color ? '等待同意' : again ? '同意再战' : '再来一局';
    el('room-action').disabled = busy || offline || again === color;
    el('leave-room').textContent = playing ? '返回大厅' : '关闭房间';
    el('leave-room').disabled = busy;
    render(controller, room);
  }

  async function request(session, action, data) {
    if (!api) throw new Error('尚未配置联机服务');
    const response = await fetch(api + '/gomoku', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(service ? {'X-Gomoku-Seat':session.token} : {Authorization:'Bearer '+session.token}) },
      body: JSON.stringify({ action, code: session.code, version: session.room?.version, ...data }),
      signal: AbortSignal.timeout(14000),
    });
    const json = await response.json();
    if (!response.ok) {
      const error = new Error(json.error?.message || '联机服务暂不可用');
      error.code = json.error?.code;
      throw error;
    }
    return json;
  }

  function drop(message) {
    save(active.code, null);
    history.replaceState(null, '', urlFor());
    lobby(message);
  }

  function schedule(ms) {
    clearTimeout(timer);
    if (active && !document.hidden) timer = setTimeout(() => sync('state'), ms);
  }

  // A response belongs to one room only. Slow polls cannot overwrite a newer move.
  async function sync(action, data = {}) {
    const session = active;
    if (!session || busy || (action === 'state' && session.polling)) return;
    clearTimeout(timer);
    const writing = action !== 'state';
    if (writing) busy = true;
    else session.polling = true;
    if (writing && session.room) paint();
    let refresh = false;
    try {
      const room = await request(session, action, data);
      if (session !== active) return;
      if (action === 'close') return drop('已关闭房间');
      if (!session.room || session.room.version <= room.version) session.room = room;
      session.code = room.code;
      if (room.reason === 'five' && room.winner === room.color && session.ranked !== room.round) {
        session.ranked = room.round;
        window.Arcade?.record('gomoku:online', null, { code: room.code, round: room.round, seat: session.token });
      }
      offline = false;
      if (inLobby) {
        save(room.code, session.token);
        history.replaceState(null, '', urlFor(room.code));
        screen('room');
        el('local-mode').disabled = false;
        el('invite').textContent = '邀请好友';
      }
    } catch (error) {
      if (session !== active) return;
      if (['NO_ROOM', 'SEAT', 'TOKEN'].includes(error.code)) return drop(error.message);
      if (!session.room) {
        if (error.code === 'FULL') save(session.code, null);
        return lobby(error.code ? error.message : '连接失败，请检查网络或联机服务后重试。');
      }
      if (['STALE', 'TURN', 'OCCUPIED', 'FINISHED', 'ACTIVE'].includes(error.code)) refresh = true;
      offline = true;
    } finally {
      if (active === session) {
        if (writing) busy = false;
        else session.polling = false;
        if (session.room) {
          paint();
          if (!busy && !session.polling && session.room.reason !== 'leave') {
            const room = session.room;
            const delay = offline ? 3000 : room.winner || room.turn === room.color ? 4000 : 1200;
            schedule(refresh ? 0 : delay);
          }
        }
      }
    }
  }

  function enter(action, code) {
    if (active) return;
    const token = (code && stored(code)) || newToken();
    if (code) save(code, token);
    active = { code, token, room: null, polling: false };
    el('lobby-note').textContent = '正在连接…';
    el('create-room').disabled = el('join-room').disabled = el('local-mode').disabled = true;
    sync(action);
  }

  async function leave(local) {
    if (busy || (active?.polling && !active.room)) return;
    if (active?.room) {
      const room = active.room;
      if (offline) {
        if (!confirm('连接已中断，退出后对方可能仍在等待。确定退出？')) return;
      } else {
        if (!room.waiting && !room.winner) {
          if (!confirm('离开本局将认输，确定离开？')) return;
          await sync('leave');
          if (active && (active.room.reason !== 'leave' || offline)) return;
        } else {
          if (room.winner && !confirm('关闭房间后双方将无法再战，确定关闭？')) return;
          await sync('close');
          if (active) return;
        }
      }
    }
    if (active) drop('');
    history.replaceState(null, '', urlFor());
    if (local) screen('local');
  }

  el('online-mode').onclick = () => { if (!active && !inLobby) lobby(); };
  el('local-mode').onclick = () => { if (active || inLobby) leave(true); };
  el('create-room').onclick = () => enter('create');
  el('join-form').onsubmit = event => {
    event.preventDefault();
    enter('join', el('code').value);
  };
  el('leave-room').onclick = () => leave(false);
  el('room-action').onclick = () => {
    if (active.room.winner) sync('again');
    else if (confirm('确定认输吗？')) sync('resign');
  };
  el('invite').onclick = () => {
    const url = urlFor(active.code);
    el('share-title').textContent = '加入房间 ' + active.code;
    el('share-url').value = url;
    el('share-qr').innerHTML = window.roomQR(url);
    el('copy-url').textContent = '复制链接';
    el('share-panel').showModal();
  };
  el('copy-url').onclick = async () => {
    try {
      await navigator.clipboard.writeText(el('share-url').value);
      el('copy-url').textContent = '链接已复制';
    } catch {
      el('share-url').select();
      el('copy-url').textContent = '请手动复制';
    }
  };
  const resume = () => {
    if (document.hidden) clearTimeout(timer);
    else if (active?.room) sync('state');
  };
  document.addEventListener('visibilitychange', resume);
  window.addEventListener('online', resume);
  window.addEventListener('pageshow', resume);

  const params = new URLSearchParams(location.search);
  const code = params.get('room');
  if (/^[1-9]\d{5}$/.test(code)) {
    lobby('好友邀请你对弈，点击「加入房间」开始。');
    el('code').value = code;
    if (stored(code)) enter('state', code);
  } else if (params.get('mode') === 'online') {
    lobby();
  }
};
