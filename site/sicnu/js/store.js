/* 川师大 Demo 数据层：优先走后端 /sicnu-api/*；接口不可用时自动退化为浏览器本地演示模式，
   这样 GitHub Pages 上的静态版本也能完整演示“后台改新闻 → 首页变化”。 */
window.SicnuStore = (function () {
  const config = window.WEATHER_CONFIG || {};
  function resolveApiBase() {
    // 本地预览（scripts/dev/sicnu-demo.mjs）跑在同源，直接用 /sicnu-api；
    // 线上静态页没有后端能力，才去用 config 里的远端地址。
    const host = window.location.hostname;
    if (['127.0.0.1', 'localhost', '0.0.0.0', '[::1]'].includes(host)) return '/sicnu-api';
    return String(config.sicnuApiBase || config.apiBase || '').replace(/\/+$/, '');
  }
  const apiBase = resolveApiBase();
  const DEMO_KEY = 'sicnu.demo.news.v1';
  const TOKEN_KEY = 'sicnu.admin.token';
  const DEMO_TOKEN = 'demo-local';
  const DEMO_PASSWORD = 'sicnu2026';
  const CATEGORIES = ['焦点新闻', '校园新闻', '通知公告', '学术活动', '媒体师大'];

  let mode = 'pending';

  const clone = (value) => JSON.parse(JSON.stringify(value));

  function readDemo() {
    try {
      const raw = window.localStorage.getItem(DEMO_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch (error) {
      // 隐私模式或存储被禁用时，退回内存数据
    }
    const seeded = clone(window.SICNU_DEMO_NEWS || []);
    writeDemo(seeded);
    return seeded;
  }

  function writeDemo(list) {
    try {
      window.localStorage.setItem(DEMO_KEY, JSON.stringify(list));
    } catch (error) {
      // 忽略写入失败
    }
  }

  function sortDemo(list) {
    return list.slice().sort((a, b) => {
      if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
      return String(b.publishedAt || '').localeCompare(String(a.publishedAt || ''));
    });
  }

  function nextId(list) {
    return list.reduce((max, item) => Math.max(max, Number(item.id) || 0), 0) + 1;
  }

  async function request(path, { method = 'GET', body, token } = {}) {
    const headers = {};
    if (body) headers['Content-Type'] = 'application/json';
    if (token) headers.Authorization = `Bearer ${token}`;
    const response = await fetch(`${apiBase}${path}`, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
    });

    let payload = null;
    try {
      payload = await response.json();
    } catch (error) {
      payload = null;
    }

    if (!response.ok) {
      const message = payload && payload.error ? payload.error.message : `请求失败（${response.status}）`;
      const error = new Error(message);
      error.status = response.status;
      throw error;
    }
    return payload || {};
  }

  async function detectMode() {
    if (mode !== 'pending') return mode;
    if (!apiBase) {
      mode = 'demo';
      return mode;
    }
    try {
      await request('/news?limit=1');
      mode = 'server';
    } catch (error) {
      mode = 'demo';
    }
    return mode;
  }

  function getToken() {
    try {
      return window.sessionStorage.getItem(TOKEN_KEY) || '';
    } catch (error) {
      return '';
    }
  }

  function setToken(token) {
    try {
      if (token) window.sessionStorage.setItem(TOKEN_KEY, token);
      else window.sessionStorage.removeItem(TOKEN_KEY);
    } catch (error) {
      // 忽略
    }
  }

  function isLoggedIn() {
    const token = getToken();
    return Boolean(token) && (mode !== 'demo' || token === DEMO_TOKEN);
  }

  async function listPublished({ category, limit = 12 } = {}) {
    await detectMode();
    if (mode === 'server') {
      const query = new URLSearchParams({ limit: String(limit) });
      if (category) query.set('category', category);
      const data = await request(`/news?${query.toString()}`);
      return data.items || [];
    }
    let items = sortDemo(readDemo()).filter((item) => item.status !== 'draft');
    if (category) items = items.filter((item) => item.category === category);
    return items.slice(0, limit);
  }

  async function getPublished(id) {
    await detectMode();
    if (mode === 'server') {
      const data = await request(`/news?id=${encodeURIComponent(id)}`);
      return data.item;
    }
    const found = readDemo().find((item) => Number(item.id) === Number(id));
    if (!found) throw new Error('这条新闻不存在或已下线');
    return found;
  }

  async function adminLogin(password) {
    await detectMode();
    if (mode === 'server') {
      const data = await request('/admin/login', { method: 'POST', body: { password } });
      setToken(data.token);
      return data;
    }
    if (password !== DEMO_PASSWORD) {
      throw new Error('演示口令不正确（本地演示口令为 sicnu2026）');
    }
    setToken(DEMO_TOKEN);
    return { token: DEMO_TOKEN, demo: true };
  }

  async function adminLogout() {
    setToken('');
  }

  async function adminList({ status, keyword } = {}) {
    await detectMode();
    if (mode === 'server') {
      const query = new URLSearchParams();
      if (status) query.set('status', status);
      if (keyword) query.set('keyword', keyword);
      const suffix = query.toString() ? `?${query.toString()}` : '';
      const data = await request(`/admin/news${suffix}`, { token: getToken() });
      return data.items || [];
    }
    let items = sortDemo(readDemo());
    if (status) items = items.filter((item) => item.status === status);
    if (keyword) {
      const needle = keyword.toLowerCase();
      items = items.filter(
        (item) =>
          String(item.title).toLowerCase().includes(needle) ||
          String(item.summary || '').toLowerCase().includes(needle)
      );
    }
    return items;
  }

  function normalizeDemoPayload(payload, base, id) {
    const now = new Date().toISOString().slice(0, 19);
    return {
      id,
      title: String(payload.title || base.title || '').trim(),
      category: payload.category || base.category || '校园新闻',
      summary: String(payload.summary || base.summary || '').trim(),
      body: String(payload.body || base.body || '').trim(),
      coverUrl: payload.coverUrl || base.coverUrl || null,
      pinned: payload.pinned !== undefined ? Boolean(payload.pinned) : Boolean(base.pinned),
      status: payload.status || base.status || 'published',
      publishedAt: payload.publishedAt || base.publishedAt || now,
      createdAt: base.createdAt || now,
      updatedAt: now,
    };
  }

  async function createNews(payload) {
    await detectMode();
    if (mode === 'server') {
      const data = await request('/admin/news', {
        method: 'POST',
        body: payload,
        token: getToken(),
      });
      return data.item;
    }
    const list = readDemo();
    const item = normalizeDemoPayload(payload, {}, nextId(list));
    list.push(item);
    writeDemo(list);
    return item;
  }

  async function updateNews(payload) {
    await detectMode();
    if (mode === 'server') {
      const data = await request('/admin/news', {
        method: 'PUT',
        body: payload,
        token: getToken(),
      });
      return data.item;
    }
    const list = readDemo();
    const index = list.findIndex((item) => Number(item.id) === Number(payload.id));
    if (index < 0) throw new Error('这条新闻不存在');
    list[index] = normalizeDemoPayload(payload, list[index], list[index].id);
    writeDemo(list);
    return list[index];
  }

  async function removeNews(id) {
    await detectMode();
    if (mode === 'server') {
      await request(`/admin/news?id=${encodeURIComponent(id)}`, {
        method: 'DELETE',
        token: getToken(),
      });
      return true;
    }
    const list = readDemo().filter((item) => Number(item.id) !== Number(id));
    writeDemo(list);
    return true;
  }

  function resetDemoData() {
    writeDemo(clone(window.SICNU_DEMO_NEWS || []));
  }

  return {
    CATEGORIES,
    DEMO_PASSWORD,
    detectMode,
    getMode: () => mode,
    isLoggedIn,
    listPublished,
    getPublished,
    adminLogin,
    adminLogout,
    adminList,
    createNews,
    updateNews,
    removeNews,
    resetDemoData,
  };
})();
