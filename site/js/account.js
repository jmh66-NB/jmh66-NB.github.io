(() => {
  'use strict';

  /* ============================================================
     全站账号 · 入口：只负责绑定事件、处理 ?auth=1 回跳与启动。
     功能拆分在 account-core / session / auth / profile / security 里，
     加载顺序见 site/index.html 底部的 script 标签。
     会话与知天气共用 weather-app:session，天气页只静默读取。
     ============================================================ */

  const core = window.AccountCenter;
  const { els, state, auth, session, profile, password, email, accountDelete } = core;

  function bindEvents() {
    els.accountBtn.addEventListener('click', auth.openAuthDialog);
    els.authClose.addEventListener('click', auth.closeAuthDialog);
    els.authDialog.addEventListener('click', (event) => {
      if (event.target === els.authDialog) auth.closeAuthDialog();
    });
    els.authTabLogin.addEventListener('click', () => {
      if (!state.authPending) auth.setAuthMode('login');
    });
    els.authTabRegister.addEventListener('click', () => {
      if (!state.authPending) auth.setAuthMode('register');
    });
    els.authForm.addEventListener('submit', auth.handleAuthSubmit);
    els.authLogout.addEventListener('click', auth.handleLogout);
    els.authResend.addEventListener('click', auth.handleResendVerification);
    els.authBackLogin.addEventListener('click', auth.handleBackToLogin);
    els.authForgot.addEventListener('click', auth.handleForgotPasswordClick);
    els.authResetForm.addEventListener('submit', auth.handleResetRequestSubmit);
    els.authResetBack.addEventListener('click', auth.handleResetRequestBack);
    els.authPasswordToggle.addEventListener('click', password.toggle);
    els.authPasswordForm.addEventListener('submit', password.submit);
    els.authPasswordCancel.addEventListener('click', () => {
      if (state.passwordPending) return;
      password.hide();
      els.authPasswordToggle.focus();
    });
    els.authDialog.addEventListener('close', auth.hideAccountPanels);
    els.profileToggle.addEventListener('click', profile.toggle);
    els.profileForm.addEventListener('submit', profile.submit);
    els.profileCancel.addEventListener('click', () => {
      if (state.profilePending) return;
      profile.hide();
      els.profileToggle.focus();
    });
    els.avatarPresets.addEventListener('click', profile.presetClick);
    els.profileAvatarClear.addEventListener('click', profile.avatarClear);
    els.emailToggle.addEventListener('click', email.toggle);
    els.emailForm.addEventListener('submit', email.submit);
    els.emailCancel.addEventListener('click', () => {
      if (state.emailPending) return;
      email.hide();
      els.emailToggle.focus();
    });
    els.exportData.addEventListener('click', profile.exportData);
    els.deleteToggle.addEventListener('click', accountDelete.toggle);
    els.deleteForm.addEventListener('submit', accountDelete.submit);
    els.deleteCancel.addEventListener('click', () => {
      if (state.deletePending) return;
      accountDelete.hide();
      els.deleteToggle.focus();
    });
  }

  function handleAuthReturn() {
    const params = new URLSearchParams(window.location.search);
    if (params.get('auth') !== '1') return;
    const target = params.get('return') || '';
    const safeTarget = target.startsWith('/') && !target.startsWith('//') ? target : '';
    if (state.user) {
      if (safeTarget) window.location.replace(safeTarget);
      return;
    }
    const onChanged = (event) => {
      if (event.detail && event.detail.loggedIn && safeTarget) {
        window.location.replace(safeTarget);
      }
    };
    window.addEventListener('auth:changed', onChanged);
    auth.openAuthDialog();
  }

  function init() {
    if (typeof window.enhancePasswordFields === 'function') {
      window.enhancePasswordFields(document);
    }
    profile.renderAvatarPresets();
    core.updateAuthUi();
    bindEvents();
    void session.restoreSession().finally(handleAuthReturn);
  }

  init();
})();
