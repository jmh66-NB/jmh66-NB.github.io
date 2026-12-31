/* 川师大官网 Demo — 新闻数据层
   ----------------------------------------------------------------
   设计：一个入口、两种存储、自动切换。
   1) 后端模式：当 /sicnu-api/news 可访问时，读、写全部走后端接口（带鉴权）。
   2) 演示模式：接口不可用时（比如纯 GitHub Pages 静态托管），自动落回
      localStorage，并用 demo-data.js 的示例数据初始化，后台改动仅在当前浏览器生效。
   ---------------------------------------------------------------- */
(function () {
  'use strict';

  var CATEGORIES = ['焦点新闻', '校园新闻', '通知公告', '学术活动', '媒体师大'];
  var STATUSES = ['published', 'draft'];
  var DEMO_KEY = 'sicnu.demo.news.v1';
  var TOKEN_KEY = 'sicnu.admin.token.v1';

  var DEMO_PASSWORD = 'sicnu2026';

  var config = window.WEATHER_CONFIG || {};
  var API = resolveApiBase();

  function resolveApiBase() {
    var configured = (config.sicnuApiBase || '').replace(/\/$/, '');
    if (!configured) return '';
    try {
      var host = window.location.hostname;
      if (host === 'localhost' || host === '127.0.0.1' || host === '') {
        return '/sicnu-api';
      }
    } catch (err) {
      return configured;
    }
    return configured;
  }

  var backend = false;
  var probePromise = null;

  function probeBackend() {
    if (!API) {
      probePromise = Promise.resolve(false);
      return probePromise;
    }
    if (probePromise) return probePromise;
    var controller = typeof AbortController === 'function' ? new AbortController() : null;
    var timer = controller ? setTimeout(function () { controller.abort(); }, 4000) : null;
    probePromise = fetch(API + '/news?limit=1', {
      signal: controller ? controller.signal : undefined,
      headers: { accept: 'application/json' },
    })
      .then(function (res) {
        if (!res.ok) return false;
        return res.json().then(function (body) {
          return !!(body && body.success !== false);
        });
      })
      .catch(function () { return false; })
      .then(function (ok) {
        if (timer) clearTimeout(timer);
        backend = !!ok;
        return backend;
      });
    return probePromise;
  }

  /* ---------- 通用工具 ---------- */

  function readJSON(key, fallback) {
    try {
      var raw = localStorage.getItem(key);
      if (!raw) return fallback;
      var parsed = JSON.parse(raw);
      return parsed == null ? fallback : parsed;
    } catch (err) {
      return fallback;
    }
  }

  function writeJSON(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (err) {
      return false;
    }
  }

  function clone(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function nowISO() {
    var d = new Date();
    var pad = function (n) { return String(n).padStart(2, '0'); };
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) +
      'T' + pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds()) + 'Z';
  }

  function normalize(row) {
    var out = {
      id: row.id,
      title: row.title || '',
      category: row.category || '校园新闻',
      summary: row.summary || '',
      body: row.body || '',
      cover_url: row.cover_url || row.coverUrl || '',
      pinned: !!Number(row.pinned),
      status: row.status === 'draft' ? 'draft' : 'published',
      published_at: row.published_at || row.publishedAt || '',
      created_at: row.created_at || row.createdAt || '',
      updated_at: row.updated_at || row.updatedAt || '',
    };
    if (row.pinned === true) out.pinned = true;
    return out;
  }

  function sortNews(list) {
    return list.sort(function (a, b) {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      var at = Date.parse(a.published_at) || 0;
      var bt = Date.parse(b.published_at) || 0;
      if (bt !== at) return bt - at;
      return (b.id || 0) - (a.id || 0);
    });
  }

  function apiFetch(path, options) {
    var opts = options || {};
    var headers = Object.assign({ accept: 'application/json' }, opts.headers || {});
    var token = getToken();
    if (token && opts.auth) headers.Authorization = 'Bearer ' + token;
    if (opts.body !== undefined) headers['content-type'] = 'application/json';
    return fetch(API + path, {
      method: opts.method || 'GET',
      headers: headers,
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (body) {
        if (!res.ok || (body && body.success === false)) {
          var err = new Error((body && (body.message || body.error)) || ('请求失败：' + res.status));
          err.status = res.status;
          err.code = body && body.code;
          throw err;
        }
        return body;
      });
    });
  }

  /* ---------- 演示模式存储 ---------- */

  function seedList() {
    var seed = Array.isArray(window.SICNU_SEED_NEWS) ? window.SICNU_SEED_NEWS : [];
    return seed.map(normalize);
  }

  function demoAll() {
    var raw = readJSON(DEMO_KEY, null);
    if (!Array.isArray(raw)) {
      var seeded = seedList();
      writeJSON(DEMO_KEY, seeded);
      return seeded;
    }
    return raw.map(normalize);
  }

  function demoSave(list) {
    writeJSON(DEMO_KEY, list);
  }

  function nextId(list) {
    var max = 100;
    list.forEach(function (item) { if (item.id > max) max = item.id; });
    return max + 1;
  }

  /* ---------- 令牌 ---------- */

  function getToken() {
    try { return localStorage.getItem(TOKEN_KEY) || ''; } catch (err) { return ''; }
  }

  function setToken(token) {
    try {
      if (token) localStorage.setItem(TOKEN_KEY, token);
      else localStorage.removeItem(TOKEN_KEY);
    } catch (err) { /* ignore */ }
  }

  /* ---------- 对外 API ---------- */

  var Store = {
    categories: CATEGORIES,
    statuses: STATUSES,
    demoPassword: DEMO_PASSWORD,

    init: function () { return probeBackend(); },

    isBackend: function () { return backend; },

    apiBase: function () { return API; },

    /* 前台：已发布新闻 */
    list: function (params) {
      var opts = params || {};
      return probeBackend().then(function (isBackend) {
        if (isBackend) {
          var q = ['limit=' + (opts.limit || 20)];
          if (opts.category) q.push('category=' + encodeURIComponent(opts.category));
          if (opts.offset) q.push('offset=' + opts.offset);
          return apiFetch('/news?' + q.join('&')).then(function (body) {
            var list = (body.data && body.data.list) || [];
            return list.map(normalize);
          });
        }
        var all = demoAll().filter(function (item) {
          return item.status === 'published' && (!opts.category || item.category === opts.category);
        });
        sortNews(all);
        return all.slice(opts.offset || 0, (opts.offset || 0) + (opts.limit || 20));
      });
    },

    /** 按分类取一组（首页多个板块用） */
    byCategory: function (category, limit) {
      return Store.list({ category: category, limit: limit || 8 });
    },

    /* 详情（前台点击标题时调用） */
    get: function (id) {
      return probeBackend().then(function (isBackend) {
        if (isBackend) {
          return apiFetch('/news?id=' + encodeURIComponent(id)).then(function (body) {
            return body.data ? normalize(body.data) : null;
          });
        }
        var found = demoAll().filter(function (item) { return String(item.id) === String(id); })[0];
        return found || null;
      });
    },

    /* 后台：全部新闻 */
    adminList: function (filters) {
      var f = filters || {};
      return probeBackend().then(function (isBackend) {
        if (isBackend) {
          var q = ['limit=200'];
          if (f.status) q.push('status=' + encodeURIComponent(f.status));
          if (f.keyword) q.push('keyword=' + encodeURIComponent(f.keyword));
          return apiFetch('/admin/news?' + q.join('&'), { auth: true }).then(function (body) {
            var list = (body.data && body.data.list) || [];
            return list.map(normalize);
          });
        }
        var list = demoAll();
        if (f.status) list = list.filter(function (item) { return item.status === f.status; });
        if (f.keyword) {
          var kw = String(f.keyword).toLowerCase();
          list = list.filter(function (item) {
            return (item.title + item.summary).toLowerCase().indexOf(kw) >= 0;
          });
        }
        return sortNews(list);
      });
    },

    create: function (payload) {
      return probeBackend().then(function (isBackend) {
        if (isBackend) {
          return apiFetch('/admin/news', { method: 'POST', body: payload, auth: true })
            .then(function (body) { return body.data ? normalize(body.data) : null; });
        }
        var list = demoAll();
        var item = normalize(Object.assign({}, payload, {
          id: nextId(list),
          created_at: nowISO(),
          updated_at: nowISO(),
          published_at: payload.published_at || nowISO(),
        }));
        list.push(item);
        demoSave(list);
        return item;
      });
    },

    update: function (id, patch) {
      return probeBackend().then(function (isBackend) {
        if (isBackend) {
          return apiFetch('/admin/news?id=' + encodeURIComponent(id), {
            method: 'PUT',
            body: Object.assign({ id: id }, patch),
            auth: true,
          }).then(function (body) { return body.data ? normalize(body.data) : null; });
        }
        var list = demoAll();
        var idx = -1;
        for (var i = 0; i < list.length; i += 1) {
          if (String(list[i].id) === String(id)) { idx = i; break; }
        }
        if (idx < 0) throw new Error('新闻不存在');
        list[idx] = normalize(Object.assign({}, list[idx], patch, { updated_at: nowISO() }));
        demoSave(list);
        return list[idx];
      });
    },

    remove: function (id) {
      return probeBackend().then(function (isBackend) {
        if (isBackend) {
          return apiFetch('/admin/news?id=' + encodeURIComponent(id), { method: 'DELETE', auth: true });
        }
        var list = demoAll().filter(function (item) { return String(item.id) !== String(id); });
        demoSave(list);
        return { ok: true };
      });
    },

    login: function (password) {
      return probeBackend().then(function (isBackend) {
        if (isBackend) {
          return apiFetch('/admin/login', { method: 'POST', body: { password: password } })
            .then(function (body) {
              var token = body.data && body.data.token;
              if (!token) throw new Error('后端未返回令牌');
              setToken(token);
              return true;
            });
        }
        if (password !== DEMO_PASSWORD) {
          var err = new Error('口令不正确（演示模式口令为 sicnu2026）');
          err.code = 'BAD_PASSWORD';
          throw err;
        }
        setToken('demo-token');
        return true;
      });
    },

    logout: function () { setToken(''); },

    isLoggedIn: function () { return !!getToken(); },

    /* 仅演示模式：把示例数据恢复回去 */
    resetDemo: function () {
      demoSave(seedList());
      return seedList();
    },
  };

  window.SicnuStore = Store;
})();
