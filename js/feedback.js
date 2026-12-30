/* ============================================================
   首页意见箱：登录后才能提交，意见由后端通过邮件发送到站长邮箱
   登录态与账号弹窗共用 weather-app:session 与 auth:changed 事件
   ============================================================ */

(() => {
  'use strict';

  const SESSION_KEY = 'weather-app:session';
  const MAX_LENGTH = 600;
  const $ = (selector) => document.querySelector(selector);

  const dialog = $('#feedback-dialog');
  const openBtn = $('#feedback-open');
  if (!dialog || !openBtn) return;

  const els = {
    close: $('#fb-close'),
    error: $('#fb-error'),
    guest: $('#fb-guest'),
    guestText: $('#fb-guest-text'),
    login: $('#fb-login'),
    form: $('#fb-form'),
    who: $('#fb-who'),
    category: $('#fb-category'),
    content: $('#fb-content'),
    count: $('#fb-count'),
    submit: $('#fb-submit'),
    done: $('#fb-done'),
    again: $('#fb-again'),
    doneClose: $('#fb-done-close'),
  };
  const authDialog = $('#auth-dialog');
  const accountBtn = $('#account-btn');
  const WeatherApi = window.WeatherApi || null;
  const configured = Boolean(WeatherApi && WeatherApi.isConfigured);

  let loggedIn = false;
  let reopenAfterLogin = false;
  let pending = false;

  function readSession() {
    for (const store of [localStorage, sessionStorage]) {
      try {
        const raw = store.getItem(SESSION_KEY);
        if (!raw) continue;
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed.token === 'string' && parsed.token) {
          return { token: parsed.token, user: parsed.user || null };
        }
      } catch (error) {
        /* 忽略损坏的本地缓存 */
      }
    }
    return null;
  }

  function displayNameOf(user) {
    if (!user) return '已登录用户';
    const name = typeof user.displayName === 'string' ? user.displayName.trim() : '';
    return name || user.email || '已登录用户';
  }

  function showError(message) {
    els.error.textContent = message;
    els.error.hidden = false;
  }

  function hideError() {
    els.error.hidden = true;
    els.error.textContent = '';
  }

  function setView(view) {
    els.guest.hidden = view !== 'guest';
    els.form.hidden = view !== 'form';
    els.done.hidden = view !== 'done';
  }

  function updateCount() {
    const length = els.content.value.length;
    els.count.textContent = `${length} / ${MAX_LENGTH}`;
    els.count.classList.toggle('is-near', length >= MAX_LENGTH - 40);
  }

  function setBusy(busy) {
    pending = busy;
    els.submit.disabled = busy;
    els.submit.textContent = busy ? '发送中…' : '发送给站长';
  }

  function render(user) {
    const session = readSession();
    const authed = loggedIn && session && session.token;
    hideError();
    if (!authed) {
      setView('guest');
      els.guestText.textContent = configured
        ? '登录后才能投递意见，这样站长能知道是谁提的建议。'
        : '意见箱暂时无法投递：云端服务尚未配置。';
      els.login.hidden = !configured;
      return;
    }
    els.who.textContent = displayNameOf(user || session.user);
    updateCount();
    setView('form');
  }

  function openDialog() {
    const session = readSession();
    loggedIn = Boolean(session && session.token);
    render();
    if (!dialog.open) dialog.showModal();
    if (loggedIn && configured) {
      WeatherApi.me(session.token)
        .then((result) => {
          if (result && result.user && dialog.open && !els.form.hidden) {
            els.who.textContent = displayNameOf(result.user);
          }
        })
        .catch((error) => {
          if (error && error.status === 401) {
            loggedIn = false;
            if (dialog.open) {
              render();
              showError('登录状态已失效，请重新登录后再投递。');
            }
          }
        });
    }
  }

  openBtn.addEventListener('click', openDialog);
  els.close.addEventListener('click', () => dialog.close());
  els.doneClose.addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) dialog.close();
  });

  els.login.addEventListener('click', () => {
    if (!configured) return;
    reopenAfterLogin = true;
    dialog.close();
    if (accountBtn && !accountBtn.hidden) accountBtn.click();
    else reopenAfterLogin = false;
  });

  if (authDialog) {
    authDialog.addEventListener('close', () => {
      // 用户没登录就关掉登录窗时，取消“登录后自动回到意见箱”
      if (!readSession()) reopenAfterLogin = false;
    });
  }

  window.addEventListener('auth:changed', (event) => {
    const next = Boolean(event.detail && event.detail.loggedIn);
    const was = loggedIn;
    loggedIn = next;
    if (next && reopenAfterLogin) {
      reopenAfterLogin = false;
      // 等登录弹窗关闭后再打开意见箱，避免两个模态框叠在一起
      setTimeout(() => {
        if (!dialog.open) openDialog();
      }, 0);
      return;
    }
    if (!next) {
      // 登录弹窗打开时会再广播一次“未登录”，这里不清 reopenAfterLogin，
      // 由登录弹窗关闭时是否已写入会话决定是否取消自动回到意见箱
      if (dialog.open && els.done.hidden) render();
      return;
    }
    if (dialog.open && !els.form.hidden && !was) render();
    else if (dialog.open && !els.form.hidden) els.who.textContent = displayNameOf((readSession() || {}).user);
  });

  els.content.addEventListener('input', updateCount);

  els.again.addEventListener('click', () => {
    hideError();
    els.form.reset();
    updateCount();
    setView('form');
    els.content.focus();
  });

  els.form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (pending) return;
    const session = readSession();
    if (!loggedIn || !session || !session.token) {
      render();
      return;
    }
    const content = els.content.value.trim();
    if (!content) {
      showError('请先写下你的意见内容。');
      els.content.focus();
      return;
    }
    if (content.length > MAX_LENGTH) {
      showError(`意见内容不能超过 ${MAX_LENGTH} 字。`);
      els.content.focus();
      return;
    }
    hideError();
    setBusy(true);
    try {
      await WeatherApi.submitFeedback(session.token, {
        category: els.category.value,
        content,
      });
      els.form.reset();
      updateCount();
      setView('done');
    } catch (error) {
      if (error && error.status === 401) {
        loggedIn = false;
        render();
        showError('登录状态已失效，请重新登录后再投递。');
      } else {
        showError((error && error.message) || '发送失败，请稍后再试。');
      }
    } finally {
      setBusy(false);
    }
  });

  const initial = readSession();
  loggedIn = Boolean(initial && initial.token);
  updateCount();
})();
