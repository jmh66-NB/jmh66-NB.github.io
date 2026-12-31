(() => {
  'use strict';

  // 给页面里所有密码输入框加一个“显示 / 隐藏”按钮，不影响原生表单逻辑
  function enhancePasswordFields(root = document) {
    if (!root || typeof root.querySelectorAll !== 'function') return;

    root.querySelectorAll('input[type="password"]').forEach((input) => {
      if (input.dataset.passwordToggleReady === 'true' || !input.parentNode) return;

      const wrapper = document.createElement('div');
      wrapper.className = 'password-field';
      input.parentNode.insertBefore(wrapper, input);
      wrapper.appendChild(input);
      input.dataset.passwordToggleReady = 'true';

      const toggle = document.createElement('button');
      toggle.type = 'button';
      toggle.className = 'password-toggle';
      toggle.textContent = '显示';
      toggle.setAttribute('aria-label', '显示密码');
      toggle.setAttribute('aria-pressed', 'false');
      if (input.id) toggle.id = `toggle-${input.id}`;

      toggle.addEventListener('click', () => {
        const show = input.type === 'password';
        input.type = show ? 'text' : 'password';
        toggle.textContent = show ? '隐藏' : '显示';
        toggle.setAttribute('aria-label', show ? '隐藏密码' : '显示密码');
        toggle.setAttribute('aria-pressed', String(show));
        input.focus({ preventScroll: true });
        try {
          input.setSelectionRange(input.value.length, input.value.length);
        } catch (error) {
          // 个别浏览器不支持对文本框设置选区时忽略
        }
      });

      wrapper.appendChild(toggle);
    });
  }

  window.enhancePasswordFields = enhancePasswordFields;
})();
