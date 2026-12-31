(() => {
  'use strict';

  // 全站账号 · 我的账户：修改昵称/头像（个人资料）与导出个人数据。
  const core = window.AccountCenter;
  const {
    els, state, WeatherApi, SensitiveWords, AVATAR_POOL, MAX_DISPLAY_NAME_LENGTH,
    createPanel, registerPanel, closePanels, showToast, avatarPoolItem, session,
  } = core;

  function renderAvatarPresets() {
    if (!els.avatarPresets || els.avatarPresets.childElementCount) return;
    AVATAR_POOL.forEach(({ key, emoji, label }) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'avatar-preset';
      button.dataset.avatar = `preset:${key}`;
      button.setAttribute('role', 'radio');
      button.setAttribute('aria-checked', 'false');
      button.setAttribute('aria-label', `头像 ${label}`);
      button.textContent = emoji;
      els.avatarPresets.appendChild(button);
    });
  }

  function selectPendingAvatar(value) {
    state.pendingAvatar = value || null;
    const presetValue = typeof value === 'string' && value.startsWith('preset:') ? value : '';
    if (!els.avatarPresets) return;
    els.avatarPresets.querySelectorAll('.avatar-preset').forEach((button) => {
      const selected = button.dataset.avatar === presetValue;
      button.classList.toggle('is-selected', selected);
      button.setAttribute('aria-checked', String(selected));
    });
  }

  const profilePanel = createPanel({
    form: els.profileForm, toggle: els.profileToggle, error: els.profileError,
    submit: els.profileSubmit, fields: [els.profileCancel, els.profileDisplayName],
    stateKey: 'profilePending', idleLabel: '保存资料', busyLabel: '保存中…',
    toggleLabel: '修改昵称与头像',
    prepare: () => {
      closePanels(['profile']);
      els.profileDisplayName.value = state.user && state.user.displayName ? state.user.displayName : '';
      const avatar = state.user && typeof state.user.avatarUrl === 'string' ? state.user.avatarUrl.trim() : '';
      if (avatar.startsWith('preset:') && avatarPoolItem(avatar.slice('preset:'.length))) {
        selectPendingAvatar(avatar);
      } else {
        selectPendingAvatar(null);
      }
    },
    focusEl: els.profileDisplayName,
    onClose: () => selectPendingAvatar(null),
  });
  registerPanel('profile', profilePanel);
  const {
    showError: showProfileError, hideError: hideProfileError, setBusy: setProfileBusy,
    hide: hideProfileForm, toggle: handleToggleProfile,
  } = profilePanel;

  async function handleProfileSubmit(event) {
    event.preventDefault();
    if (state.profilePending) return;
    hideProfileError();

    const displayName = els.profileDisplayName.value.trim();
    if (!displayName) {
      showProfileError('昵称不能为空');
      els.profileDisplayName.focus();
      return;
    }
    if (Array.from(displayName).length > MAX_DISPLAY_NAME_LENGTH) {
      showProfileError(`昵称最多 ${MAX_DISPLAY_NAME_LENGTH} 个字符`);
      els.profileDisplayName.focus();
      return;
    }
    if (SensitiveWords && SensitiveWords.findSensitiveWord(displayName)) {
      showProfileError(SensitiveWords.SENSITIVE_NAME_MESSAGE);
      els.profileDisplayName.focus();
      return;
    }
    const avatarUrl = state.pendingAvatar;
    if (!WeatherApi || !WeatherApi.isConfigured || !state.token) {
      session.handleAuthExpired();
      return;
    }

    setProfileBusy(true);
    try {
      const result = await WeatherApi.updateProfile(state.token, {
        displayName,
        avatarUrl: avatarUrl || null,
      });
      if (!result || !result.user) {
        throw new Error('服务器返回的资料不完整，请刷新页面后重试');
      }
      session.updateCurrentUser(result.user);
      hideProfileForm();
      showToast('资料已保存');
    } catch (error) {
      if (error && error.status === 401) {
        session.handleAuthExpired();
        return;
      }
      showProfileError(error && error.message ? error.message : '保存失败，请稍后重试');
    } finally {
      setProfileBusy(false);
    }
  }

  function handleAvatarPresetClick(event) {
    if (state.profilePending) return;
    const target = event.target && typeof event.target.closest === 'function'
      ? event.target.closest('.avatar-preset')
      : null;
    if (!target) return;
    selectPendingAvatar(target.dataset.avatar || null);
  }

  function handleAvatarClear() {
    if (state.profilePending) return;
    selectPendingAvatar(null);
    showToast('已恢复默认头像，保存后生效');
  }

  function showExportError(message) {
    els.exportError.textContent = message;
    els.exportError.hidden = false;
  }

  function hideExportError() {
    els.exportError.hidden = true;
    els.exportError.textContent = '';
  }

  function setExportBusy(busy) {
    state.exportPending = busy;
    els.exportData.disabled = busy;
    els.exportData.textContent = busy ? '导出中…' : '导出我的数据（JSON）';
  }

  async function handleExportData() {
    if (state.exportPending) return;
    hideExportError();
    if (!WeatherApi || !WeatherApi.isConfigured || !state.token) {
      session.handleAuthExpired();
      return;
    }

    setExportBusy(true);
    try {
      const data = await WeatherApi.exportAccount(state.token);
      const blob = new Blob([JSON.stringify(data, null, 2)], {
        type: 'application/json;charset=utf-8',
      });
      const url = URL.createObjectURL(blob);
      const now = new Date();
      const stamp = [
        now.getFullYear(),
        String(now.getMonth() + 1).padStart(2, '0'),
        String(now.getDate()).padStart(2, '0'),
      ].join('');
      const link = document.createElement('a');
      link.href = url;
      link.download = `account-data-${stamp}.json`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      showToast('数据已导出');
    } catch (error) {
      if (error && error.status === 401) {
        session.handleAuthExpired();
        return;
      }
      showExportError(error && error.message ? error.message : '导出失败，请稍后重试');
    } finally {
      setExportBusy(false);
    }
  }

  core.profile = {
    renderAvatarPresets,
    hideExportError,
    hide: hideProfileForm,
    toggle: handleToggleProfile,
    submit: handleProfileSubmit,
    presetClick: handleAvatarPresetClick,
    avatarClear: handleAvatarClear,
    exportData: handleExportData,
  };
})();
