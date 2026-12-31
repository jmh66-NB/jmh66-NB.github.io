/* 首页渲染：数据全部来自 SicnuStore（后端优先、本地演示兜底） */
(function () {
  const $ = (selector, scope = document) => scope.querySelector(selector);
  const store = window.SicnuStore;

  const QUICK_LINKS = [
    { name: '本科招生', en: 'ADMISSION', icon: 'cap', href: '#services' },
    { name: '研究生招生', en: 'GRADUATE', icon: 'book', href: '#services' },
    { name: '教务系统', en: 'ACADEMIC', icon: 'grid', href: '#services' },
    { name: '图书馆', en: 'LIBRARY', icon: 'shelf', href: '#services' },
    { name: '校园邮箱', en: 'MAIL', icon: 'mail', href: '#services' },
    { name: '就业信息', en: 'CAREER', icon: 'briefcase', href: '#services' },
  ];

  const ICONS = {
    cap: '<path d="M12 4 2 9l10 5 10-5-10-5Z"/><path d="M5 11v5c0 1.7 3.1 3 7 3s7-1.3 7-3v-5"/>',
    book: '<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H19v15H6.5A2.5 2.5 0 0 0 4 20.5z"/><path d="M4 5.5V19"/>',
    grid: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
    shelf: '<path d="M4 4h4v16H4zM10 4h4v16h-4z"/><path d="M17 5.5 20.5 4l3 15-3.5 1.4z"/>',
    mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3.5 6.5 8.5 6 8.5-6"/>',
    briefcase: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2M3 12h18"/>',
  };

  const HERO_SLIDES = [
    '狮子山麓，龙湖之畔。八十年师范薪火相传，育万千桃李于巴蜀大地。',
    '以本为本、以师为根。国家级一流本科专业建设点持续增长，课堂与田野同样是讲台。',
    '从狮子山到成龙，从课堂到实验室。这里既有书声，也有探索世界的好奇心。',
  ];

  function escapeHtml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function pad(value) {
    return String(value).padStart(2, '0');
  }

  function parseDate(value) {
    const date = new Date(String(value || '').replace(' ', 'T'));
    return Number.isNaN(date.getTime()) ? null : date;
  }

  function shortDate(value) {
    const date = parseDate(value);
    return date ? `${pad(date.getMonth() + 1)}-${pad(date.getDate())}` : '';
  }

  function fullDate(value) {
    const date = parseDate(value);
    return date ? `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` : '';
  }

  const COVER_THEMES = [
    'linear-gradient(125deg,#0d4a33,#1c8054 60%,#2f9b68)',
    'linear-gradient(125deg,#123c52,#1d6a7a 60%,#2b8d92)',
    'linear-gradient(125deg,#4a3a1c,#8a6a35 60%,#b18f4d)',
    'linear-gradient(125deg,#33263f,#5b4470 60%,#7d5f8f)',
    'linear-gradient(125deg,#1d3a2a,#3f6b4a 60%,#6b8f63)',
  ];

  function themeFor(key) {
    const seed = String(key || '').split('').reduce((sum, ch) => sum + ch.charCodeAt(0), 0);
    return COVER_THEMES[seed % COVER_THEMES.length];
  }

  /* ===== 快捷服务 ===== */
  function renderQuick() {
    const grid = $('#quick-grid');
    if (!grid) return;
    grid.innerHTML = QUICK_LINKS.map(
      (item) => `
      <a class="quick-item" href="${item.href}">
        <span class="quick-ico">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[item.icon]}</svg>
        </span>
        <span class="quick-text"><strong>${item.name}</strong><span>${item.en}</span></span>
      </a>`
    ).join('');
  }

  /* ===== 焦点新闻 ===== */
  function renderFocus(items) {
    const box = $('#focus-list');
    if (!box) return;
    if (!items.length) {
      box.innerHTML = '<p class="empty-tip">暂无焦点新闻，去后台发布一条试试。</p>';
      return;
    }

    const [lead, ...rest] = items;
    const leadHtml = `
      <article class="focus-hero" data-id="${lead.id}" role="button" tabindex="0">
        <div class="focus-cover" style="background:${themeFor(lead.title)}">
          <span class="chip">${lead.pinned ? '置顶 · ' : ''}${escapeHtml(lead.category)}</span>
          <h3>${escapeHtml(lead.title)}</h3>
        </div>
        <div class="focus-meta">
          <span>${fullDate(lead.publishedAt)}</span>
          <span>·</span>
          <span>${escapeHtml(lead.summary || '')}</span>
        </div>
      </article>`;

    const restHtml = rest
      .map((item) => {
        const date = parseDate(item.publishedAt);
        return `
        <article class="focus-item" data-id="${item.id}" role="button" tabindex="0">
          <div>
            <h4>${item.pinned ? '<span style="color:#b8862a">[置顶] </span>' : ''}${escapeHtml(item.title)}</h4>
            <p>${escapeHtml(item.summary || '')}</p>
          </div>
          <div class="focus-date">
            <b>${date ? pad(date.getDate()) : '--'}</b>
            <span>${date ? `${date.getFullYear()}.${pad(date.getMonth() + 1)}` : ''}</span>
          </div>
        </article>`;
      })
      .join('');

    box.innerHTML = leadHtml + restHtml;
  }

  /* ===== 通知公告 / 学术活动 ===== */
  const noticeCache = new Map();

  async function renderNotice(category) {
    const list = $('#notice-list');
    if (!list) return;
    list.innerHTML = '<li class="loading-tip">读取中…</li>';
    try {
      let items = noticeCache.get(category);
      if (!items) {
        items = await store.listPublished({ category, limit: 6 });
        noticeCache.set(category, items);
      }
      if (!items.length) {
        list.innerHTML = '<li class="loading-tip">暂无内容</li>';
        return;
      }
      list.innerHTML = items
        .map(
          (item) => `
        <li>
          <a class="notice-link" href="#news-${item.id}" data-id="${item.id}">
            <span class="txt">${escapeHtml(item.title)}</span>
            <time>${shortDate(item.publishedAt)}</time>
          </a>
        </li>`
        )
        .join('');
    } catch (error) {
      list.innerHTML = `<li class="loading-tip">读取失败：${escapeHtml(error.message)}</li>`;
    }
  }

  /* ===== 校园新闻 ===== */
  function renderCampus(items) {
    const grid = $('#campus-grid');
    if (!grid) return;
    if (!items.length) {
      grid.innerHTML = '<p class="empty-tip">暂无校园新闻。</p>';
      return;
    }
    grid.innerHTML = items
      .slice(0, 6)
      .map(
        (item) => `
      <article class="campus-card" data-id="${item.id}" role="button" tabindex="0">
        <div class="campus-thumb" style="background:${themeFor(item.title + item.id)}">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true">
            <path d="M3 17c3-4 6-6 9-6s6 2 9 6"/><circle cx="12" cy="6" r="2.5"/>
          </svg>
        </div>
        <div class="campus-body">
          <span class="campus-chip">${escapeHtml(item.category)}</span>
          <h3>${escapeHtml(item.title)}</h3>
          <p>${escapeHtml(item.summary || '')}</p>
          <div class="campus-foot">
            <span>${fullDate(item.publishedAt)}</span>
            <span class="read">阅读全文 →</span>
          </div>
        </div>
      </article>`
      )
      .join('');
  }

  /* ===== 详情弹层 ===== */
  const modal = $('#article-modal');

  async function openArticle(id) {
    if (!modal) return;
    try {
      const item = await store.getPublished(id);
      $('#article-title').textContent = item.title;
      $('#article-meta').textContent = `${item.category} · ${fullDate(item.publishedAt)}`;
      const paragraphs = String(item.body || item.summary || '')
        .split(/\n{2,}/)
        .map((block) => `<p>${escapeHtml(block).replace(/\n/g, '<br>')}</p>`)
        .join('');
      $('#article-body').innerHTML = paragraphs || '<p>暂无正文。</p>';
      modal.hidden = false;
      document.body.style.overflow = 'hidden';
    } catch (error) {
      window.alert(error.message);
    }
  }

  function closeArticle() {
    if (!modal) return;
    modal.hidden = true;
    document.body.style.overflow = '';
  }

  function wireArticleOpeners() {
    document.addEventListener('click', (event) => {
      const target = event.target.closest('[data-id]');
      if (!target) return;
      if (event.target.closest('[data-close]')) return;
      const id = target.getAttribute('data-id');
      if (!id) return;
      event.preventDefault();
      openArticle(id);
    });
    document.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter') return;
      const target = event.target;
      if (target && target.matches('[data-id]')) openArticle(target.getAttribute('data-id'));
    });
    if (modal) {
      modal.addEventListener('click', (event) => {
        if (event.target.closest('[data-close]')) closeArticle();
      });
      document.addEventListener('keydown', (event) => {
        if (event.key === 'Escape' && !modal.hidden) closeArticle();
      });
    }
  }

  /* ===== 首屏轮播 ===== */
  function wireHero() {
    const hero = $('#hero');
    const desc = $('#hero-desc');
    const dots = Array.from(document.querySelectorAll('.hero-dot'));
    if (!hero || !dots.length) return;
    let index = 0;

    const apply = (next) => {
      index = next % HERO_SLIDES.length;
      hero.setAttribute('data-slide', String(index));
      if (desc) desc.textContent = HERO_SLIDES[index];
      dots.forEach((dot, i) => {
        dot.classList.toggle('is-active', i === index);
        dot.setAttribute('aria-selected', i === index ? 'true' : 'false');
      });
    };

    dots.forEach((dot, i) => dot.addEventListener('click', () => apply(i)));
    window.setInterval(() => apply(index + 1), 7000);
  }

  /* ===== 启动 ===== */
  async function boot() {
    renderQuick();
    wireHero();
    wireArticleOpeners();

    const sourceTip = $('#data-source');
    const mode = await store.detectMode();
    if (sourceTip) {
      if (mode === 'server') {
        sourceTip.textContent = '内容来自后端接口 · 后台可实时更新';
        sourceTip.classList.add('is-live');
      } else {
        sourceTip.textContent = '本地演示模式 · 数据存在浏览器（后台口令 sicnu2026）';
      }
    }

    document.querySelectorAll('.notice-tab').forEach((tab) => {
      tab.addEventListener('click', () => {
        document.querySelectorAll('.notice-tab').forEach((item) => {
          item.classList.remove('is-active');
          item.setAttribute('aria-selected', 'false');
        });
        tab.classList.add('is-active');
        tab.setAttribute('aria-selected', 'true');
        renderNotice(tab.dataset.category);
      });
    });

    try {
      const [focusItems, campusItems] = await Promise.all([
        store.listPublished({ limit: 8 }),
        store.listPublished({ category: '校园新闻', limit: 6 }),
      ]);
      const focus = focusItems.filter((item) => item.category !== '通知公告' && item.category !== '学术活动');
      renderFocus((focus.length ? focus : focusItems).slice(0, 4));
      renderCampus(campusItems.length ? campusItems : focusItems.slice(0, 6));
      renderNotice('通知公告');
    } catch (error) {
      const box = $('#focus-list');
      if (box) box.innerHTML = `<p class="empty-tip">内容读取失败：${escapeHtml(error.message)}</p>`;
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
