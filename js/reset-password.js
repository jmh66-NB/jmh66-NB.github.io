(() => {
  'use strict';

  const params = new URLSearchParams(window.location.search);
  const token = params.get('token') || '';

  // 读取后从地址栏移除令牌，避免留在历史记录或 Referer 中
  if (window.location.search) {
    try {
      window.history.replaceState({}, document.title, window.location.pathname);
    } catch (error) {
      // 个别内嵌浏览器不允许 replaceState，继续使用已读取的令牌
    }
  }

  const els = {
    formView: document.getElementById('reset-form-view'),
    form: document.getElementById('reset-form'),
    password: document.getElementById('reset-password'),
    confirm: document.getElementById('reset-password-confirm'),
    submit: document.getElementById('reset-submit'),
    error: document.getElementById('reset-error'),
    success: document.getElementById('reset-success'),
    tokenError: document.getElementById('reset-token-error'),
    tokenErrorText: document.getElementById('reset-token-error-text'),
  };

  let pending = false;

  function isStrongPassword(value) {
    return (
      typeof value === 'string' &&
      value.length >= 8 &&
      value.length <= 128 &&
      /[A-Za-z]/.test(value) &&
      /[0-9]/.test(value)
    );
  }

  function showState(name) {
    els.formView.hidden = name !== 'form';
    els.success.hidden = name !== 'success';
    els.tokenError.hidden = name !== 'token-error';
  }

  function showError(message) {
    els.error.textContent = message;
    els.error.hidden = false;
  }

  function hideError() {
    els.error.hidden = true;
    els.error.textContent = '';
  }

  function showTokenError(message) {
    els.tokenErrorText.textContent = message;
    showState('token-error');
  }

  if (typeof window.enhancePasswordFields === 'function') {
    window.enhancePasswordFields(document);
  }

  if (!token) {
    showTokenError('重置链接缺少必要参数，请重新申请重置密码。');
    return;
  }

  const api = window.WeatherApi || null;
  if (!api || !api.isConfigured) {
    showTokenError('云端服务尚未配置，请稍后再试。');
    return;
  }

  els.form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (pending) return;
    hideError();

    const password = els.password.value;
    const confirm = els.confirm.value;

    if (!isStrongPassword(password)) {
      showError('新密码需为 8–128 位，且至少包含一个字母和一个数字');
      els.password.focus();
      return;
    }
    if (password !== confirm) {
      showError('两次输入的新密码不一致');
      els.confirm.focus();
      return;
    }

    pending = true;
    els.submit.disabled = true;
    els.submit.textContent = '保存中…';
    try {
      await api.resetPassword(token, password);
      showState('success');
    } catch (error) {
      if (error && error.code === 'INVALID_RESET_TOKEN') {
        showTokenError(error.message || '重置链接无效或已过期。');
      } else {
        showError(error && error.message ? error.message : '重置失败，请稍后重试');
      }
    } finally {
      pending = false;
      els.submit.disabled = false;
      els.submit.textContent = '重置密码';
    }
  });
})();
