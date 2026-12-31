/* 川师主页 Demo —— 前台首页逻辑 */
(function () {
  'use strict';

  const Store = window.SicnutestStore;
  const CAT_KEYS = {
    焦点新闻: 'focus',
    校园新闻: 'campus',
    通知公告: 'notice',
    学术活动: 'academic',
    媒体师大: 'media',
  };
  const HERO_INTERVAL = 6500;

  const state = {
    items: [],
    tab: '校园新闻',
    heroIndex: 0,
    heroCount: 0,
    heroTimer: null,
    detailReq: 0,
    lastFocus: null,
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
    if (!d) return '';
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }

  function fmtDateCN(value) {
    const d = toDate(value);
    if (!d) return '';
    return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`;
  }

  function fmtMonthDay(value) {
    const d = toDate(value);
    if (!d) return '--';
    return `${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }

  function fmtDayBadge(value) {
    const d = toDate(value);
    if (!d) return { day: '--', ym: '' };
    return { day: pad(d.getDate()), ym: `${d.getFullYear()}.${pad(d.getMonth() + 1)}` };
  }

  function artVariant(item) {
    const s = `${item.id}-${item.category}`;
    let hash = 0;
    for (let i = 0; i < s.length; i += 1) hash = (hash * 31 + s.charCodeAt(i)) >>> 0;
    return hash % 5;
  }

  function catClass(category) {
    return `cat-${CAT_KEYS[category] || 'campus'}`;
  }

  /* ------------------------------------------------------------------ */
  /* Toast / 弹窗                                                        */
  /* ------------------------------------------------------------------ */

  function showToast(message, type) {
    const container = $('#toastContainer');
    const toast = el('div', `toast${type === 'error' ? ' toast--error' : ''}`, message);
    container.appendChild(toast);
    setTimeout(() => {
      toast.classList.add('is-leaving');
      setTimeout(() => toast.remove(), 260);
    }, 2600);
  }

  function visibleModals() {
    return $$('.modal').filter((m) => !m.hidden);
  }

  function closeModal(modal) {
    if (!modal || modal.hidden) return;
    modal.hidden = true;
    if (!visibleModals().length) document.body.classList.remove('no-scroll');
    if (state.lastFocus && typeof state.lastFocus.focus === 'function') {
      state.lastFocus.focus();
      state.lastFocus = null;
    }
  }

  function openModal(modal) {
    state.lastFocus = document.activeElement;
    visibleModals().forEach((m) => {
      m.hidden = true;
    });
    modal.hidden = false;
    document.body.classList.add('no-scroll');
    const closeBtn = $('.modal__close', modal);
    if (closeBtn) setTimeout(() => closeBtn.focus(), 40);
  }

  /* ------------------------------------------------------------------ */
  /* 头部状态                                                            */
  /* ------------------------------------------------------------------ */

  function updateModeChip(mode) {
    const chip = $('#modeChip');
    if (!chip) return;
    if (mode === 'backend') {
      chip.textContent = '● 后端实时驱动';
      chip.classList.remove('mode-chip--local');
      chip.title = '所有内容来自 Node.js 后端，后台修改后刷新即可看到';
    } else {
      chip.textContent = '● 本地演示模式';
      chip.classList.add('mode-chip--local');
      chip.title = '未检测到后端，内容保存在当前浏览器中';
    }
  }

  /* ------------------------------------------------------------------ */
  /* 焦点新闻轮播                                                        */
  /* ------------------------------------------------------------------ */

  function stopAutoplay() {
    if (state.heroTimer) {
      clearInterval(state.heroTimer);
      state.heroTimer = null;
    }
  }

  function startAutoplay() {
    stopAutoplay();
    if (state.heroCount > 1) {
      state.heroTimer = setInterval(() => goToHero(state.heroIndex + 1), HERO_INTERVAL);
    }
  }

  function updateHeroView() {
    const slides = $$('#heroSlides .hero__slide');
    if (!slides.length) return;
    slides.forEach((slide, i) => {
      const active = i === state.heroIndex;
      slide.classList.toggle('is-active', active);
      slide.setAttribute('aria-hidden', active ? 'false' : 'true');
    });
    $$('#heroDots .hero__dot').forEach((dot, i) => {
      const active = i === state.heroIndex;
      dot.classList.toggle('is-active', active);
      dot.setAttribute('aria-selected', active ? 'true' : 'false');
    });
    const counter = $('#heroCounter');
    if (counter) counter.textContent = `${pad(state.heroIndex + 1)} / ${pad(state.heroCount)}`;
  }

  function goToHero(index) {
    if (!state.heroCount) return;
    state.heroIndex = ((index % state.heroCount) + state.heroCount) % state.heroCount;
    updateHeroView();
  }

  function setHeroDisabled(disabled) {
    ['#heroPrev', '#heroNext'].forEach((sel) => {
      const btn = $(sel);
      if (btn) btn.disabled = disabled;
    });
  }

  function renderHero() {
    const slidesEl = $('#heroSlides');
    const dotsEl = $('#heroDots');
    const counter = $('#heroCounter');
    stopAutoplay();
    slidesEl.innerHTML = '';
    dotsEl.innerHTML = '';
    state.heroIndex = 0;

    const focus = state.items.filter((n) => n.category === '焦点新闻').slice(0, 5);
    state.heroCount = focus.length;

    if (!focus.length) {
      counter.textContent = '';
      setHeroDisabled(true);
      const ph = el('div', 'hero__placeholder');
      ph.appendChild(el('div', 'hero__placeholder-title', '暂无焦点新闻'));
      ph.appendChild(el('p', '', '登录管理后台，在「焦点新闻」栏目发布内容后，这里会自动更新。'));
      slidesEl.appendChild(ph);
      return;
    }

    setHeroDisabled(focus.length < 2);

    focus.forEach((item, i) => {
      const slide = el('article', `hero__slide art art--${artVariant(item)}${i === 0 ? ' is-active' : ''}`);
      slide.setAttribute('aria-hidden', i === 0 ? 'false' : 'true');
      slide.setAttribute('aria-roledescription', '幻灯片');
      slide.setAttribute('aria-label', `${i + 1} / ${focus.length}：${item.title}`);

      if (item.cover) {
        const img = document.createElement('img');
        img.className = 'hero__img';
        img.src = item.cover;
        img.alt = '';
        img.loading = i === 0 ? 'eager' : 'lazy';
        img.addEventListener('error', () => img.remove());
        slide.appendChild(img);
      }
      slide.appendChild(el('div', 'hero__shade'));

      const content = el('div', 'hero__content');
      const tags = el('div', 'hero__tags');
      tags.appendChild(el('span', `hero__tag ${catClass(item.category)}`, item.category));
      if (item.pinned) tags.appendChild(el('span', 'hero__tag hero__tag--ghost', '置顶'));
      content.appendChild(tags);

      const title = el('h2', 'hero__title');
      const titleBtn = el('button', 'hero__title-btn', item.title);
      titleBtn.type = 'button';
      titleBtn.addEventListener('click', () => openArticle(item.id));
      title.appendChild(titleBtn);
      content.appendChild(title);

      if (item.summary) content.appendChild(el('p', 'hero__summary', item.summary));

      const meta = el('div', 'hero__meta');
      meta.appendChild(el('span', 'hero__date', fmtDate(item.publishedAt)));
      const read = el('button', 'hero__read', '阅读全文 →');
      read.type = 'button';
      read.addEventListener('click', () => openArticle(item.id));
      meta.appendChild(read);
      content.appendChild(meta);
      slide.appendChild(content);

      slide.addEventListener('click', (e) => {
        if (e.target.closest('button')) return;
        openArticle(item.id);
      });

      slidesEl.appendChild(slide);

      const dot = el('button', `hero__dot${i === 0 ? ' is-active' : ''}`);
      dot.type = 'button';
      dot.setAttribute('role', 'tab');
      dot.setAttribute('aria-label', `第 ${i + 1} 条：${item.title}`);
      dot.setAttribute('aria-selected', i === 0 ? 'true' : 'false');
      dot.addEventListener('click', () => {
        goToHero(i);
        startAutoplay();
      });
      dotsEl.appendChild(dot);
    });

    updateHeroView();
    startAutoplay();
  }

  /* ------------------------------------------------------------------ */
  /* 通知公告                                                            */
  /* ------------------------------------------------------------------ */

  function renderNotices() {
    const list = $('#noticeList');
    list.innerHTML = '';
    const notices = state.items.filter((n) => n.category === '通知公告');
    const shown = notices.slice(0, 5);
    const moreBtn = $('#noticesMore');
    if (moreBtn) {
      moreBtn.hidden = notices.length === 0;
      moreBtn.onclick = () => openListModal('通知公告', notices);
    }

    if (!shown.length) {
      const li = el('li', 'notice-empty', '暂无通知公告');
      list.appendChild(li);
      return;
    }

    shown.forEach((item) => {
      const li = document.createElement('li');
      const btn = el('button', 'notice-item');
      btn.type = 'button';
      btn.appendChild(el('span', 'notice-date', fmtMonthDay(item.publishedAt)));
      const titleWrap = el('span', 'notice-title-wrap');
      if (item.pinned) titleWrap.appendChild(el('span', 'pin-badge', '置顶'));
      titleWrap.appendChild(el('span', 'notice-title', item.title));
      btn.appendChild(titleWrap);
      btn.addEventListener('click', () => openArticle(item.id));
      li.appendChild(btn);
      list.appendChild(li);
    });
  }

  /* ------------------------------------------------------------------ */
  /* 师大要闻                                                            */
  /* ------------------------------------------------------------------ */

  function buildArt(item) {
    const art = el('div', `art art--${artVariant(item)}`);
    if (item.cover) {
      const img = document.createElement('img');
      img.src = item.cover;
      img.alt = '';
      img.loading = 'lazy';
      img.addEventListener('error', () => img.remove());
      art.appendChild(img);
    }
    return art;
  }

  function emptyState(title, desc) {
    const empty = el('div', 'empty-state');
    empty.appendChild(el('div', 'empty-state__icon', '📰'));
    empty.appendChild(el('p', 'empty-state__title', title));
    if (desc) empty.appendChild(el('p', 'empty-state__desc', desc));
    return empty;
  }

  function renderNews() {
    const grid = $('#newsGrid');
    grid.innerHTML = '';
    const items = state.items.filter((n) => n.category === state.tab);

    if (!items.length) {
      grid.appendChild(emptyState(`「${state.tab}」暂无内容`, '登录管理后台发布后，这里会立即显示'));
      return;
    }

    const featured = items[0];
    const rest = items.slice(1, 6);

    const feature = el('article', 'news-feature');
    feature.setAttribute('role', 'link');
    feature.tabIndex = 0;
    feature.setAttribute('aria-label', `阅读：${featured.title}`);

    const media = el('div', 'news-feature__media');
    media.appendChild(buildArt(featured));
    media.appendChild(el('span', `media-tag ${catClass(featured.category)}`, featured.category));
    if (featured.pinned) media.appendChild(el('span', 'media-pin', '置顶'));
    feature.appendChild(media);

    const body = el('div', 'news-feature__body');
    body.appendChild(el('h3', 'news-feature__title', featured.title));
    if (featured.summary) body.appendChild(el('p', 'news-feature__summary', featured.summary));
    const meta = el('div', 'news-feature__meta');
    meta.appendChild(el('span', 'news-feature__date', fmtDate(featured.publishedAt)));
    meta.appendChild(el('span', 'news-feature__read', '阅读全文 →'));
    body.appendChild(meta);
    feature.appendChild(body);

    feature.addEventListener('click', () => openArticle(featured.id));
    feature.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        openArticle(featured.id);
      }
    });
    grid.appendChild(feature);

    if (!rest.length) {
      grid.appendChild(el('div', 'news-list__empty', '本栏目暂时只有这一条内容，去管理后台再发布几条吧。'));
      return;
    }

    const list = el('div', 'news-list');
    rest.forEach((item) => {
      const btn = el('button', 'news-item');
      btn.type = 'button';
      const badge = fmtDayBadge(item.publishedAt);
      const dateBox = el('span', 'date-badge');
      dateBox.appendChild(el('span', 'date-badge__day', badge.day));
      dateBox.appendChild(el('span', 'date-badge__ym', badge.ym));
      btn.appendChild(dateBox);

      const bodyEl = el('span', 'news-item__body');
      const titleLine = el('span', 'news-item__title');
      if (item.pinned) titleLine.appendChild(el('span', 'pin-badge', '置顶'));
      titleLine.appendChild(document.createTextNode(item.title));
      bodyEl.appendChild(titleLine);
      if (item.summary) bodyEl.appendChild(el('span', 'news-item__summary', item.summary));
      btn.appendChild(bodyEl);

      btn.addEventListener('click', () => openArticle(item.id));
      list.appendChild(btn);
    });
    grid.appendChild(list);
  }

  /* ------------------------------------------------------------------ */
  /* 新闻详情                                                            */
  /* ------------------------------------------------------------------ */

  async function openArticle(id) {
    const modal = $('#newsModal');
    const scroll = $('#articleScroll');
    openModal(modal);
    scroll.innerHTML = '';
    scroll.appendChild(el('div', 'article__loading', '正在加载正文…'));
    const reqId = ++state.detailReq;
    try {
      const data = await Store.getNews(id);
      if (reqId !== state.detailReq) return;
      renderArticle(data.item, scroll);
    } catch (err) {
      if (reqId !== state.detailReq) return;
      scroll.innerHTML = '';
      scroll.appendChild(el('div', 'article__loading', `加载失败：${err.message}`));
    }
  }

  function renderArticle(item, container) {
    container.innerHTML = '';

    const tags = el('div', 'article__tags');
    tags.appendChild(el('span', `article-tag ${catClass(item.category)}`, item.category));
    if (item.pinned) tags.appendChild(el('span', 'pin-badge', '置顶'));
    container.appendChild(tags);

    const title = el('h1', 'article-title', item.title);
    title.id = 'articleTitle';
    container.appendChild(title);

    const meta = el('div', 'article-meta');
    meta.appendChild(el('span', '', fmtDateCN(item.publishedAt)));
    meta.appendChild(el('span', '', '师大主页 Demo · 示例内容'));
    container.appendChild(meta);

    if (item.cover) {
      const cover = document.createElement('img');
      cover.className = 'article-cover';
      cover.src = item.cover;
      cover.alt = '';
      cover.addEventListener('error', () => cover.remove());
      container.appendChild(cover);
    }

    const body = el('div', 'article-body');
    const paragraphs = String(item.content || '')
      .split(/\n\s*\n/)
      .map((p) => p.trim())
      .filter(Boolean);
    if (!paragraphs.length) paragraphs.push('暂无正文内容。');
    paragraphs.forEach((p) => body.appendChild(el('p', '', p)));
    container.appendChild(body);

    const back = el('div', 'article__back');
    const btn = el('button', 'btn-ghost', '← 返回首页');
    btn.type = 'button';
    btn.addEventListener('click', () => closeModal($('#newsModal')));
    back.appendChild(btn);
    container.appendChild(back);

    $('#articleScroll').scrollTop = 0;
  }

  /* ------------------------------------------------------------------ */
  /* 列表弹窗（搜索结果 / 全部通知）                                     */
  /* ------------------------------------------------------------------ */

  function openListModal(title, items, hint) {
    const modal = $('#listModal');
    const content = $('#listContent');
    content.innerHTML = '';
    const heading = el('h2', 'modal-title', title);
    heading.id = 'listTitle';
    content.appendChild(heading);
    content.appendChild(el('p', 'modal-sub', hint || `共 ${items.length} 条`));

    if (!items.length) {
      content.appendChild(emptyState('没有找到相关内容', '换个关键词试试，或去管理后台发布一条新内容'));
    } else {
      const ul = el('ul', 'result-list');
      items.forEach((item) => {
        const li = document.createElement('li');
        const btn = el('button', 'result-item');
        btn.type = 'button';
        const titleWrap = el('span', 'result-item__title');
        if (item.pinned) titleWrap.appendChild(el('span', 'pin-badge', '置顶'));
        titleWrap.appendChild(document.createTextNode(item.title));
        btn.appendChild(titleWrap);
        btn.appendChild(el('span', 'result-item__meta', `${fmtDate(item.publishedAt)} · ${item.category}`));
        btn.addEventListener('click', () => openArticle(item.id));
        li.appendChild(btn);
        ul.appendChild(li);
      });
      content.appendChild(ul);
    }
    openModal(modal);
    const closeBtn = $('.modal__close', modal);
    if (closeBtn) setTimeout(() => closeBtn.focus(), 40);
  }

  function doSearch(raw) {
    const q = String(raw || '').trim();
    if (!q) {
      showToast('请输入要搜索的关键词');
      const input = $('#searchInput');
      if (input) input.focus();
      return;
    }
    const needle = q.toLowerCase();
    const matches = state.items.filter((n) =>
      [n.title, n.summary || '', n.category].join(' ').toLowerCase().includes(needle)
    );
    openListModal(`搜索“${q}”`, matches, matches.length ? `共找到 ${matches.length} 条相关内容` : '没有找到相关内容');
  }

  /* ------------------------------------------------------------------ */
  /* 初始化                                                              */
  /* ------------------------------------------------------------------ */

  function bindEvents() {
    const searchForm = $('#searchForm');
    searchForm.addEventListener('submit', (e) => {
      e.preventDefault();
      doSearch($('#searchInput').value);
    });

    $$('.news-tab').forEach((tab) => {
      tab.addEventListener('click', () => {
        const cat = tab.getAttribute('data-category');
        if (!cat || cat === state.tab) return;
        state.tab = cat;
        $$('.news-tab').forEach((t) => {
          const active = t === tab;
          t.classList.toggle('is-active', active);
          t.setAttribute('aria-selected', active ? 'true' : 'false');
        });
        renderNews();
      });
    });

    const carousel = $('#heroCarousel');
    $('#heroPrev').addEventListener('click', () => {
      goToHero(state.heroIndex - 1);
      startAutoplay();
    });
    $('#heroNext').addEventListener('click', () => {
      goToHero(state.heroIndex + 1);
      startAutoplay();
    });
    carousel.addEventListener('mouseenter', stopAutoplay);
    carousel.addEventListener('mouseleave', startAutoplay);

    document.addEventListener('click', (e) => {
      const closeBtn = e.target.closest('[data-close-modal]');
      if (closeBtn) {
        const modal = closeBtn.closest('.modal');
        closeModal(modal);
        return;
      }
      const demo = e.target.closest('[data-demo]');
      if (demo) {
        e.preventDefault();
        showToast('这是演示占位入口，本 Demo 重点展示主页新闻与后台管理');
      }
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        visibleModals().forEach((m) => closeModal(m));
      }
    });

    document.addEventListener('visibilitychange', () => {
      if (document.hidden) stopAutoplay();
      else startAutoplay();
    });
  }

  async function loadData() {
    const mode = await Store.detectMode();
    updateModeChip(mode);
    try {
      const data = await Store.listPublished({ limit: 100 });
      state.items = Array.isArray(data.items) ? data.items : [];
      renderHero();
      renderNotices();
      renderNews();
    } catch (err) {
      const slidesEl = $('#heroSlides');
      slidesEl.innerHTML = '';
      const ph = el('div', 'hero__placeholder');
      ph.appendChild(el('div', 'hero__placeholder-title', '内容加载失败'));
      ph.appendChild(el('p', '', err.message || '请稍后刷新重试'));
      slidesEl.appendChild(ph);
      const grid = $('#newsGrid');
      grid.innerHTML = '';
      grid.appendChild(emptyState('内容加载失败', err.message || '请稍后刷新重试'));
      showToast(err.message || '内容加载失败', 'error');
    }
  }

  bindEvents();
  loadData();
})();
