(() => {
  'use strict';

  // 全站账号 · 账户安全：修改密码、更换邮箱、注销账号三个折叠面板。
  const core = window.AccountCenter;
  const {
    els, state, WeatherApi, createPanel, registerPanel, closePanels, showToast,
    isValidEmailClient, isStrongPasswordClient, session, auth,
  } = core;

  const passwordPanel = createPanel({
    form: els.authPasswordForm, toggle: els.authPasswordToggle, error: els.authPasswordError,
    submit: els.authPasswordSubmit,
    fields: [els.authCurrentPassword, els.authNewPassword, els.authNewPasswordConfirm],
    stateKey: 'passwordPending', idleLabel: '保存新密码', busyLabel: '保存中…',
    toggleLabel: '修改密码', expandedLabel: '收起修改密码',
    prepare: () => { closePanels(['password']); },
    focusEl: els.authCurrentPassword,
  });
  registerPanel('password', passwordPanel);
  const {
    showError: showPasswordError, hideError: hidePasswordError, setBusy: setPasswordBusy,
    hide: hidePasswordForm, toggle: handleTogglePasswordForm,
  } = passwordPanel;

  function showEmailMessage(message) {
    els.emailMessage.textContent = message || '';
    els.emailMessage.hidden = !message;
  }

  function hideEmailMessage() {
    els.emailMessage.hidden = true;
    els.emailMessage.textContent = '';
  }

  const emailPanel = createPanel({
    form: els.emailForm, toggle: els.emailToggle, error: els.emailError,
    submit: els.emailSubmit,
    fields: [els.emailCancel, els.emailNew, els.emailCurrentPassword],
    stateKey: 'emailPending', idleLabel: '发送验证邮件', busyLabel: '发送中…',
    toggleLabel: '更换邮箱',
    prepare: () => {
      closePanels(['email']);
      hideEmailMessage();
      els.emailNew.value = '';
      els.emailCurrentPassword.value = '';
    },
    focusEl: els.emailNew,
    onClose: () => hideEmailMessage(),
  });
  registerPanel('email', emailPanel);
  const {
    showError: showEmailError, hideError: hideEmailError, setBusy: setEmailBusy,
    hide: hideEmailForm, toggle: handleToggleEmail,
  } = emailPanel;

  const deletePanel = createPanel({
    form: els.deleteForm, toggle: els.deleteToggle, error: els.deleteError,
    submit: els.deleteSubmit,
    fields: [els.deleteCancel, els.deletePassword, els.deleteConfirm],
    stateKey: 'deletePending', idleLabel: '永久注销账号', busyLabel: '注销中…',
    toggleLabel: '注销账号',
    prepare: () => {
      closePanels(['delete']);
      els.deletePassword.value = '';
      els.deleteConfirm.value = '';
    },
    focusEl: els.deleteConfirm,
  });
  registerPanel('delete', deletePanel);
  const {
    showError: showDeleteError, hideError: hideDeleteError, setBusy: setDeleteBusy,
    hide: hideDeleteForm, toggle: handleToggleDelete,
  } = deletePanel;

  async function handleEmailSubmit(event) {
    event.preventDefault();
    if (state.emailPending) return;
    hideEmailError();
    hideEmailMessage();

    const newEmail = els.emailNew.value.trim();
    const password = els.emailCurrentPassword.value;
    if (!isValidEmailClient(newEmail)) {
      showEmailError('请输入有效的新邮箱地址');
      els.emailNew.focus();
      return;
    }
    if (
      state.user &&
      state.user.email &&
      newEmail.toLowerCase() === String(state.user.email).toLowerCase()
    ) {
      showEmailError('新邮箱不能与当前邮箱相同');
      els.emailNew.focus();
      return;
    }
    if (!password) {
      showEmailError('请输入当前密码');
      els.emailCurrentPassword.focus();
      return;
    }
    if (!WeatherApi || !WeatherApi.isConfigured || !state.token) {
      session.handleAuthExpired();
      return;
    }

    setEmailBusy(true);
    try {
      const result = await WeatherApi.requestEmailChange(state.token, newEmail, password);
      els.emailCurrentPassword.value = '';
      showEmailMessage(
        result && result.message
          ? result.message
          : `验证邮件已发送到 ${newEmail}，请在 24 小时内完成验证`
      );
    } catch (error) {
      if (error && error.status === 401) {
        session.handleAuthExpired();
        return;
      }
      showEmailError(error && error.message ? error.message : '发送失败，请稍后重试');
    } finally {
      setEmailBusy(false);
    }
  }

  async function handleDeleteSubmit(event) {
    event.preventDefault();
    if (state.deletePending) return;
    hideDeleteError();

    const password = els.deletePassword.value;
    const confirm = els.deleteConfirm.value.trim();
    if (confirm !== '注销') {
      showDeleteError('请输入「注销」两个字以确认');
      els.deleteConfirm.focus();
      return;
    }
    if (!password) {
      showDeleteError('请输入当前密码');
      els.deletePassword.focus();
      return;
    }
    if (!WeatherApi || !WeatherApi.isConfigured || !state.token) {
      session.handleAuthExpired();
      return;
    }

    setDeleteBusy(true);
    try {
      await WeatherApi.deleteAccount(state.token, password);
      session.clearSessionState();
      auth.resetAuthForm();
      auth.closeAuthDialog();
      showToast('账号已注销，相关数据已删除');
    } catch (error) {
      if (error && error.status === 401) {
        session.handleAuthExpired();
        return;
      }
      showDeleteError(error && error.message ? error.message : '注销失败，请稍后重试');
    } finally {
      setDeleteBusy(false);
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
      session.handleAuthExpired();
      return;
    }

    setPasswordBusy(true);
    try {
      await WeatherApi.changePassword(state.token, currentPassword, newPassword);
      hidePasswordForm();
      showToast('密码已修改，其他设备已退出登录');
    } catch (error) {
      if (error && error.status === 401) {
        session.handleAuthExpired();
        return;
      }
      showPasswordError(error && error.message ? error.message : '修改密码失败，请稍后重试');
    } finally {
      setPasswordBusy(false);
    }
  }

  core.password = { hide: hidePasswordForm, toggle: handleTogglePasswordForm, submit: handlePasswordSubmit };
  core.email = { hide: hideEmailForm, toggle: handleToggleEmail, submit: handleEmailSubmit };
  core.accountDelete = { hide: hideDeleteForm, toggle: handleToggleDelete, submit: handleDeleteSubmit };
})();
