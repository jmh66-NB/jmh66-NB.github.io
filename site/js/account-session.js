(() => {
  'use strict';

  // 全站账号 · 会话层：本地会话的写入/清理、登录态失效与静默恢复。
  const core = window.AccountCenter;
  const {
    state, WeatherApi, readStoredSession, writeStoredSession, removeStoredSession,
    showToast, updateAuthUi,
  } = core;

  function applySession(result, remember = true) {
    state.token = result.token;
    state.user = result.user;
    state.remember = remember !== false;
    writeStoredSession({ token: result.token, user: result.user }, state.remember);
  }

  function updateCurrentUser(user) {
    state.user = user;
    if (state.token) {
      writeStoredSession({ token: state.token, user }, state.remember);
    }
    updateAuthUi();
  }

  function clearSessionState() {
    const userId = state.user && state.user.id;
    state.user = null;
    state.token = null;

    removeStoredSession();
    try {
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

  async function restoreSession() {
    if (!WeatherApi || !WeatherApi.isConfigured) {
      updateAuthUi();
      return;
    }

    const { session, remember } = readStoredSession();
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
    state.remember = remember !== false;
    updateAuthUi();

    try {
      const meResult = await WeatherApi.me(restoredToken);
      // 请求期间用户可能已退出或切换账号，旧请求不能把登录状态又写回来
      if (state.token !== restoredToken) return;
      state.user = meResult.user;
      writeStoredSession({ token: restoredToken, user: state.user }, state.remember);
      updateAuthUi();
    } catch (error) {
      if (state.token !== restoredToken) return;
      if (error && error.status === 401) {
        handleAuthExpired();
      }
      // 网络异常时保留本地缓存的登录视图
    }
  }

  core.session = { applySession, updateCurrentUser, clearSessionState, handleAuthExpired, restoreSession };
})();
