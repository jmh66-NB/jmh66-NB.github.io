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

  window.WeatherApi = {
    isConfigured: Boolean(base),
    apiBase: base,
    ApiError: WeatherApiError,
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
  };
})();
