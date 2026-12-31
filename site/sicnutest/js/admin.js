/* 川师主页 Demo —— 管理后台逻辑 */
(function () {
  'use strict';

  const Store = window.SicnutestStore;
  const TOKEN_KEY = 'sicnutest:token';
  const PAGE_SIZE = 8;
  const CAT_KEYS = {
    焦点新闻: 'focus',
    校园新闻: 'campus',
    通知公告: 'notice',
    学术活动: 'academic',
    媒体师大: 'media',
  };

  const state = {
    items: [],
    token: '',
    mode: 'unknown',
    page: 1,
    editingId: null,
    filters: { keyword: '', category: '', status: '' },
    confirmResolver: null,
  };

  function $(sel, root) {
    return (root || document).querySelector(sel);
  }

  function $$(sel, root) {
    return Array.from((root || document).querySelectorAll(sel));
  }

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = text;
    return node;
  }

  function pad(n) {
    return String(n).padStart(2, '0');
  }

  function toDate(value) {
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? null : d;
  }

  function fmtDate(value) {
    const d = toDate(value);
    if (!d) return '—';
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }

  function fmtDateTimeLocal(value) {
    const d = value ? new Date(value) : new Date();
    if (Number.isNaN(d.getTime())) return '';
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  function catClass(category) {
    return `cat-${CAT_KEYS[category] || 'campus'}`;
  }

  function sortItems(a, b) {
    if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
    const ta = new Date(a.publishedAt).getTime() || 0;
    const tb = new Date(b.publishedAt).getTime() || 0;
    if (ta !== tb) return tb - ta;
    return Number(b.id) - Number(a.id);
  }

  function showToast(message, type) {
    const container = $('#toastContainer');
    const toast = el('div', `toast${type === 'error' ? ' toast--error' : ''}`, message);
    container.appendChild(toast);
    setTimeout(() => {
      toast.classList.add('is-leaving');
      setTimeout(() => toast.remove(), 260);
    }, 2800);
  }

  /* ------------------------------------------------------------------ */
  /* 登录态与视图切换                                                    */
  /* ------------------------------------------------------------------ */

  function applyMode(mode) {
    state.mode = mode;
    const badge = $('#modeBadge');
    if (!badge) return;
    if (mode === 'backend') {
      badge.textContent = '已连接后端 · 数据持久化保存';
      badge.classList.remove('mode-badge--local');
      badge.title = '所有修改都会通过 API 保存到服务器 data/news.json';
    } else {
      badge.textContent = '本地演示模式 · 修改仅保存在本机浏览器';
      badge.classList.add('mode-badge--local');
      badge.title = '未检测到后端，修改只保存在当前浏览器 localStorage 中';
    }
  }

  function showLogin() {
    $('#appView').hidden = true;
    $('#loginView').hidden = false;
    document.title = '登录 · 川师主页 Demo 内容管理';
  }

  function showApp() {
    $('#loginView').hidden = true;
    $('#appView').hidden = false;
    document.title = '内容概览 · 川师主页 Demo 内容管理';
  }

  function clearSession() {
    state.token = '';
    state.items = [];
    try {
      localStorage.removeItem(TOKEN_KEY);
    } catch (e) {
      /* 忽略 */
    }
  }

  function handleAuthError(err) {
    if (err && err.status === 401) {
      clearSession();
      showLogin();
      showToast('登录已过期，请重新登录', 'error');
      return true;
    }
    return false;
  }

  async function refresh() {
    const data = await Store.adminList(state.token);
    state.items = Array.isArray(data.items) ? data.items : [];
    state.items.sort(sortItems);
    renderAll();
  }

  /* ------------------------------------------------------------------ */
  /* 统计 / 栏目分布                                                     */
  /* ------------------------------------------------------------------ */

  function renderStats() {
    const total = state.items.length;
    const published = state.items.filter((n) => n.status === 'published').length;
    const draft = state.items.filter((n) => n.status === 'draft').length;
    const pinned = state.items.filter((n) => n.pinned).length;
    $('#statTotal').textContent = String(total);
    $('#statPublished').textContent = String(published);
    $('#statDraft').textContent = String(draft);
    $('#statPinned').textContent = String(pinned);
  }

  function renderDist() {
    const list = $('#distList');
    list.innerHTML = '';
    const counts = Store.CATEGORIES.map((cat) => state.items.filter((n) => n.category === cat).length);
    const max = Math.max(1, ...counts);
    Store.CATEGORIES.forEach((cat, i) => {
      const count = counts[i];
      const row = el('button', 'dist-row');
      row.type = 'button';
      row.title = `筛选「${cat}」`;
      const top = el('span', 'dist-row__top');
      top.appendChild(el('span', 'dist-row__label', cat));
      top.appendChild(el('span', 'dist-row__count', String(count)));
      row.appendChild(top);
      const track = el('span', 'dist-row__track');
      const fill = el('span', 'dist-row__fill');
      fill.style.width = `${Math.round((count / max) * 100)}%`;
      track.appendChild(fill);
      row.appendChild(track);
      row.addEventListener('click', () => {
        state.filters.category = state.filters.category === cat ? '' : cat;
        $('#filterCategory').value = state.filters.category;
        state.page = 1;
        renderTable();
        $('#newsPanel').scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
      list.appendChild(row);
    });
  }

  /* ------------------------------------------------------------------ */
  /* 新闻列表                                                            */
  /* ------------------------------------------------------------------ */

  function getFiltered() {
    const kw = state.filters.keyword.trim().toLowerCase();
    return state.items
      .filter((item) => {
        if (state.filters.category && item.category !== state.filters.category) return false;
        if (state.filters.status && item.status !== state.filters.status) return false;
        if (kw) {
          const hay = [item.title, item.summary || '', item.content || '', item.category].join(' ').toLowerCase();
          if (!hay.includes(kw)) return false;
        }
        return true;
      })
      .sort(sortItems);
  }

  function actionBtn(act, label, id, extra) {
    const btn = el('button', `row-btn${extra ? ` ${extra}` : ''}`, label);
    btn.type = 'button';
    btn.dataset.act = act;
    btn.dataset.id = String(id);
    return btn;
  }

  function buildRow(item) {
    const tr = document.createElement('tr');
    tr.dataset.id = String(item.id);

    const tdTitle = document.createElement('td');
    const wrap = el('div', 'cell-title');
    const main = el('span', 'cell-title__main');
    main.appendChild(document.createTextNode(item.title));
    if (item.pinned) main.appendChild(el('span', 'pin-flag', '置顶'));
    wrap.appendChild(main);
    wrap.appendChild(el('span', 'cell-title__sub', item.summary || '（暂无摘要）'));
    tdTitle.appendChild(wrap);
    tr.appendChild(tdTitle);

    const tdCat = document.createElement('td');
    tdCat.appendChild(el('span', `cat-badge ${catClass(item.category)}`, item.category));
    tr.appendChild(tdCat);

    const tdStatus = document.createElement('td');
    tdStatus.appendChild(el('span', `status-badge status-badge--${item.status}`, item.status === 'published' ? '已发布' : '草稿'));
    tr.appendChild(tdStatus);

    const tdDate = document.createElement('td');
    tdDate.appendChild(el('span', 'cell-date', fmtDate(item.publishedAt)));
    tr.appendChild(tdDate);

    const tdAct = document.createElement('td');
    const actions = el('div', 'row-actions');
    actions.appendChild(actionBtn('edit', '编辑', item.id, ''));
    actions.appendChild(actionBtn('toggle-pin', item.pinned ? '取消置顶' : '置顶', item.id, item.pinned ? '' : 'row-btn--gold'));
    if (item.status === 'published') actions.appendChild(actionBtn('toggle-status', '下架', item.id, ''));
    else actions.appendChild(actionBtn('toggle-status', '发布', item.id, 'row-btn--green'));
    actions.appendChild(actionBtn('delete', '删除', item.id, 'row-btn--danger'));
    tdAct.appendChild(actions);
    tr.appendChild(tdAct);

    return tr;
  }

  function pageNumbers(current, total) {
    if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
    const pages = [1];
    const start = Math.max(2, current - 1);
    const end = Math.min(total - 1, current + 1);
    if (start > 2) pages.push('…');
    for (let p = start; p <= end; p += 1) pages.push(p);
    if (end < total - 1) pages.push('…');
    pages.push(total);
    return pages;
  }

  function renderPager(totalPages) {
    const pager = $('#pager');
    pager.innerHTML = '';
    const addBtn = (label, targetPage, opts) => {
      const o = opts || {};
      const btn = el('button', `pager__btn${o.active ? ' is-active' : ''}`, label);
      btn.type = 'button';
      btn.disabled = Boolean(o.disabled);
      if (o.label) btn.setAttribute('aria-label', o.label);
      if (o.active) btn.setAttribute('aria-current', 'page');
      btn.addEventListener('click', () => {
        state.page = targetPage;
        renderTable();
        $('#newsPanel').scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
      pager.appendChild(btn);
    };
    addBtn('‹', state.page - 1, { disabled: state.page <= 1, label: '上一页' });
    pageNumbers(state.page, totalPages).forEach((p) => {
      if (p === '…') {
        pager.appendChild(el('span', 'pager__ellipsis', '…'));
      } else {
        addBtn(String(p), p, { active: p === state.page, label: `第 ${p} 页` });
      }
    });
    addBtn('›', state.page + 1, { disabled: state.page >= totalPages, label: '下一页' });
  }

  function renderTable() {
    const tbody = $('#newsTbody');
    tbody.innerHTML = '';
    const filtered = getFiltered();
    const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
    if (state.page > totalPages) state.page = totalPages;
    if (state.page < 1) state.page = 1;
    const start = (state.page - 1) * PAGE_SIZE;
    const pageItems = filtered.slice(start, start + PAGE_SIZE);

    if (!filtered.length) {
      const tr = document.createElement('tr');
      const td = el('td', 'empty-cell', state.items.length ? '没有找到匹配的新闻，试试调整筛选条件，或点击「重置筛选」。' : '还没有任何内容，点击「新建新闻」发布第一条吧。');
      td.colSpan = 5;
      tr.appendChild(td);
      tbody.appendChild(tr);
    } else {
      pageItems.forEach((item) => tbody.appendChild(buildRow(item)));
    }

    const summary = $('#tableSummary');
    if (filtered.length === state.items.length) {
      summary.textContent = `共 ${filtered.length} 条 · 第 ${state.page} / ${totalPages} 页`;
    } else {
      summary.textContent = `筛选出 ${filtered.length} 条（全部 ${state.items.length} 条）· 第 ${state.page} / ${totalPages} 页`;
    }
    renderPager(totalPages);
  }

  function renderAll() {
    renderStats();
    renderDist();
    renderTable();
  }

  /* ------------------------------------------------------------------ */
  /* 删除确认框                                                          */
  /* ------------------------------------------------------------------ */

  function askConfirm(title, text, okLabel) {
    return new Promise((resolve) => {
      const overlay = $('#confirmOverlay');
      $('#confirmTitle').textContent = title;
      $('#confirmText').textContent = text;
      $('#confirmOk').textContent = okLabel || '确认';
      state.confirmResolver = resolve;
      overlay.hidden = false;
      setTimeout(() => $('#confirmCancel').focus(), 30);
    });
  }

  function settleConfirm(value) {
    const overlay = $('#confirmOverlay');
    if (overlay.hidden) return;
    overlay.hidden = true;
    const resolve = state.confirmResolver;
    state.confirmResolver = null;
    if (resolve) resolve(value);
  }

  /* ------------------------------------------------------------------ */
  /* 编辑抽屉                                                            */
  /* ------------------------------------------------------------------ */

  function updateCoverPreview() {
    const box = $('#coverPreview');
    const url = $('#fCover').value.trim();
    box.innerHTML = '';
    if (!url) {
      box.classList.remove('is-show');
      return;
    }
    box.classList.add('is-show');
    const img = document.createElement('img');
    img.alt = '封面预览';
    img.src = url;
    img.addEventListener('error', () => {
      box.innerHTML = '';
      box.classList.add('is-show');
      box.appendChild(el('span', '', '图片无法加载，请检查封面地址'));
    });
    box.appendChild(img);
  }

  function showFormError(message) {
    const box = $('#formError');
    box.textContent = message;
    box.classList.add('is-show');
    const body = $('#newsDrawer .drawer__body');
    if (body) body.scrollTop = 0;
  }

  function openEditor(item) {
    state.editingId = item ? Number(item.id) : null;
    $('#drawerTitle').textContent = item ? '编辑新闻' : '新建新闻';
    $('#saveBtn').textContent = item ? '保存修改' : '保存新闻';
    const errBox = $('#formError');
    errBox.classList.remove('is-show');
    errBox.textContent = '';

    $('#fTitle').value = item ? item.title : '';
    $('#fCategory').value = item ? item.category : '校园新闻';
    $('#fStatus').value = item ? item.status : 'published';
    $('#fSummary').value = item ? item.summary || '' : '';
    $('#fContent').value = item ? item.content || '' : '';
    $('#fCover').value = item ? item.cover || '' : '';
    $('#fPinned').checked = item ? Boolean(item.pinned) : false;
    $('#fPublishedAt').value = fmtDateTimeLocal(item ? item.publishedAt : new Date().toISOString());
    updateCoverPreview();

    const drawer = $('#newsDrawer');
    $('#drawerOverlay').classList.add('is-open');
    drawer.classList.add('is-open');
    drawer.setAttribute('aria-hidden', 'false');
    drawer.inert = false;
    document.body.style.overflow = 'hidden';
    setTimeout(() => {
      const title = $('#fTitle');
      if (title) title.focus();
    }, 330);
  }

  function closeEditor() {
    const drawer = $('#newsDrawer');
    $('#drawerOverlay').classList.remove('is-open');
    drawer.classList.remove('is-open');
    drawer.setAttribute('aria-hidden', 'true');
    drawer.inert = true;
    document.body.style.overflow = '';
    state.editingId = null;
    $('#coverFile').value = '';
  }

  function isEditorOpen() {
    return $('#newsDrawer').classList.contains('is-open');
  }

  /* ------------------------------------------------------------------ */
  /* 数据操作                                                            */
  /* ------------------------------------------------------------------ */

  async function runAction(btn, fn) {
    if (btn) btn.disabled = true;
    try {
      await fn();
    } catch (err) {
      if (!handleAuthError(err)) showToast(err.message || '操作失败，请重试', 'error');
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  async function handleTableClick(e) {
    const btn = e.target.closest('button[data-act]');
    if (!btn) return;
    const id = Number(btn.dataset.id);
    const act = btn.dataset.act;
    const item = state.items.find((n) => Number(n.id) === id);
    if (!item) return;

    if (act === 'edit') {
      openEditor(item);
      return;
    }

    if (act === 'toggle-pin') {
      await runAction(btn, async () => {
        await Store.updateNews(state.token, id, { pinned: !item.pinned });
        showToast(item.pinned ? '已取消置顶' : '已置顶，将在所在栏目中优先展示');
        await refresh();
      });
      return;
    }

    if (act === 'toggle-status') {
      const nextStatus = item.status === 'published' ? 'draft' : 'published';
      await runAction(btn, async () => {
        await Store.updateNews(state.token, id, { status: nextStatus });
        showToast(nextStatus === 'published' ? '已发布，前台主页立即生效' : '已下架为草稿，前台主页不再显示');
        await refresh();
      });
      return;
    }

    if (act === 'delete') {
      const ok = await askConfirm('删除新闻', `确定要删除《${item.title}》吗？此操作不可撤销，前台也会同步移除。`, '确认删除');
      if (!ok) return;
      await runAction(btn, async () => {
        await Store.deleteNews(state.token, id);
        showToast('已删除该条内容');
        await refresh();
      });
    }
  }

  async function handleNewsSubmit(e) {
    e.preventDefault();
    const errBox = $('#formError');
    errBox.classList.remove('is-show');

    const title = $('#fTitle').value.trim();
    if (!title) {
      showFormError('请填写新闻标题');
      $('#fTitle').focus();
      return;
    }

    const pubRaw = $('#fPublishedAt').value;
    let publishedAt;
    if (pubRaw) {
      const d = new Date(pubRaw);
      if (Number.isNaN(d.getTime())) {
        showFormError('发布日期格式不正确');
        return;
      }
      publishedAt = d.toISOString();
    }

    const payload = {
      title,
      category: $('#fCategory').value,
      summary: $('#fSummary').value.trim(),
      content: $('#fContent').value,
      cover: $('#fCover').value.trim(),
      status: $('#fStatus').value,
      pinned: $('#fPinned').checked,
    };
    if (publishedAt) payload.publishedAt = publishedAt;

    const editingId = state.editingId;
    const btn = $('#saveBtn');
    const oldText = btn.textContent;
    btn.disabled = true;
    btn.textContent = '保存中…';
    try {
      if (editingId) {
        await Store.updateNews(state.token, editingId, payload);
      } else {
        await Store.createNews(state.token, payload);
      }
      closeEditor();
      showToast(editingId ? '已保存，主页内容已更新' : '新闻已创建，主页即时生效');
      await refresh();
    } catch (err) {
      if (!handleAuthError(err)) showFormError(err.message || '保存失败，请重试');
    } finally {
      btn.disabled = false;
      btn.textContent = oldText;
    }
  }

  /* ------------------------------------------------------------------ */
  /* 事件绑定                                                            */
  /* ------------------------------------------------------------------ */

  function bindEvents() {
    $('#loginForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const errBox = $('#loginError');
      errBox.classList.remove('is-show');
      errBox.textContent = '';
      const username = $('#loginUser').value.trim();
      const password = $('#loginPass').value;
      if (!username || !password) {
        errBox.textContent = '请输入管理员账号和密码';
        errBox.classList.add('is-show');
        return;
      }
      const btn = $('#loginBtn');
      btn.disabled = true;
      btn.textContent = '正在登录…';
      try {
        const res = await Store.login(username, password);
        state.token = res.token;
        try {
          localStorage.setItem(TOKEN_KEY, res.token);
        } catch (e2) {
          /* 忽略 */
        }
        await refresh();
        $('#loginPass').value = '';
        showApp();
        showToast('登录成功，欢迎回来');
      } catch (err) {
        errBox.textContent = err.message || '登录失败';
        errBox.classList.add('is-show');
      } finally {
        btn.disabled = false;
        btn.textContent = '登录后台';
      }
    });

    $('#logoutBtn').addEventListener('click', () => {
      clearSession();
      showLogin();
      showToast('已退出登录');
      $('#loginUser').focus();
    });

    $('#newNewsBtn').addEventListener('click', () => openEditor(null));
    $('#sideNewBtn').addEventListener('click', () => openEditor(null));

    $('#newsTbody').addEventListener('click', handleTableClick);

    $('#filterKeyword').addEventListener('input', (e) => {
      state.filters.keyword = e.target.value;
      state.page = 1;
      renderTable();
    });
    $('#filterCategory').addEventListener('change', (e) => {
      state.filters.category = e.target.value;
      state.page = 1;
      renderTable();
    });
    $('#filterStatus').addEventListener('change', (e) => {
      state.filters.status = e.target.value;
      state.page = 1;
      renderTable();
    });
    $('#filterReset').addEventListener('click', () => {
      state.filters = { keyword: '', category: '', status: '' };
      $('#filterKeyword').value = '';
      $('#filterCategory').value = '';
      $('#filterStatus').value = '';
      state.page = 1;
      renderTable();
    });

    $$('.side-nav a[data-nav]').forEach((link) => {
      link.addEventListener('click', () => {
        $$('.side-nav a[data-nav]').forEach((l) => l.classList.toggle('is-active', l === link));
      });
    });

    $('#newsForm').addEventListener('submit', handleNewsSubmit);
    $('#drawerClose').addEventListener('click', closeEditor);
    $('#drawerCancel').addEventListener('click', closeEditor);
    $('#drawerOverlay').addEventListener('click', closeEditor);

    $('#fCover').addEventListener('input', updateCoverPreview);
    $('#uploadBtn').addEventListener('click', () => $('#coverFile').click());
    $('#coverFile').addEventListener('change', async (e) => {
      const file = e.target.files && e.target.files[0];
      e.target.value = '';
      if (!file) return;
      const btn = $('#uploadBtn');
      const oldText = btn.textContent;
      btn.disabled = true;
      btn.textContent = '上传中…';
      const errBox = $('#formError');
      errBox.classList.remove('is-show');
      try {
        const res = await Store.uploadImage(state.token, file);
        $('#fCover').value = res.url;
        updateCoverPreview();
        showToast('封面上传成功');
      } catch (err) {
        if (!handleAuthError(err)) showFormError(err.message || '上传失败');
      } finally {
        btn.disabled = false;
        btn.textContent = oldText;
      }
    });

    $('#confirmOk').addEventListener('click', () => settleConfirm(true));
    $('#confirmCancel').addEventListener('click', () => settleConfirm(false));
    $('#confirmOverlay').addEventListener('click', (e) => {
      if (e.target === $('#confirmOverlay')) settleConfirm(false);
    });

    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      if (!$('#confirmOverlay').hidden) {
        settleConfirm(false);
        return;
      }
      if (isEditorOpen()) closeEditor();
    });
  }

  async function init() {
    bindEvents();
    const mode = await Store.detectMode();
    applyMode(mode);

    let saved = '';
    try {
      saved = localStorage.getItem(TOKEN_KEY) || '';
    } catch (e) {
      saved = '';
    }

    if (saved) {
      state.token = saved;
      try {
        await refresh();
        showApp();
        return;
      } catch (err) {
        clearSession();
      }
    }
    showLogin();
  }

  init();
})();
