/* 内容管理后台：登录、列表、编辑抽屉、置顶/下线、删除 */
(function () {
  const $ = (selector, scope = document) => scope.querySelector(selector);
  const store = window.SicnuStore;

  const els = {
    loginStage: $('#login-stage'),
    loginForm: $('#login-form'),
    password: $('#password'),
    loginSubmit: $('#login-submit'),
    loginError: $('#login-error'),
    loginHint: $('#login-hint'),
    console: $('#console'),
    modeChip: $('#mode-chip'),
    logoutBtn: $('#logout-btn'),
    sideMode: $('#side-mode'),
    resetDemo: $('#reset-demo'),
    tbody: $('#news-tbody'),
    tableEmpty: $('#table-empty'),
    search: $('#search'),
    statusFilter: $('#status-filter'),
    refreshBtn: $('#refresh-btn'),
    createBtn: $('#create-btn'),
    drawer: $('#drawer'),
    drawerTitle: $('#drawer-title'),
    editorForm: $('#editor-form'),
    saveBtn: $('#save-btn'),
    toast: $('#toast'),
    metrics: {
      all: $('#m-all'),
      published: $('#m-published'),
      draft: $('#m-draft'),
      pinned: $('#m-pinned'),
    },
  };

  let items = [];
  let editingId = null;
  let toastTimer = 0;

  function escapeHtml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function toast(message, isError = false) {
    if (!els.toast) return;
    els.toast.textContent = message;
    els.toast.classList.toggle('is-error', isError);
    els.toast.hidden = false;
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => {
      els.toast.hidden = true;
    }, 2600);
  }

  function formatDate(value) {
    const text = String(value || '').replace(' ', 'T');
    if (!text) return '—';
    return text.slice(0, 16).replace('T', ' ');
  }

  function toDateInput(value) {
    const text = String(value || '').replace(' ', 'T');
    return text ? text.slice(0, 16) : '';
  }

  /* ===== 登录态 ===== */
  function showConsole() {
    els.loginStage.hidden = true;
    els.console.hidden = false;
    els.logoutBtn.hidden = false;
    load();
  }

  function showLogin() {
    els.loginStage.hidden = false;
    els.console.hidden = true;
    els.logoutBtn.hidden = true;
    els.drawer.hidden = true;
  }

  async function bootMode() {
    const mode = await store.detectMode();
    if (els.modeChip) {
      els.modeChip.hidden = false;
      els.modeChip.textContent = mode === 'server' ? '已连接后端接口' : '本地演示模式';
    }
    if (els.sideMode) {
      els.sideMode.textContent =
        mode === 'server'
          ? '数据来自后端接口，改动会立即出现在官网首页。'
          : '本地演示模式：数据存在本浏览器，改动只在本机生效。';
    }
    if (els.resetDemo) els.resetDemo.hidden = mode === 'server';
    if (els.loginHint) {
      els.loginHint.textContent =
        mode === 'server' ? '请输入管理员口令（由站点环境变量配置）' : '本地演示口令：sicnu2026';
    }
    if (store.isLoggedIn()) showConsole();
    else showLogin();
  }

  /* ===== 列表 ===== */
  function renderMetrics() {
    const total = items.length;
    const published = items.filter((item) => item.status === 'published').length;
    const draft = items.filter((item) => item.status === 'draft').length;
    const pinned = items.filter((item) => item.pinned).length;
    if (els.metrics.all) els.metrics.all.textContent = String(total);
    if (els.metrics.published) els.metrics.published.textContent = String(published);
    if (els.metrics.draft) els.metrics.draft.textContent = String(draft);
    if (els.metrics.pinned) els.metrics.pinned.textContent = String(pinned);
  }

  function visibleItems() {
    const keyword = String(els.search.value || '').trim().toLowerCase();
    const status = els.statusFilter.value;
    return items.filter((item) => {
      if (status && item.status !== status) return false;
      if (!keyword) return true;
      return (
        String(item.title).toLowerCase().includes(keyword) ||
        String(item.summary || '').toLowerCase().includes(keyword)
      );
    });
  }

  function renderTable() {
    const rows = visibleItems();
    if (!rows.length) {
      els.tbody.innerHTML = '';
      els.tableEmpty.hidden = false;
      return;
    }
    els.tableEmpty.hidden = true;
    els.tbody.innerHTML = rows
      .map(
        (item) => `
      <tr data-id="${item.id}">
        <td class="col-title" data-label="标题">
          <div class="news-title">
            ${item.pinned ? '<span class="pin-tag">置顶</span>' : ''}
            <b>${escapeHtml(item.title)}</b>
          </div>
        </td>
        <td data-label="分类"><span class="cat-tag">${escapeHtml(item.category)}</span></td>
        <td data-label="状态">
          <span class="status-tag ${item.status === 'published' ? 'is-published' : 'is-draft'}">
            ${item.status === 'published' ? '已发布' : '草稿'}
          </span>
        </td>
        <td data-label="置顶">${item.pinned ? '是' : '—'}</td>
        <td class="col-date" data-label="发布时间">${formatDate(item.publishedAt)}</td>
        <td class="col-ops" data-label="操作">
          <button class="op-btn" type="button" data-act="edit">编辑</button>
          <button class="op-btn" type="button" data-act="pin">${item.pinned ? '取消置顶' : '置顶'}</button>
          <button class="op-btn is-danger" type="button" data-act="delete">删除</button>
        </td>
      </tr>`
      )
      .join('');
  }

  async function load() {
    try {
      items = await store.adminList();
      // 后台列表按「置顶 → 发布时间」倒序，便于确认首页顺序
      items.sort((a, b) => {
        if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
        return String(b.publishedAt || '').localeCompare(String(a.publishedAt || ''));
      });
      renderMetrics();
      renderTable();
    } catch (error) {
      if (error.status === 401) {
        store.adminLogout();
        showLogin();
        toast('登录已过期，请重新登录', true);
        return;
      }
      toast(error.message || '读取失败', true);
    }
  }

  /* ===== 编辑抽屉 ===== */
  function fillCategories(selected) {
    const select = $('#f-category');
    select.innerHTML = store.CATEGORIES.map(
      (name) => `<option value="${name}"${name === selected ? ' selected' : ''}>${name}</option>`
    ).join('');
  }

  function openEditor(item) {
    editingId = item ? item.id : null;
    els.drawerTitle.textContent = item ? '编辑新闻' : '新建新闻';
    $('#f-title').value = item ? item.title : '';
    fillCategories(item ? item.category : '校园新闻');
    $('#f-status').value = item ? item.status : 'published';
    $('#f-published').value = item ? toDateInput(item.publishedAt) : toDateInput(new Date().toISOString());
    $('#f-pinned').checked = item ? Boolean(item.pinned) : false;
    $('#f-summary').value = item ? item.summary || '' : '';
    $('#f-body').value = item ? item.body || '' : '';
    $('#f-cover').value = item && item.coverUrl ? item.coverUrl : '';
    els.drawer.hidden = false;
    window.setTimeout(() => $('#f-title').focus(), 60);
  }

  function closeEditor() {
    els.drawer.hidden = true;
    editingId = null;
  }

  async function save(event) {
    event.preventDefault();
    const title = $('#f-title').value.trim();
    if (!title) {
      toast('标题不能为空', true);
      $('#f-title').focus();
      return;
    }

    const payload = {
      title,
      category: $('#f-category').value,
      status: $('#f-status').value,
      publishedAt: $('#f-published').value || undefined,
      pinned: $('#f-pinned').checked,
      summary: $('#f-summary').value.trim(),
      body: $('#f-body').value,
      coverUrl: $('#f-cover').value.trim(),
    };

    els.saveBtn.disabled = true;
    els.saveBtn.textContent = '保存中…';
    try {
      if (editingId) {
        await store.updateNews({ ...payload, id: editingId });
        toast('已保存修改');
      } else {
        await store.createNews(payload);
        toast('新闻已创建');
      }
      closeEditor();
      await load();
    } catch (error) {
      if (error.status === 401) {
        store.adminLogout();
        showLogin();
        toast('登录已过期，请重新登录', true);
      } else {
        toast(error.message || '保存失败', true);
      }
    } finally {
      els.saveBtn.disabled = false;
      els.saveBtn.textContent = '保存';
    }
  }

  /* ===== 操作 ===== */
  async function togglePin(item) {
    try {
      await store.updateNews({ id: item.id, pinned: !item.pinned });
      toast(item.pinned ? '已取消置顶' : '已置顶');
      await load();
    } catch (error) {
      toast(error.message || '操作失败', true);
    }
  }

  async function remove(item) {
    const ok = window.confirm(`确定删除「${item.title}」吗？删除后不可恢复。`);
    if (!ok) return;
    try {
      await store.removeNews(item.id);
      toast('已删除');
      await load();
    } catch (error) {
      toast(error.message || '删除失败', true);
    }
  }

  /* ===== 事件绑定 ===== */
  els.loginForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    els.loginError.textContent = '';
    els.loginSubmit.disabled = true;
    els.loginSubmit.textContent = '登录中…';
    try {
      await store.adminLogin(els.password.value.trim());
      els.password.value = '';
      showConsole();
    } catch (error) {
      els.loginError.textContent = error.message || '登录失败';
    } finally {
      els.loginSubmit.disabled = false;
      els.loginSubmit.textContent = '登录后台';
    }
  });

  els.logoutBtn.addEventListener('click', async () => {
    await store.adminLogout();
    showLogin();
    toast('已退出登录');
  });

  els.createBtn.addEventListener('click', () => openEditor(null));
  els.refreshBtn.addEventListener('click', () => {
    load();
    toast('已刷新');
  });

  let searchTimer = 0;
  els.search.addEventListener('input', () => {
    window.clearTimeout(searchTimer);
    searchTimer = window.setTimeout(renderTable, 160);
  });
  els.statusFilter.addEventListener('change', renderTable);

  els.tbody.addEventListener('click', (event) => {
    const button = event.target.closest('button[data-act]');
    if (!button) return;
    const row = button.closest('tr');
    if (!row) return;
    const id = Number(row.getAttribute('data-id'));
    const item = items.find((entry) => Number(entry.id) === id);
    if (!item) return;

    const act = button.getAttribute('data-act');
    if (act === 'edit') openEditor(item);
    else if (act === 'pin') togglePin(item);
    else if (act === 'delete') remove(item);
  });

  els.editorForm.addEventListener('submit', save);
  document.addEventListener('click', (event) => {
    if (event.target.closest('[data-close-drawer]')) closeEditor();
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !els.drawer.hidden) closeEditor();
  });

  if (els.resetDemo) {
    els.resetDemo.addEventListener('click', () => {
      if (!window.confirm('恢复为初始演示数据？本机新增和修改会被清掉。')) return;
      store.resetDemoData();
      toast('演示数据已重置');
      load();
    });
  }

  bootMode();
})();
