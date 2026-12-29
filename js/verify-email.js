(() => {
  'use strict';

  const params = new URLSearchParams(window.location.search);
  const token = params.get('token') || '';
  const isEmailChange = params.get('type') === 'email-change';

  // 读取后立刻从地址栏移除令牌，避免留在历史记录或 Referer 中
  if (window.location.search) {
    try {
      window.history.replaceState({}, document.title, window.location.pathname);
    } catch (error) {
      // 个别内嵌浏览器不允许 replaceState，继续验证即可
    }
  }

  const els = {
    loading: document.getElementById('verify-loading'),
    success: document.getElementById('verify-success'),
    error: document.getElementById('verify-error'),
    successTitle: document.getElementById('verify-success-title'),
    successText: document.getElementById('verify-success-text'),
    errorTitle: document.getElementById('verify-error-title'),
    errorText: document.getElementById('verify-error-text'),
    errorTip: document.getElementById('verify-error-tip'),
  };

  function showState(name) {
    els.loading.hidden = name !== 'loading';
    els.success.hidden = name !== 'success';
    els.error.hidden = name !== 'error';
  }

  async function verify() {
    if (!token) {
      if (isEmailChange) {
        els.errorTitle.textContent = '更换邮箱失败';
        els.errorTip.textContent = '请返回小项目基地的“我的账户”，重新申请更换邮箱。';
      }
      els.errorText.textContent = isEmailChange
        ? '验证链接缺少必要参数，请在“我的账户”中重新申请更换邮箱。'
        : '验证链接缺少必要参数，请重新发送验证邮件。';
      showState('error');
      return;
    }

    const api = window.WeatherApi || null;
    if (!api || !api.isConfigured) {
      if (isEmailChange) {
        els.errorTitle.textContent = '更换邮箱失败';
        els.errorTip.textContent = '请返回小项目基地的“我的账户”，重新申请更换邮箱。';
      }
      els.errorText.textContent = '云端服务尚未配置，请稍后再试。';
      showState('error');
      return;
    }

    try {
      const result = isEmailChange
        ? await api.verifyEmailChange(token)
        : await api.verifyEmail(token);
      if (isEmailChange) {
        els.successTitle.textContent = '邮箱更换成功';
        const changedEmail = result && result.email ? result.email : '新邮箱';
        els.successText.textContent = result && result.alreadyChanged
          ? `这个邮箱（${changedEmail}）已经更换过了，可以直接返回首页。`
          : `登录邮箱已更换为 ${changedEmail}，之后请使用新邮箱登录。`;
      } else {
        els.successText.textContent = result && result.alreadyVerified
          ? '这个邮箱已经验证过了，可以直接返回登录。'
          : '现在可以返回首页登录了。';
      }
      showState('success');
    } catch (error) {
      if (isEmailChange) {
        els.errorTitle.textContent = '更换邮箱失败';
        els.errorTip.textContent = '请返回小项目基地的“我的账户”，重新申请更换邮箱。';
      }
      els.errorText.textContent = error && error.message
        ? error.message
        : '验证失败，请稍后再试。';
      showState('error');
    }
  }

  verify();
})();
