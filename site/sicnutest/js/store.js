/**
 * 川师主页 Demo 数据层（前台与后台共用）
 *
 * 两种模式自动切换：
 *  - backend：后端 /sicnutest/api 可用，读写全部经过真实后端，数据保存到 data/news.json
 *  - local  ：后端不可用（例如只部署了纯静态页面）时，退回浏览器 localStorage 演示
 */
(function () {
  'use strict';

  const CONFIG = window.SICNUTEST_CONFIG || {};
  const API_BASE = String(CONFIG.apiBase || '/sicnutest/api').replace(/\/+$/, '');
  const LOCAL_KEY = 'sicnutest:local:news:v1';
  const LOCAL_USER = 'admin';
  const LOCAL_PASS = 'sicnu@2026';
  const LOCAL_MAX_UPLOAD = 800 * 1024;
  const CATEGORIES = ['焦点新闻', '校园新闻', '通知公告', '学术活动', '媒体师大'];
  const STATUSES = ['published', 'draft'];

  let mode = 'unknown';
  let modePromise = null;
  let seedCache = null;

  /* ------------------------------------------------------------------ */
  /* 模式探测                                                            */
  /* ------------------------------------------------------------------ */

  function detectMode() {
    if (!modePromise) {
      modePromise = (async () => {
        try {
          const ctrl = new AbortController();
          const timer = setTimeout(() => ctrl.abort(), 2500);
          let res;
          try {
            res = await fetch(`${API_BASE}/health`, { cache: 'no-store', signal: ctrl.signal });
          } finally {
            clearTimeout(timer);
          }
          if (res.ok) {
            const data = await res.json().catch(() => null);
            if (data && data.ok === true) {
              mode = 'backend';
              return mode;
            }
          }
        } catch (e) {
          /* 忽略，退回本地演示 */
        }
        mode = 'local';
        return mode;
      })();
    }
    return modePromise;
  }

  function getMode() {
    return mode;
  }

  /* ------------------------------------------------------------------ */
  /* 公共小工具                                                          */
  /* ------------------------------------------------------------------ */

  function sortNews(a, b) {
    if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
    const ta = new Date(a.publishedAt).getTime() || 0;
    const tb = new Date(b.publishedAt).getTime() || 0;
    if (ta !== tb) return tb - ta;
    return Number(b.id) - Number(a.id);
  }

  function stripContent(item) {
    const copy = Object.assign({}, item);
    delete copy.content;
    return copy;
  }

  function fileToDataURL(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('读取图片文件失败'));
      reader.readAsDataURL(file);
    });
  }

  /* ------------------------------------------------------------------ */
  /* 后端请求                                                            */
  /* ------------------------------------------------------------------ */

  async function api(path, opts) {
    const options = opts || {};
    const method = options.method || 'GET';
    const headers = {};
    if (options.body !== undefined) headers['Content-Type'] = 'application/json';
    if (options.token) headers.Authorization = `Bearer ${options.token}`;

    let res;
    try {
      res = await fetch(API_BASE + path, {
        method,
        headers,
        body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
        cache: 'no-store',
      });
    } catch (e) {
      const err = new Error('无法连接后端服务，请确认服务已启动');
      err.code = 'NETWORK';
      throw err;
    }

    let data = null;
    const text = await res.text();
    if (text) {
      try {
        data = JSON.parse(text);
      } catch (e) {
        /* 非 JSON 响应 */
      }
    }
    if (!res.ok) {
      const message = (data && data.error && data.error.message) || `请求失败（HTTP ${res.status}）`;
      const err = new Error(message);
      err.status = res.status;
      err.code = data && data.error && data.error.code;
      throw err;
    }
    return data;
  }

  /* ------------------------------------------------------------------ */
  /* 本地演示模式                                                        */
  /* ------------------------------------------------------------------ */

  async function loadSeed() {
    if (!seedCache) {
      const res = await fetch(new URL('demo-news.json', document.baseURI).href, { cache: 'no-store' });
      if (!res.ok) throw new Error('无法加载本地演示数据');
      seedCache = await res.json();
    }
    return seedCache;
  }

  async function localAll() {
    try {
      const raw = localStorage.getItem(LOCAL_KEY);
      if (raw) {
        const arr = JSON.parse(raw);
        if (Array.isArray(arr)) return arr;
      }
    } catch (e) {
      /* 损坏则重新初始化 */
    }
    const seed = await loadSeed();
    const clone = JSON.parse(JSON.stringify(seed));
    try {
      localStorage.setItem(LOCAL_KEY, JSON.stringify(clone));
    } catch (e) {
      /* 忽略容量问题 */
    }
    return clone;
  }

  function localSave(arr) {
    try {
      localStorage.setItem(LOCAL_KEY, JSON.stringify(arr));
    } catch (e) {
      throw new Error('本地演示模式存储空间不足，请换用更小的图片，或部署后端后再上传');
    }
  }

  function normalizeLocal(body, existing) {
    const has = (k) => Object.prototype.hasOwnProperty.call(body, k);
    const get = (k, def) => (has(k) ? body[k] : existing ? existing[k] : def);

    const title = String(get('title', '') ?? '').trim();
    if (!title) throw new Error('请填写新闻标题');
    if (title.length > 100) throw new Error('标题不能超过 100 个字');

    const category = String(get('category', '') ?? '').trim();
    if (!CATEGORIES.includes(category)) throw new Error('所属栏目不在允许范围内');

    const status = String(get('status', 'draft'));
    if (!STATUSES.includes(status)) throw new Error('发布状态不正确');

    let summary = String(get('summary', '') ?? '').trim();
    if (summary.length > 300) throw new Error('摘要不能超过 300 个字');

    const content = String(get('content', '') ?? '').replace(/\r\n/g, '\n').trim();
    if (content.length > 30000) throw new Error('正文不能超过 30000 个字');

    if (!summary && content) {
      const flat = content.replace(/\s+/g, ' ');
      summary = flat.length > 72 ? `${flat.slice(0, 72)}…` : flat;
    }

    const cover = String(get('cover', '') ?? '').trim();
    if (cover && cover.length > 1000 && !cover.startsWith('data:')) throw new Error('封面地址过长');
    if (cover && !/^(https?:\/\/|\/sicnutest\/(?:assets|uploads)\/|data:image\/(?:png|jpeg|webp|gif);base64,)/.test(cover)) {
      throw new Error('封面地址只能是 http(s) 链接，或使用后台上传的图片');
    }

    const pinned = Boolean(get('pinned', false));
    let publishedAt = existing ? existing.publishedAt : new Date().toISOString();
    if (has('publishedAt') && body.publishedAt) {
      const d = new Date(body.publishedAt);
      if (Number.isNaN(d.getTime())) throw new Error('发布日期格式不正确');
      publishedAt = d.toISOString();
    }

    return { title, category, summary, content, cover, status, pinned, publishedAt };
  }

  /* ------------------------------------------------------------------ */
  /* 公开数据接口                                                        */
  /* ------------------------------------------------------------------ */

  async function listPublished(params) {
    const p = params || {};
    const m = await detectMode();

    if (m === 'backend') {
      const q = new URLSearchParams();
      if (p.category) q.set('category', p.category);
      if (p.limit) q.set('limit', String(p.limit));
      if (p.offset) q.set('offset', String(p.offset));
      const qs = q.toString();
      return api(`/news${qs ? `?${qs}` : ''}`);
    }

    let list = (await localAll()).filter((n) => n.status === 'published');
    if (p.category) list = list.filter((n) => n.category === p.category);
    list.sort(sortNews);
    const total = list.length;
    const limit = Math.min(Math.max(Number(p.limit) || 50, 1), 100);
    const offset = Math.max(Number(p.offset) || 0, 0);
    return {
      items: list.slice(offset, offset + limit).map(stripContent),
      total,
      limit,
      offset,
    };
  }

  async function getNews(id) {
    const m = await detectMode();
    if (m === 'backend') return api(`/news/${Number(id)}`);
    const item = (await localAll()).find((n) => Number(n.id) === Number(id) && n.status === 'published');
    if (!item) throw new Error('这条新闻不存在或尚未发布');
    return { item };
  }

  /* ------------------------------------------------------------------ */
  /* 管理员接口                                                          */
  /* ------------------------------------------------------------------ */

  async function login(username, password) {
    const m = await detectMode();
    if (m === 'backend') {
      return api('/admin/login', { method: 'POST', body: { username, password } });
    }
    if (String(username).trim() !== LOCAL_USER || String(password) !== LOCAL_PASS) {
      throw new Error('用户名或密码错误（本地演示账号：admin / sicnu@2026）');
    }
    return {
      token: 'local-demo-token',
      user: { name: '系统管理员（本地演示）', username: LOCAL_USER },
      expiresAt: new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString(),
    };
  }

  async function adminList(token) {
    const m = await detectMode();
    if (m === 'backend') return api('/admin/news', { token });
    if (!token) throw Object.assign(new Error('请先登录'), { status: 401 });
    const items = (await localAll()).slice().sort(sortNews);
    return { items, total: items.length };
  }

  async function createNews(token, payload) {
    const m = await detectMode();
    if (m === 'backend') return api('/admin/news', { method: 'POST', body: payload, token });
    const data = await localAll();
    const clean = normalizeLocal(payload, null);
    const now = new Date().toISOString();
    const id = data.reduce((max, n) => Math.max(max, Number(n.id) || 0), 0) + 1;
    const item = Object.assign({ id }, clean, { createdAt: now, updatedAt: now });
    data.push(item);
    localSave(data);
    return { item };
  }

  async function updateNews(token, id, payload) {
    const m = await detectMode();
    if (m === 'backend') return api(`/admin/news/${Number(id)}`, { method: 'PUT', body: payload, token });
    const data = await localAll();
    const index = data.findIndex((n) => Number(n.id) === Number(id));
    if (index === -1) throw Object.assign(new Error('新闻不存在'), { status: 404 });
    const existing = data[index];
    const clean = normalizeLocal(payload, existing);
    const item = Object.assign({}, existing, clean, { id: Number(id), updatedAt: new Date().toISOString() });
    data[index] = item;
    localSave(data);
    return { item };
  }

  async function deleteNews(token, id) {
    const m = await detectMode();
    if (m === 'backend') return api(`/admin/news/${Number(id)}`, { method: 'DELETE', token });
    const data = await localAll();
    const index = data.findIndex((n) => Number(n.id) === Number(id));
    if (index === -1) throw Object.assign(new Error('新闻不存在'), { status: 404 });
    data.splice(index, 1);
    localSave(data);
    return { ok: true, id: Number(id) };
  }

  async function uploadImage(token, file) {
    const m = await detectMode();
    if (!file) throw new Error('请选择要上传的图片');
    const allowed = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];
    if (!allowed.includes(file.type)) throw new Error('只支持 PNG、JPG、WebP、GIF 格式的图片');
    if (m === 'backend') {
      if (file.size > 3 * 1024 * 1024) throw new Error('图片不能超过 3MB');
      const dataUrl = await fileToDataURL(file);
      return api('/admin/upload', { method: 'POST', body: { filename: file.name, dataUrl }, token });
    }
    if (file.size > LOCAL_MAX_UPLOAD) throw new Error('本地演示模式下图片需小于 800KB，部署后端后最大可上传 3MB');
    const dataUrl = await fileToDataURL(file);
    return { url: dataUrl, size: file.size };
  }

  function resetLocal() {
    try {
      localStorage.removeItem(LOCAL_KEY);
    } catch (e) {
      /* 忽略 */
    }
  }

  window.SicnutestStore = {
    CATEGORIES,
    detectMode,
    getMode,
    listPublished,
    getNews,
    login,
    adminList,
    createNews,
    updateNews,
    deleteNews,
    uploadImage,
    resetLocal,
  };
})();
