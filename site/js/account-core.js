(() => {
  'use strict';

  /* ============================================================
     全站账号 · 公共层
     登录、注册、邮箱验证、修改密码、退出：account-auth.js
     会话读写与本地状态：account-session.js
     我的账户（资料/头像/导出数据）：account-profile.js
     账户安全（修改密码/更换邮箱/注销账号）：account-security.js
     事件绑定与启动：account.js

     会话与知天气共用 weather-app:session，天气页只静默读取。
     本文件只提供元素引用、共享状态、头像与会话存储、折叠面板工厂，
     不直接操作业务面板；其他模块通过 window.AccountCenter 读取。
     ============================================================ */

  // 默认头像池：用户只能从中选择，key 与后端 server/lib/validation.mjs 的 AVATAR_PRESETS 保持一致。
  // 如需扩展头像，同时给这里和后端白名单加上同一 key 即可（有测试断言两边一致）。
  const AVATAR_POOL = [
    { key: 'fish', emoji: '🐟', label: '小鱼' },
    { key: 'cat', emoji: '🐱', label: '小猫' },
    { key: 'dog', emoji: '🐶', label: '小狗' },
    { key: 'panda', emoji: '🐼', label: '熊猫' },
    { key: 'fox', emoji: '🦊', label: '狐狸' },
    { key: 'frog', emoji: '🐸', label: '青蛙' },
    { key: 'owl', emoji: '🦉', label: '猫头鹰' },
    { key: 'rabbit', emoji: '🐰', label: '兔子' },
    { key: 'bear', emoji: '🐻', label: '小熊' },
    { key: 'penguin', emoji: '🐧', label: '企鹅' },
    { key: 'whale', emoji: '🐳', label: '鲸鱼' },
    { key: 'dino', emoji: '🦖', label: '恐龙' },
  ];
  const MAX_DISPLAY_NAME_LENGTH = 30;
  const SensitiveWords = window.SensitiveWords || null;

  const $ = (selector) => document.querySelector(selector);

  const els = {
    accountBtn: $('#account-btn'),
    accountLabel: $('#account-label'),
    accountChipAvatar: $('#account-chip-avatar'),
    accountChipEmoji: $('#account-chip-emoji'),
    accountGuestIcon: $('.account-guest-icon'),
    authDialog: $('#auth-dialog'),
    authClose: $('#auth-close'),
    authGuestView: $('#auth-guest-view'),
    authUserView: $('#auth-user-view'),
    authTitle: $('#auth-title'),
    authTabLogin: $('#auth-tab-login'),
    authTabRegister: $('#auth-tab-register'),
    authForm: $('#auth-form'),
    authFormView: $('#auth-form-view'),
    authEmail: $('#auth-email'),
    authPassword: $('#auth-password'),
    authPasswordHint: $('#auth-password-hint'),
    authConfirmField: $('#auth-confirm-field'),
    authConfirm: $('#auth-confirm'),
    authRememberField: $('#auth-remember-field'),
    authRemember: $('#auth-remember'),
    authForgot: $('#auth-forgot'),
    authError: $('#auth-error'),
    authSubmit: $('#auth-submit'),
    authVerifyView: $('#auth-verify-view'),
    authVerifyEmail: $('#auth-verify-email'),
    authVerifyMessage: $('#auth-verify-message'),
    authResend: $('#auth-resend'),
    authBackLogin: $('#auth-back-login'),
    authResetView: $('#auth-reset-view'),
    authResetForm: $('#auth-reset-form'),
    authResetEmail: $('#auth-reset-email'),
    authResetMessage: $('#auth-reset-message'),
    authResetError: $('#auth-reset-error'),
    authResetSubmit: $('#auth-reset-submit'),
    authResetBack: $('#auth-reset-back'),
    authUserEmail: $('#auth-user-email'),
    authUserName: $('#auth-user-name'),
    accountAvatar: $('#account-avatar'),
    accountAvatarEmoji: $('#account-avatar-emoji'),
    authLogout: $('#auth-logout'),
    profileToggle: $('#profile-toggle'),
    profileForm: $('#profile-form'),
    profileDisplayName: $('#profile-display-name'),
    avatarPresets: $('#avatar-presets'),
    profileAvatarClear: $('#profile-avatar-clear'),
    profileError: $('#profile-error'),
    profileSubmit: $('#profile-submit'),
    profileCancel: $('#profile-cancel'),
    emailToggle: $('#email-toggle'),
    emailForm: $('#email-form'),
    emailNew: $('#email-new'),
    emailCurrentPassword: $('#email-current-password'),
    emailMessage: $('#email-message'),
    emailError: $('#email-error'),
    emailSubmit: $('#email-submit'),
    emailCancel: $('#email-cancel'),
    exportData: $('#export-data'),
    exportError: $('#export-error'),
    deleteToggle: $('#delete-toggle'),
    deleteForm: $('#delete-form'),
    deletePassword: $('#delete-password'),
    deleteConfirm: $('#delete-confirm'),
    deleteError: $('#delete-error'),
    deleteSubmit: $('#delete-submit'),
    deleteCancel: $('#delete-cancel'),
    authPasswordToggle: $('#auth-password-toggle'),
    authPasswordForm: $('#auth-password-form'),
    authCurrentPassword: $('#auth-current-password'),
    authNewPassword: $('#auth-new-password'),
    authNewPasswordConfirm: $('#auth-new-password-confirm'),
    authPasswordError: $('#auth-password-error'),
    authPasswordSubmit: $('#auth-password-submit'),
    authPasswordCancel: $('#auth-password-cancel'),
    toast: $('#toast'),
  };

  const WeatherApi = window.WeatherApi || null;

  // 各模块共享的账号状态（所有模块读写同一个对象）。
  const state = {
    user: null,
    token: null,
    remember: true,
    authMode: 'login',
    authPending: false,
    pendingVerificationEmail: null,
    resendCooldownUntil: 0,
    resetCooldownUntil: 0,
    passwordPending: false,
    profilePending: false,
    emailPending: false,
    deletePending: false,
    exportPending: false,
    pendingAvatar: null,
  };

  function readStoredSession() {
    return WeatherApi ? WeatherApi.readSession() : { session: null, remember: true };
  }

  function writeStoredSession(value, remember) {
    if (WeatherApi) WeatherApi.writeSession(value, remember);
  }

  function removeStoredSession() {
    if (WeatherApi) WeatherApi.removeSession();
  }

  function showToast(message) {
    WeatherApi.showToast(els.toast, message, 3000);
  }

  function isValidEmailClient(value) {
    return WeatherApi.isValidEmail(value);
  }

  function isStrongPasswordClient(value) {
    return WeatherApi.isStrongPassword(value);
  }

  function avatarPoolItem(key) {
    return AVATAR_POOL.find((item) => item.key === key) || null;
  }

  function fallbackAvatarEmoji(user) {
    const name = user && typeof user.displayName === 'string' ? user.displayName.trim() : '';
    const first = Array.from(name)[0];
    return first || '🎮';
  }

  // 弹窗与右上角共用一套默认头像渲染：预设 emoji，未选头像时取昵称首字。
  const avatarTargets = [els.accountAvatarEmoji, els.accountChipEmoji];

  function avatarEmoji(user) {
    const avatar = user && typeof user.avatarUrl === 'string' ? user.avatarUrl.trim() : '';
    if (avatar.startsWith('preset:')) {
      const item = avatarPoolItem(avatar.slice('preset:'.length));
      if (item) return item.emoji;
    }
    return fallbackAvatarEmoji(user);
  }

  function renderAvatars(user) {
    const emoji = avatarEmoji(user);
    avatarTargets.forEach((target) => {
      target.textContent = emoji;
    });
  }

  function updateAuthUi() {
    const configured = Boolean(WeatherApi && WeatherApi.isConfigured);
    els.accountBtn.hidden = !configured;

    if (!configured) {
      els.authGuestView.hidden = false;
      els.authUserView.hidden = true;
      return;
    }

    const loggedIn = Boolean(state.user);
    const displayName = loggedIn && typeof state.user.displayName === 'string'
      ? state.user.displayName.trim()
      : '';
    els.accountLabel.textContent = loggedIn ? (displayName || '账户') : '登录';
    els.accountBtn.title = loggedIn
      ? `已登录：${displayName || state.user.email || ''}`
      : '登录 / 注册';
    els.accountBtn.setAttribute('aria-label', loggedIn ? `打开账户：${displayName || '我的账户'}` : '登录或注册');
    els.accountBtn.classList.toggle('is-logged-in', loggedIn);
    els.accountChipAvatar.hidden = !loggedIn;
    els.accountGuestIcon.hidden = loggedIn;
    els.authGuestView.hidden = loggedIn;
    els.authUserView.hidden = !loggedIn;

    if (loggedIn) {
      els.authUserEmail.textContent = state.user.email || displayName || '';
      els.authUserName.textContent = displayName || '我的账户';
    }
    renderAvatars(loggedIn ? state.user : null);
    window.dispatchEvent(new CustomEvent('auth:changed', { detail: { loggedIn } }));
  }

  // 折叠面板注册表：资料 / 邮箱 / 密码 / 注销四个面板互斥打开，弹窗关闭时一起收起。
  const panels = new Map();
  function registerPanel(name, api) {
    panels.set(name, api);
  }
  function closePanels(except = []) {
    panels.forEach((api, name) => {
      if (!except.includes(name)) api.hide();
    });
  }

  // 资料 / 邮箱 / 密码 / 注销四个折叠面板共用同一套：错误提示、忙碌态、展示隐藏与互斥打开。
  function createPanel({
    form, toggle, error, submit, fields, stateKey,
    idleLabel, busyLabel, toggleLabel, expandedLabel = '收起',
    prepare, focusEl, onClose,
  }) {
    function showError(message) {
      error.textContent = message;
      error.hidden = false;
    }
    function hideError() {
      error.hidden = true;
      error.textContent = '';
    }
    function setBusy(busy) {
      state[stateKey] = busy;
      [submit, toggle, ...fields].forEach((el) => { el.disabled = busy; });
      submit.textContent = busy ? busyLabel : idleLabel;
    }
    function hide() {
      form.reset();
      form.hidden = true;
      toggle.setAttribute('aria-expanded', 'false');
      toggle.textContent = toggleLabel;
      hideError();
      if (onClose) onClose();
    }
    function open() {
      hideError();
      if (prepare) prepare();
      form.hidden = false;
      toggle.setAttribute('aria-expanded', 'true');
      toggle.textContent = expandedLabel;
      focusEl.focus();
    }
    function toggleOpen() {
      if (state[stateKey]) return;
      if (form.hidden) open();
      else {
        hide();
        toggle.focus();
      }
    }
    return { showError, hideError, setBusy, hide, open, toggle: toggleOpen };
  }

  window.AccountCenter = {
    els,
    state,
    WeatherApi,
    SensitiveWords,
    AVATAR_POOL,
    MAX_DISPLAY_NAME_LENGTH,
    createPanel,
    registerPanel,
    closePanels,
    readStoredSession,
    writeStoredSession,
    removeStoredSession,
    showToast,
    isValidEmailClient,
    isStrongPasswordClient,
    avatarPoolItem,
    avatarEmoji,
    renderAvatars,
    updateAuthUi,
  };
})();
