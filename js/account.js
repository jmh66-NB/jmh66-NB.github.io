(() => {
  'use strict';

  /* ============================================================
     全站账号：登录、注册、邮箱验证、修改密码、退出
     会话与知天气共用 weather-app:session，天气页只静默读取
     ============================================================ */

  const $ = (selector) => document.querySelector(selector);
  const STORAGE_KEYS = {
    session: 'weather-app:session',
  };

  const els = {
    accountBtn: $('#account-btn'),
    accountLabel: $('#account-label'),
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
    authError: $('#auth-error'),
    authSubmit: $('#auth-submit'),
    authVerifyView: $('#auth-verify-view'),
    authVerifyEmail: $('#auth-verify-email'),
    authVerifyMessage: $('#auth-verify-message'),
    authResend: $('#auth-resend'),
    authBackLogin: $('#auth-back-login'),
    authUserEmail: $('#auth-user-email'),
    authLogout: $('#auth-logout'),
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

  const state = {
    user: null,
    token: null,
    authMode: 'login',
    authPending: false,
    pendingVerificationEmail: null,
    resendCooldownUntil: 0,
    passwordPending: false,
  };

  let toastTimer = null;
  let resendCooldownTimer = null;
  let resendPending = false;

  function loadStorage(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw == null ? fallback : JSON.parse(raw);
    } catch (error) {
      return fallback;
    }
  }

  function saveStorage(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch (error) {
      // 隐私模式或存储空间不足时静默失败
    }
  }

  function showToast(message) {
    els.toast.textContent = message;
    els.toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      els.toast.classList.remove('show');
    }, 3000);
  }

  function isValidEmailClient(value) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
  }

  function isStrongPasswordClient(value) {
    return (
      typeof value === 'string' &&
      value.length >= 8 &&
      value.length <= 128 &&
      /[A-Za-z]/.test(value) &&
      /[0-9]/.test(value)
    );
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
    els.accountLabel.textContent = loggedIn ? '账户' : '登录';
    els.accountBtn.title = loggedIn
      ? `已登录：${state.user.email || state.user.displayName || ''}`
      : '登录 / 注册';
    els.accountBtn.setAttribute('aria-label', loggedIn ? '打开账户' : '登录或注册');
    els.accountBtn.classList.toggle('is-logged-in', loggedIn);
    els.authGuestView.hidden = loggedIn;
    els.authUserView.hidden = !loggedIn;

    if (loggedIn) {
      els.authUserEmail.textContent = state.user.email || state.user.displayName || '';
    }
  }

  function showAuthError(message) {
    els.authError.textContent = message;
    els.authError.hidden = false;
  }

  function hideAuthError() {
    els.authError.hidden = true;
    els.authError.textContent = '';
  }

  function setAuthBusy(busy) {
    els.authSubmit.disabled = busy;
    els.authLogout.disabled = busy;
    els.authSubmit.textContent = busy
      ? '请稍候…'
      : (state.authMode === 'register' ? '注册' : '登录');
  }

  function setAuthMode(mode) {
    state.authMode = mode === 'register' ? 'register' : 'login';
    const register = state.authMode === 'register';

    els.authTitle.textContent = register ? '注册小项目基地' : '登录小项目基地';
    els.authTabLogin.classList.toggle('is-active', !register);
    els.authTabRegister.classList.toggle('is-active', register);
    els.authTabLogin.setAttribute('aria-selected', String(!register));
    els.authTabRegister.setAttribute('aria-selected', String(register));
    els.authConfirmField.hidden = !register;
    els.authConfirm.required = register;
    els.authPasswordHint.hidden = !register;
    els.authPassword.placeholder = register ? '8–128 位，含字母和数字' : '输入密码';
    els.authPassword.autocomplete = register ? 'new-password' : 'current-password';

    if (!state.authPending) {
      els.authSubmit.textContent = register ? '注册' : '登录';
    }
    hideAuthError();
  }

  function updateResendButton() {
    const remaining = Math.max(0, Math.ceil((state.resendCooldownUntil - Date.now()) / 1000));
    if (resendPending) {
      els.authResend.disabled = true;
      els.authResend.textContent = '发送中…';
      return;
    }
    if (remaining > 0) {
      els.authResend.disabled = true;
      els.authResend.textContent = `已发送，${remaining} 秒后可重发`;
      return;
    }
    els.authResend.disabled = !state.pendingVerificationEmail;
    els.authResend.textContent = '重新发送验证邮件';
  }

  function stopResendCooldownTimer() {
    if (resendCooldownTimer) {
      clearInterval(resendCooldownTimer);
      resendCooldownTimer = null;
    }
  }

  function resetResendCooldown() {
    stopResendCooldownTimer();
    state.resendCooldownUntil = 0;
  }

  function startResendCooldown() {
    state.resendCooldownUntil = Date.now() + 60 * 1000;
    stopResendCooldownTimer();
    updateResendButton();
    resendCooldownTimer = setInterval(() => {
      updateResendButton();
      if (Date.now() >= state.resendCooldownUntil) {
        stopResendCooldownTimer();
        updateResendButton();
      }
    }, 1000);
  }

  function showVerifyMessage(message) {
    els.authVerifyMessage.textContent = message || '';
    els.authVerifyMessage.hidden = !message;
  }

  function showVerifyView(email, message) {
    if (state.pendingVerificationEmail !== email) {
      resetResendCooldown();
    }
    state.pendingVerificationEmail = email;
    els.authPassword.value = '';
    els.authConfirm.value = '';
    hideAuthError();
    els.authFormView.hidden = true;
    els.authVerifyView.hidden = false;
    els.authVerifyEmail.textContent = email;
    showVerifyMessage(message);
    updateResendButton();
  }

  function showAuthFormView() {
    state.pendingVerificationEmail = null;
    resetResendCooldown();
    els.authVerifyView.hidden = true;
    els.authFormView.hidden = false;
    showVerifyMessage('');
    updateResendButton();
  }

  function showPasswordError(message) {
    els.authPasswordError.textContent = message;
    els.authPasswordError.hidden = false;
  }

  function hidePasswordError() {
    els.authPasswordError.hidden = true;
    els.authPasswordError.textContent = '';
  }

  function setPasswordBusy(busy) {
    state.passwordPending = busy;
    els.authPasswordSubmit.disabled = busy;
    els.authPasswordToggle.disabled = busy;
    els.authCurrentPassword.disabled = busy;
    els.authNewPassword.disabled = busy;
    els.authNewPasswordConfirm.disabled = busy;
    els.authPasswordSubmit.textContent = busy ? '保存中…' : '保存新密码';
  }

  function hidePasswordForm() {
    els.authPasswordForm.reset();
    els.authPasswordForm.hidden = true;
    els.authPasswordToggle.setAttribute('aria-expanded', 'false');
    els.authPasswordToggle.textContent = '修改密码';
    hidePasswordError();
  }

  function resetAuthForm() {
    els.authForm.reset();
    showAuthFormView();
    hidePasswordForm();
    setAuthMode('login');
  }

  function openAuthDialog() {
    if (!WeatherApi || !WeatherApi.isConfigured) return;

    updateAuthUi();
    if (!state.user) resetAuthForm();
    else hidePasswordForm();

    if (typeof els.authDialog.showModal === 'function') {
      els.authDialog.showModal();
    } else {
      els.authDialog.setAttribute('open', '');
    }

    if (state.user) {
      els.authLogout.focus();
    } else {
      els.authEmail.focus();
    }
  }

  function closeAuthDialog() {
    hidePasswordForm();
    if (els.authDialog.open) {
      els.authDialog.close();
    }
  }

  function applySession(result) {
    state.token = result.token;
    state.user = result.user;
    saveStorage(STORAGE_KEYS.session, { token: result.token, user: result.user });
  }

  function clearSessionState() {
    const userId = state.user && state.user.id;
    state.user = null;
    state.token = null;

    try {
      localStorage.removeItem(STORAGE_KEYS.session);
      if (userId) {
        // 与旧的天气页退出逻辑保持一致：清掉该账号的天气用户缓存，保留游客收藏/历史
        localStorage.removeItem(`weather-app:user:${userId}:favorites`);
        localStorage.removeItem(`weather-app:user:${userId}:history`);
      }
    } catch (error) {
      // 忽略本地存储异常
    }

    updateAuthUi();
  }

  function handleAuthExpired() {
    const hadUser = Boolean(state.user || state.token);
    clearSessionState();
    if (hadUser) {
      showToast('登录已过期，请重新登录');
    }
  }

  function handleAuthSuccess(result) {
    applySession(result);
    updateAuthUi();
    resetAuthForm();
    closeAuthDialog();
    showToast('登录成功');
  }

  async function handleAuthSubmit(event) {
    event.preventDefault();
    if (state.authPending) return;
    hideAuthError();

    const email = els.authEmail.value.trim();
    const password = els.authPassword.value;
    const register = state.authMode === 'register';

    if (!isValidEmailClient(email)) {
      showAuthError('请输入有效的邮箱地址');
      els.authEmail.focus();
      return;
    }
    if (register && !isStrongPasswordClient(password)) {
      showAuthError('密码需为 8–128 位，且至少包含一个字母和一个数字');
      els.authPassword.focus();
      return;
    }
    if (!register && password.length === 0) {
      showAuthError('请输入密码');
      els.authPassword.focus();
      return;
    }
    if (register && els.authConfirm.value !== password) {
      showAuthError('两次输入的密码不一致');
      els.authConfirm.focus();
      return;
    }
    if (!WeatherApi || !WeatherApi.isConfigured) {
      showAuthError('云端服务尚未配置，请稍后再试');
      return;
    }

    state.authPending = true;
    setAuthBusy(true);

    try {
      const result = register
        ? await WeatherApi.register(email, password)
        : await WeatherApi.login(email, password);
      if (result && result.verificationRequired) {
        showVerifyView(email, '验证邮件已发送，请查收（也请看看垃圾邮件箱）。');
        return;
      }
      if (!result || !result.token || !result.user) {
        throw new Error('服务器返回的登录信息不完整，请刷新页面后重试');
      }
      handleAuthSuccess(result);
    } catch (error) {
      if (error && error.code === 'EMAIL_NOT_VERIFIED') {
        showVerifyView(email, '这个邮箱还没有完成验证，请查收验证邮件，或点击下方重新发送。');
        return;
      }
      if (register && error && error.code === 'EMAIL_SEND_FAILED') {
        showVerifyView(email, error.message || '账号已创建，但验证邮件发送失败，请点击重新发送。');
        return;
      }
      showAuthError(error && error.message ? error.message : '操作失败，请稍后重试');
    } finally {
      state.authPending = false;
      setAuthBusy(false);
    }
  }

  async function handleResendVerification() {
    if (resendPending || state.authPending) return;
    if (!state.pendingVerificationEmail) return;
    if (state.resendCooldownUntil > Date.now()) return;
    if (!WeatherApi || !WeatherApi.isConfigured) {
      showVerifyMessage('云端服务尚未配置，请稍后再试');
      return;
    }

    const email = state.pendingVerificationEmail;
    resendPending = true;
    updateResendButton();
    showVerifyMessage('');
    try {
      const result = await WeatherApi.resendVerification(email);
      showVerifyMessage(
        result && result.message
          ? result.message
          : '如果该邮箱尚未验证，我们已发送验证邮件，请查收'
      );
      startResendCooldown();
    } catch (error) {
      showVerifyMessage(error && error.message ? error.message : '发送失败，请稍后重试');
    } finally {
      resendPending = false;
      updateResendButton();
    }
  }

  function handleBackToLogin() {
    showAuthFormView();
    setAuthMode('login');
    hideAuthError();
    els.authEmail.focus();
  }

  function handleTogglePasswordForm() {
    if (state.passwordPending) return;
    if (els.authPasswordForm.hidden) {
      hidePasswordError();
      els.authPasswordForm.hidden = false;
      els.authPasswordToggle.setAttribute('aria-expanded', 'true');
      els.authPasswordToggle.textContent = '收起修改密码';
      els.authCurrentPassword.focus();
    } else {
      hidePasswordForm();
      els.authPasswordToggle.focus();
    }
  }

  async function handlePasswordSubmit(event) {
    event.preventDefault();
    if (state.passwordPending) return;
    hidePasswordError();

    const currentPassword = els.authCurrentPassword.value;
    const newPassword = els.authNewPassword.value;
    const confirmPassword = els.authNewPasswordConfirm.value;

    if (!currentPassword) {
      showPasswordError('请输入当前密码');
      els.authCurrentPassword.focus();
      return;
    }
    if (!isStrongPasswordClient(newPassword)) {
      showPasswordError('新密码需为 8–128 位，且至少包含一个字母和一个数字');
      els.authNewPassword.focus();
      return;
    }
    if (newPassword !== confirmPassword) {
      showPasswordError('两次输入的新密码不一致');
      els.authNewPasswordConfirm.focus();
      return;
    }
    if (newPassword === currentPassword) {
      showPasswordError('新密码不能与当前密码相同');
      els.authNewPassword.focus();
      return;
    }
    if (!WeatherApi || !WeatherApi.isConfigured || !state.token) {
      handleAuthExpired();
      return;
    }

    setPasswordBusy(true);
    try {
      await WeatherApi.changePassword(state.token, currentPassword, newPassword);
      hidePasswordForm();
      showToast('密码已修改，其他设备已退出登录');
    } catch (error) {
      if (error && error.status === 401) {
        handleAuthExpired();
        return;
      }
      showPasswordError(error && error.message ? error.message : '修改密码失败，请稍后重试');
    } finally {
      setPasswordBusy(false);
    }
  }

  async function handleLogout() {
    if (state.authPending) return;
    const token = state.token;

    state.authPending = true;
    setAuthBusy(true);
    try {
      if (token && WeatherApi && WeatherApi.isConfigured) {
        try {
          await WeatherApi.logout(token);
        } catch (error) {
          // 网络异常也继续本地退出
        }
      }
      clearSessionState();
      resetAuthForm();
      closeAuthDialog();
      showToast('已退出登录');
    } finally {
      state.authPending = false;
      setAuthBusy(false);
    }
  }

  async function restoreSession() {
    if (!WeatherApi || !WeatherApi.isConfigured) {
      updateAuthUi();
      return;
    }

    const session = loadStorage(STORAGE_KEYS.session, null);
    if (
      !session ||
      typeof session !== 'object' ||
      typeof session.token !== 'string' ||
      !session.user ||
      typeof session.user !== 'object' ||
      session.user.id == null
    ) {
      updateAuthUi();
      return;
    }

    const restoredToken = session.token;
    state.token = restoredToken;
    state.user = session.user;
    updateAuthUi();

    try {
      const meResult = await WeatherApi.me(restoredToken);
      // 请求期间用户可能已退出或切换账号，旧请求不能把登录状态又写回来
      if (state.token !== restoredToken) return;
      state.user = meResult.user;
      saveStorage(STORAGE_KEYS.session, { token: restoredToken, user: state.user });
      updateAuthUi();
    } catch (error) {
      if (state.token !== restoredToken) return;
      if (error && error.status === 401) {
        handleAuthExpired();
      }
      // 网络异常时保留本地缓存的登录视图
    }
  }

  function bindEvents() {
    els.accountBtn.addEventListener('click', openAuthDialog);
    els.authClose.addEventListener('click', closeAuthDialog);
    els.authDialog.addEventListener('click', (event) => {
      if (event.target === els.authDialog) closeAuthDialog();
    });
    els.authTabLogin.addEventListener('click', () => {
      if (!state.authPending) setAuthMode('login');
    });
    els.authTabRegister.addEventListener('click', () => {
      if (!state.authPending) setAuthMode('register');
    });
    els.authForm.addEventListener('submit', handleAuthSubmit);
    els.authLogout.addEventListener('click', handleLogout);
    els.authResend.addEventListener('click', handleResendVerification);
    els.authBackLogin.addEventListener('click', handleBackToLogin);
    els.authPasswordToggle.addEventListener('click', handleTogglePasswordForm);
    els.authPasswordForm.addEventListener('submit', handlePasswordSubmit);
    els.authPasswordCancel.addEventListener('click', () => {
      if (state.passwordPending) return;
      hidePasswordForm();
      els.authPasswordToggle.focus();
    });
    els.authDialog.addEventListener('close', hidePasswordForm);
  }

  function init() {
    updateAuthUi();
    bindEvents();
    void restoreSession();
  }

  init();
})();
