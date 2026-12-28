(() => {
  'use strict';

  const params = new URLSearchParams(window.location.search);
  const token = params.get('token') || '';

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
    successText: document.getElementById('verify-success-text'),
    errorText: document.getElementById('verify-error-text'),
  };

  function showState(name) {
    els.loading.hidden = name !== 'loading';
    els.success.hidden = name !== 'success';
    els.error.hidden = name !== 'error';
  }

  async function verify() {
    if (!token) {
      els.errorText.textContent = '验证链接缺少必要参数，请重新发送验证邮件。';
      showState('error');
      return;
    }

    const api = window.WeatherApi || null;
    if (!api || !api.isConfigured) {
      els.errorText.textContent = '云端服务尚未配置，请稍后再试。';
      showState('error');
      return;
    }

    try {
      const result = await api.verifyEmail(token);
      els.successText.textContent = result && result.alreadyVerified
        ? '这个邮箱已经验证过了，可以直接返回登录。'
        : '现在可以返回知天气登录了。';
      showState('success');
    } catch (error) {
      els.errorText.textContent = error && error.message
        ? error.message
        : '验证失败，请稍后再试。';
      showState('error');
    }
  }

  verify();
})();
