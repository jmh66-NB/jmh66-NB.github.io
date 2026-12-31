/* ============================================================
   全站账号与知天气 · 云端 API 客户端
   只在浏览器端发起请求；令牌、数据库密码等敏感信息均由后端保管
   ============================================================ */

(() => {
  'use strict';

  const config = window.WEATHER_CONFIG || {};
  const base = String(config.apiBase || '').trim().replace(/\/+$/, '');

  class WeatherApiError extends Error {
    constructor(message, code, status) {
      super(message);
      this.name = 'WeatherApiError';
      this.code = code || 'REQUEST_FAILED';
      this.status = status || 0;
    }
  }

  async function request(path, { method = 'GET', body, token } = {}) {
    if (!base) {
      throw new WeatherApiError('云端服务尚未配置', 'NOT_CONFIGURED', 0);
    }

    const headers = {};
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (token) headers.Authorization = `Bearer ${token}`;

    let response;
    try {
      response = await fetch(`${base}${path}`, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch (error) {
      throw new WeatherApiError('无法连接云端服务，请检查网络后重试', 'NETWORK_ERROR', 0);
    }

    let payload = null;
    if (response.status !== 204) {
      try {
        payload = await response.json();
      } catch (error) {
        payload = null;
      }
    }

    if (!response.ok) {
      const detail = payload && payload.error ? payload.error : null;
      throw new WeatherApiError(
        detail && detail.message ? detail.message : `请求失败（HTTP ${response.status}）`,
        detail && detail.code ? detail.code : 'REQUEST_FAILED',
        response.status
      );
    }

    return payload;
  }

  const SESSION_KEY = 'weather-app:session';

  // 全站共用：会话读写（记住我写 localStorage，否则 sessionStorage）与前端基础校验。
  function readBase(storage) {
    try {
      const raw = storage.getItem(SESSION_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (error) {
      return null;
    }
  }

  function readSession() {
    const local = readBase(localStorage);
    if (local) return { session: local, remember: true };
    const tab = readBase(sessionStorage);
    if (tab) return { session: tab, remember: false };
    return { session: null, remember: true };
  }

  function writeSession(value, remember = true) {
    try {
      localStorage.removeItem(SESSION_KEY);
      sessionStorage.removeItem(SESSION_KEY);
      const storage = remember ? localStorage : sessionStorage;
      storage.setItem(SESSION_KEY, JSON.stringify(value));
    } catch (error) {
      // 隐私模式或存储空间不足时仍保留当前页面内存中的登录状态
    }
  }

  function removeSession() {
    try {
      localStorage.removeItem(SESSION_KEY);
      sessionStorage.removeItem(SESSION_KEY);
    } catch (error) {
      // 忽略本地存储异常
    }
  }

  function clearUrlQuery() {
    if (!window.location.search) return;
    try {
      window.history.replaceState({}, document.title, window.location.pathname);
    } catch (error) {
      // 个别内嵌浏览器不允许 replaceState，忽略即可
    }
  }

  const toastTimers = new WeakMap();
  function showToast(el, message, duration = 3000) {
    if (!el) return;
    el.textContent = message;
    el.classList.add('show');
    clearTimeout(toastTimers.get(el));
    toastTimers.set(el, setTimeout(() => el.classList.remove('show'), duration));
  }

  function hideToast(el) {
    if (!el) return;
    clearTimeout(toastTimers.get(el));
    el.classList.remove('show');
  }

  function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, (ch) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    })[ch]);
  }

  function isValidEmail(value) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
  }

  function isStrongPassword(value) {
    return (
      typeof value === 'string' &&
      value.length >= 8 &&
      value.length <= 128 &&
      /[A-Za-z]/.test(value) &&
      /[0-9]/.test(value)
    );
  }

  window.WeatherApi = {
    isConfigured: Boolean(base),
    apiBase: base,
    ApiError: WeatherApiError,
    sessionKey: SESSION_KEY,
    readSession,
    writeSession,
    removeSession,
    clearUrlQuery,
    showToast,
    hideToast,
    escapeHtml,
    isValidEmail,
    isStrongPassword,
    request,
    register(email, password) {
      return request('/auth/register', { method: 'POST', body: { email, password } });
    },
    login(email, password) {
      return request('/auth/login', { method: 'POST', body: { email, password } });
    },
    logout(token) {
      return request('/auth/logout', { method: 'POST', token });
    },
    changePassword(token, currentPassword, newPassword) {
      return request('/auth/password', {
        method: 'POST',
        token,
        body: { currentPassword, newPassword },
      });
    },
    verifyEmail(token) {
      return request('/auth/verify-email', { method: 'POST', body: { token } });
    },
    verifyEmailChange(token) {
      return request('/auth/verify-email-change', { method: 'POST', body: { token } });
    },
    updateProfile(token, profile) {
      return request('/account/profile', { method: 'POST', token, body: profile });
    },
    requestEmailChange(token, newEmail, currentPassword) {
      return request('/account/email', {
        method: 'POST',
        token,
        body: { newEmail, currentPassword },
      });
    },
    exportAccount(token) {
      return request('/account/export', { token });
    },
    deleteAccount(token, password) {
      return request('/account', { method: 'DELETE', token, body: { password } });
    },
    resendVerification(email) {
      return request('/auth/resend-verification', { method: 'POST', body: { email } });
    },
    requestPasswordReset(email) {
      return request('/auth/forgot-password', { method: 'POST', body: { email } });
    },
    resetPassword(token, newPassword) {
      return request('/auth/reset-password', {
        method: 'POST',
        body: { token, newPassword },
      });
    },
    me(token) {
      return request('/auth/me', { token });
    },
    getData(token) {
      return request('/data', { token });
    },
    addFavorite(token, place) {
      return request('/favorites', { method: 'POST', token, body: { place } });
    },
    removeFavorite(token, cityKey) {
      return request('/favorites', { method: 'DELETE', token, body: { cityKey } });
    },
    addHistory(token, place) {
      return request('/history', { method: 'POST', token, body: { place } });
    },
    clearHistory(token) {
      return request('/history', { method: 'DELETE', token });
    },
    sync(token, data) {
      return request('/sync', { method: 'POST', token, body: data });
    },
    submitFeedback(token, payload) {
      return request('/feedback', { method: 'POST', token, body: payload });
    },
  };
})();
