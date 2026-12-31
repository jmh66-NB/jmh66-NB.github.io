(() => {
  'use strict';

  // 全站账号 · 登录 / 注册 / 邮箱验证 / 忘记密码 / 退出，以及账号弹窗的打开与关闭。
  const core = window.AccountCenter;
  const {
    els, state, WeatherApi, showToast, isValidEmailClient, isStrongPasswordClient,
    updateAuthUi, closePanels, session,
  } = core;

  let resendCooldownTimer = null;
  let resendPending = false;
  let resetCooldownTimer = null;
  let resetPending = false;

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
    els.authRememberField.hidden = register;
    els.authForgot.hidden = register;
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
    els.authResetView.hidden = true;
    els.authVerifyEmail.textContent = email;
    showVerifyMessage(message);
    updateResendButton();
  }

  function showAuthFormView() {
    state.pendingVerificationEmail = null;
    resetResendCooldown();
    els.authVerifyView.hidden = true;
    els.authResetView.hidden = true;
    els.authFormView.hidden = false;
    showVerifyMessage('');
    updateResendButton();
  }

  function updateResetButton() {
    const remaining = Math.max(0, Math.ceil((state.resetCooldownUntil - Date.now()) / 1000));
    if (resetPending) {
      els.authResetSubmit.disabled = true;
      els.authResetSubmit.textContent = '发送中…';
      return;
    }
    if (remaining > 0) {
      els.authResetSubmit.disabled = true;
      els.authResetSubmit.textContent = `已发送，${remaining} 秒后可重发`;
      return;
    }
    els.authResetSubmit.disabled = false;
    els.authResetSubmit.textContent = '发送重置邮件';
  }

  function stopResetCooldownTimer() {
    if (resetCooldownTimer) {
      clearInterval(resetCooldownTimer);
      resetCooldownTimer = null;
    }
  }

  function resetResetCooldown() {
    stopResetCooldownTimer();
    state.resetCooldownUntil = 0;
  }

  function startResetCooldown() {
    state.resetCooldownUntil = Date.now() + 60 * 1000;
    stopResetCooldownTimer();
    updateResetButton();
    resetCooldownTimer = setInterval(() => {
      updateResetButton();
      if (Date.now() >= state.resetCooldownUntil) {
        stopResetCooldownTimer();
        updateResetButton();
      }
    }, 1000);
  }

  function showResetMessage(message) {
    els.authResetMessage.textContent = message || '';
    els.authResetMessage.hidden = !message;
  }

  function showResetError(message) {
    els.authResetError.textContent = message;
    els.authResetError.hidden = false;
  }

  function hideResetError() {
    els.authResetError.hidden = true;
    els.authResetError.textContent = '';
  }

  function showResetRequestView() {
    hideAuthError();
    els.authFormView.hidden = true;
    els.authVerifyView.hidden = true;
    els.authResetView.hidden = false;
    updateResetButton();
    els.authResetEmail.focus();
  }

  function resetResetState() {
    els.authResetForm.reset();
    showResetMessage('');
    hideResetError();
    resetResetCooldown();
    updateResetButton();
  }

  function hideAccountPanels() {
    closePanels();
    core.profile.hideExportError();
  }

  function resetAuthForm() {
    els.authForm.reset();
    resetResetState();
    showAuthFormView();
    hideAccountPanels();
    setAuthMode('login');
  }

  function openAuthDialog() {
    if (!WeatherApi || !WeatherApi.isConfigured) return;

    updateAuthUi();
    if (!state.user) resetAuthForm();
    else hideAccountPanels();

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
    hideAccountPanels();
    if (els.authDialog.open) {
      els.authDialog.close();
    }
  }

  function handleAuthSuccess(result, remember = true) {
    session.applySession(result, remember);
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
    const remember = els.authRemember.checked;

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
      handleAuthSuccess(result, remember);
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

  function handleForgotPasswordClick() {
    if (state.authPending) return;
    hideResetError();
    showResetMessage('');
    const loginEmail = els.authEmail.value.trim();
    if (isValidEmailClient(loginEmail)) {
      els.authResetEmail.value = loginEmail;
    }
    showResetRequestView();
  }

  function handleResetRequestBack() {
    if (resetPending) return;
    const resetEmail = els.authResetEmail.value.trim();
    if (isValidEmailClient(resetEmail)) {
      els.authEmail.value = resetEmail;
    }
    hideResetError();
    showResetMessage('');
    showAuthFormView();
    setAuthMode('login');
    els.authEmail.focus();
  }

  async function handleResetRequestSubmit(event) {
    event.preventDefault();
    if (resetPending) return;
    hideResetError();

    const email = els.authResetEmail.value.trim();
    if (!isValidEmailClient(email)) {
      showResetError('请输入有效的邮箱地址');
      els.authResetEmail.focus();
      return;
    }
    if (state.resetCooldownUntil > Date.now()) return;
    if (!WeatherApi || !WeatherApi.isConfigured) {
      showResetError('云端服务尚未配置，请稍后再试');
      return;
    }

    resetPending = true;
    updateResetButton();
    try {
      const result = await WeatherApi.requestPasswordReset(email);
      showResetMessage(
        result && result.message
          ? result.message
          : '如果该邮箱已注册，我们已发送重置密码邮件，请查收'
      );
      startResetCooldown();
    } catch (error) {
      showResetError(error && error.message ? error.message : '发送失败，请稍后重试');
    } finally {
      resetPending = false;
      updateResetButton();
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
      session.clearSessionState();
      resetAuthForm();
      closeAuthDialog();
      showToast('已退出登录');
    } finally {
      state.authPending = false;
      setAuthBusy(false);
    }
  }

  core.auth = {
    openAuthDialog,
    closeAuthDialog,
    resetAuthForm,
    hideAccountPanels,
    setAuthMode,
    handleAuthSubmit,
    handleResendVerification,
    handleBackToLogin,
    handleForgotPasswordClick,
    handleResetRequestSubmit,
    handleResetRequestBack,
    handleLogout,
  };
})();
