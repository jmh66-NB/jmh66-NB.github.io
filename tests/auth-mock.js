async function mockConfig(page, apiBase) {
  await page.route('**/js/config.js', (route) => {
    return route.fulfill({
      status: 200,
      contentType: 'application/javascript; charset=utf-8',
      body: `window.WEATHER_CONFIG = Object.freeze({ apiBase: ${JSON.stringify(apiBase)} });`,
    });
  });
}

function makePlace(name, latitude, longitude) {
  return {
    name,
    admin1: '测试省',
    admin2: '测试市',
    country: '中国',
    latitude,
    longitude,
    timezone: 'Asia/Shanghai',
  };
}

function createFakeApi() {
  const state = {
    users: new Map(),
    sessions: new Map(),
    favorites: new Map(),
    history: new Map(),
    calls: [],
    emails: [],
    verificationTokens: new Map(),
    passwordResetTokens: new Map(),
    emailChangeTokens: new Map(),
    nextUserId: 1,
    nextToken: 1,
    failNext: null,
  };

  const keyOf = (place) => `${place.name}|${Number(place.latitude).toFixed(2)}|${Number(place.longitude).toFixed(2)}`;
  const clone = (value) => JSON.parse(JSON.stringify(value));

  function publicUser(user) {
    return {
      id: user.id,
      email: user.email,
      displayName: user.displayName,
      avatarUrl: user.avatarUrl || null,
    };
  }

  function findUserById(id) {
    return [...state.users.values()].find((user) => user.id === id) || null;
  }

  function issueToken(user) {
    const token = `mock-token-${state.nextToken++}`;
    state.sessions.set(token, user.id);
    return token;
  }

  function ensureList(map, userId) {
    if (!map.has(userId)) map.set(userId, []);
    return map.get(userId);
  }

  function issueVerification(user) {
    const token = `mock-verify-${state.nextToken++}`;
    state.verificationTokens.set(token, { email: user.email, used: false });
    state.emails.push({ to: user.email, type: 'verify', token });
    return token;
  }

  function issuePasswordReset(user) {
    const token = `mock-reset-${state.nextToken++}`;
    state.passwordResetTokens.set(token, { email: user.email, used: false });
    state.emails.push({ to: user.email, type: 'reset', token });
    return token;
  }

  function issueEmailChange(user, newEmail) {
    const token = `mock-email-change-${state.nextToken++}`;
    state.emailChangeTokens.set(token, {
      userId: user.id,
      oldEmail: user.email,
      newEmail,
      used: false,
    });
    state.emails.push({ to: newEmail, type: 'email-change', token, oldEmail: user.email });
    return token;
  }

  function seedUser(
    email,
    password = 'password123',
    { verified = true, displayName, avatarUrl = null } = {}
  ) {
    const user = {
      id: state.nextUserId++,
      email: email.trim().toLowerCase(),
      displayName: displayName || email.split('@')[0],
      avatarUrl,
      password,
      emailVerified: verified,
    };
    state.users.set(user.email, user);
    ensureList(state.favorites, user.id);
    ensureList(state.history, user.id);
    return user;
  }

  function seedFavorites(user, places) {
    state.favorites.set(user.id, places.map(clone));
  }

  function seedHistory(user, places) {
    state.history.set(user.id, places.map(clone));
  }

  async function install(page) {
    await page.route('**/__test_api/**', async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      const path = url.pathname.replace(/^\/__test_api/, '');
      const method = request.method();

      let body = null;
      try {
        body = request.postData() ? JSON.parse(request.postData()) : null;
      } catch (error) {
        body = null;
      }

      state.calls.push({ method, path, body });

      const respond = (status, payload) => route.fulfill({
        status,
        contentType: 'application/json; charset=utf-8',
        body: payload === undefined ? '' : JSON.stringify(payload),
      });

      if (state.failNext && state.failNext.method === method && state.failNext.path === path) {
        const failure = state.failNext;
        state.failNext = null;
        return respond(failure.status, {
          error: {
            code: failure.code || 'TEST_FAILURE',
            message: failure.message || '测试失败',
          },
        });
      }

      const authHeader = request.headers().authorization || '';
      const tokenMatch = /^Bearer\s+(.+)$/i.exec(authHeader);
      const token = tokenMatch ? tokenMatch[1] : null;
      const sessionUserId = token ? state.sessions.get(token) : null;
      const user = sessionUserId != null ? findUserById(sessionUserId) : null;

      if (method === 'POST' && path === '/auth/register') {
        const email = String(body && body.email ? body.email : '').trim().toLowerCase();
        const password = String(body && body.password ? body.password : '');
        if (!email || !password) {
          return respond(400, { error: { code: 'INVALID_REQUEST', message: '参数不完整' } });
        }
        if (state.users.has(email)) {
          return respond(409, { error: { code: 'EMAIL_TAKEN', message: '这个邮箱已经注册过了' } });
        }
        const newUser = seedUser(email, password, { verified: false });
        issueVerification(newUser);
        return respond(201, { verificationRequired: true, email });
      }

      if (method === 'POST' && path === '/auth/login') {
        const email = String(body && body.email ? body.email : '').trim().toLowerCase();
        const password = String(body && body.password ? body.password : '');
        const found = state.users.get(email);
        if (!found || found.password !== password) {
          return respond(401, { error: { code: 'INVALID_CREDENTIALS', message: '邮箱或密码错误' } });
        }
        if (!found.emailVerified) {
          return respond(403, {
            error: {
              code: 'EMAIL_NOT_VERIFIED',
              message: '邮箱尚未验证，请先查收验证邮件，或重新发送验证邮件',
            },
          });
        }
        return respond(200, { token: issueToken(found), user: publicUser(found) });
      }

      if (method === 'POST' && path === '/auth/verify-email') {
        const verifyToken = String(body && body.token ? body.token : '');
        const entry = state.verificationTokens.get(verifyToken);
        const target = entry ? state.users.get(entry.email) : null;
        if (!entry || !target) {
          return respond(400, {
            error: { code: 'INVALID_VERIFICATION_TOKEN', message: '验证链接无效或已过期' },
          });
        }
        if (entry.used) {
          if (target.emailVerified) {
            return respond(200, { ok: true, verified: true, alreadyVerified: true });
          }
          return respond(400, {
            error: { code: 'INVALID_VERIFICATION_TOKEN', message: '验证链接无效或已过期' },
          });
        }
        entry.used = true;
        target.emailVerified = true;
        return respond(200, { ok: true, verified: true, alreadyVerified: false });
      }

      if (method === 'POST' && path === '/auth/resend-verification') {
        const email = String(body && body.email ? body.email : '').trim().toLowerCase();
        const found = state.users.get(email);
        if (found && !found.emailVerified) issueVerification(found);
        return respond(200, {
          ok: true,
          message: '如果该邮箱尚未验证，我们已发送验证邮件，请查收',
        });
      }

      if (method === 'POST' && path === '/auth/forgot-password') {
        const email = String(body && body.email ? body.email : '').trim().toLowerCase();
        const found = state.users.get(email);
        if (found) issuePasswordReset(found);
        return respond(200, {
          ok: true,
          message: '如果该邮箱已注册，我们已发送重置密码邮件，请查收',
        });
      }

      if (method === 'POST' && path === '/auth/reset-password') {
        const resetToken = String(body && body.token ? body.token : '');
        const newPassword = String(body && body.newPassword ? body.newPassword : '');
        const entry = state.passwordResetTokens.get(resetToken);
        const target = entry ? state.users.get(entry.email) : null;
        if (!entry || !target || entry.used) {
          return respond(400, {
            error: { code: 'INVALID_RESET_TOKEN', message: '重置链接无效或已过期' },
          });
        }
        if (
          newPassword.length < 8 ||
          newPassword.length > 128 ||
          !/[A-Za-z]/.test(newPassword) ||
          !/[0-9]/.test(newPassword)
        ) {
          return respond(400, {
            error: {
              code: 'INVALID_PASSWORD',
              message: '密码需为 8–128 位，且至少包含一个字母和一个数字',
            },
          });
        }
        if (newPassword === target.password) {
          return respond(400, {
            error: { code: 'INVALID_PASSWORD', message: '新密码不能与当前密码相同' },
          });
        }
        target.password = newPassword;
        target.emailVerified = true;
        entry.used = true;
        for (const [sessionToken, userId] of [...state.sessions.entries()]) {
          if (userId === target.id) state.sessions.delete(sessionToken);
        }
        return respond(200, { ok: true });
      }

      if (method === 'POST' && path === '/auth/password') {
        if (!user) {
          return respond(401, { error: { code: 'UNAUTHORIZED', message: '登录已过期，请重新登录' } });
        }
        const currentPassword = String(body && body.currentPassword ? body.currentPassword : '');
        const newPassword = String(body && body.newPassword ? body.newPassword : '');
        if (user.password !== currentPassword) {
          return respond(400, {
            error: { code: 'INVALID_CURRENT_PASSWORD', message: '当前密码不正确' },
          });
        }
        if (
          newPassword.length < 8 ||
          newPassword.length > 128 ||
          !/[A-Za-z]/.test(newPassword) ||
          !/[0-9]/.test(newPassword)
        ) {
          return respond(400, {
            error: {
              code: 'INVALID_PASSWORD',
              message: '密码需为 8–128 位，且至少包含一个字母和一个数字',
            },
          });
        }
        if (newPassword === currentPassword) {
          return respond(400, {
            error: { code: 'INVALID_PASSWORD', message: '新密码不能与当前密码相同' },
          });
        }
        user.password = newPassword;
        let revokedSessions = 0;
        for (const [sessionToken, userId] of [...state.sessions.entries()]) {
          if (userId === user.id && sessionToken !== token) {
            state.sessions.delete(sessionToken);
            revokedSessions += 1;
          }
        }
        return respond(200, { ok: true, revokedSessions });
      }

      if (method === 'POST' && path === '/auth/logout') {
        if (!user || !token) {
          return respond(401, { error: { code: 'UNAUTHORIZED', message: '请先登录' } });
        }
        state.sessions.delete(token);
        return respond(204);
      }

      if (method === 'GET' && path === '/auth/me') {
        if (!user) return respond(401, { error: { code: 'UNAUTHORIZED', message: '登录已过期，请重新登录' } });
        return respond(200, { user: publicUser(user) });
      }

      if (method === 'POST' && path === '/account/profile') {
        if (!user) {
          return respond(401, { error: { code: 'UNAUTHORIZED', message: '登录已过期，请重新登录' } });
        }
        const updates = {};
        if (body && body.displayName !== undefined) {
          const name = String(body.displayName).trim();
          if (!name) {
            return respond(400, { error: { code: 'INVALID_DISPLAY_NAME', message: '昵称不能为空' } });
          }
          if (Array.from(name).length > 30) {
            return respond(400, {
              error: { code: 'INVALID_DISPLAY_NAME', message: '昵称最多 30 个字符' },
            });
          }
          updates.displayName = name;
        }
        if (body && body.avatarUrl !== undefined) {
          const raw = body.avatarUrl == null ? '' : String(body.avatarUrl).trim();
          if (!raw) {
            updates.avatarUrl = null;
          } else if (raw.startsWith('preset:')) {
            const allowed = [
              'fish', 'cat', 'dog', 'panda', 'fox', 'frog',
              'owl', 'rabbit', 'bear', 'penguin', 'whale', 'dino',
            ];
            if (!allowed.includes(raw.slice('preset:'.length))) {
              return respond(400, { error: { code: 'INVALID_AVATAR', message: '头像格式不正确' } });
            }
            updates.avatarUrl = raw;
          } else {
            let parsed = null;
            try {
              parsed = new URL(raw);
            } catch (error) {
              parsed = null;
            }
            if (!parsed || parsed.protocol !== 'https:' || raw.length > 512) {
              return respond(400, {
                error: { code: 'INVALID_AVATAR', message: '头像图片链接需以 https:// 开头' },
              });
            }
            updates.avatarUrl = raw;
          }
        }
        if (!Object.keys(updates).length) {
          return respond(400, { error: { code: 'INVALID_REQUEST', message: '没有需要保存的修改' } });
        }
        Object.assign(user, updates);
        return respond(200, { user: publicUser(user) });
      }

      if (method === 'POST' && path === '/account/email') {
        if (!user) {
          return respond(401, { error: { code: 'UNAUTHORIZED', message: '登录已过期，请重新登录' } });
        }
        const newEmail = String(body && body.newEmail ? body.newEmail : '').trim().toLowerCase();
        const currentPassword = String(body && body.currentPassword ? body.currentPassword : '');
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(newEmail)) {
          return respond(400, { error: { code: 'INVALID_EMAIL', message: '请输入有效的邮箱地址' } });
        }
        if (newEmail === user.email) {
          return respond(400, {
            error: { code: 'EMAIL_UNCHANGED', message: '新邮箱不能与当前邮箱相同' },
          });
        }
        if (user.password !== currentPassword) {
          return respond(400, {
            error: { code: 'INVALID_CURRENT_PASSWORD', message: '当前密码不正确' },
          });
        }
        if (state.users.has(newEmail)) {
          return respond(409, { error: { code: 'EMAIL_TAKEN', message: '这个邮箱已经注册过了' } });
        }
        issueEmailChange(user, newEmail);
        return respond(200, {
          ok: true,
          pendingEmail: newEmail,
          message: `验证邮件已发送到 ${newEmail}，请在 24 小时内完成验证`,
        });
      }

      if (method === 'POST' && path === '/auth/verify-email-change') {
        const changeToken = String(body && body.token ? body.token : '');
        const entry = state.emailChangeTokens.get(changeToken);
        const target = entry ? findUserById(entry.userId) : null;
        if (!entry || !target) {
          return respond(400, {
            error: { code: 'INVALID_EMAIL_CHANGE_TOKEN', message: '验证链接无效或已过期' },
          });
        }
        if (target.email === entry.newEmail) {
          entry.used = true;
          return respond(200, { ok: true, changed: true, alreadyChanged: true, email: entry.newEmail });
        }
        if (entry.used || target.email !== entry.oldEmail) {
          return respond(400, {
            error: { code: 'INVALID_EMAIL_CHANGE_TOKEN', message: '验证链接无效或已过期' },
          });
        }
        if (state.users.has(entry.newEmail)) {
          return respond(409, { error: { code: 'EMAIL_TAKEN', message: '这个邮箱已经注册过了' } });
        }
        state.users.delete(target.email);
        target.email = entry.newEmail;
        state.users.set(target.email, target);
        entry.used = true;
        state.emails.push({ to: entry.oldEmail, type: 'email-changed', newEmail: entry.newEmail });
        return respond(200, {
          ok: true,
          changed: true,
          alreadyChanged: false,
          email: entry.newEmail,
        });
      }

      if (method === 'GET' && path === '/account/export') {
        if (!user) {
          return respond(401, { error: { code: 'UNAUTHORIZED', message: '登录已过期，请重新登录' } });
        }
        return respond(200, {
          exportedAt: new Date().toISOString(),
          account: {
            id: user.id,
            email: user.email,
            displayName: user.displayName,
            avatarUrl: user.avatarUrl || null,
            emailVerifiedAt: user.emailVerified ? new Date().toISOString() : null,
          },
          favorites: clone(ensureList(state.favorites, user.id)),
          history: clone(ensureList(state.history, user.id)),
          sessions: [],
        });
      }

      if (method === 'DELETE' && path === '/account') {
        if (!user) {
          return respond(401, { error: { code: 'UNAUTHORIZED', message: '登录已过期，请重新登录' } });
        }
        const password = String(body && body.password ? body.password : '');
        if (user.password !== password) {
          return respond(400, {
            error: { code: 'INVALID_CURRENT_PASSWORD', message: '密码不正确，无法注销账号' },
          });
        }
        state.users.delete(user.email);
        state.favorites.delete(user.id);
        state.history.delete(user.id);
        for (const [sessionToken, userId] of [...state.sessions.entries()]) {
          if (userId === user.id) state.sessions.delete(sessionToken);
        }
        for (const [changeToken, entry] of [...state.emailChangeTokens.entries()]) {
          if (entry.userId === user.id) state.emailChangeTokens.delete(changeToken);
        }
        for (const [verifyToken, entry] of [...state.verificationTokens.entries()]) {
          if (entry.email === user.email) state.verificationTokens.delete(verifyToken);
        }
        for (const [resetToken, entry] of [...state.passwordResetTokens.entries()]) {
          if (entry.email === user.email) state.passwordResetTokens.delete(resetToken);
        }
        return respond(200, { ok: true });
      }

      if (method === 'GET' && path === '/data') {
        if (!user) return respond(401, { error: { code: 'UNAUTHORIZED', message: '请先登录' } });
        return respond(200, {
          favorites: clone(ensureList(state.favorites, user.id)),
          history: clone(ensureList(state.history, user.id)),
        });
      }

      if (method === 'POST' && path === '/favorites') {
        if (!user) return respond(401, { error: { code: 'UNAUTHORIZED', message: '请先登录' } });
        const place = body && body.place;
        const list = ensureList(state.favorites, user.id);
        const key = keyOf(place);
        if (!list.some((item) => keyOf(item) === key)) {
          if (list.length >= 20) {
            return respond(409, { error: { code: 'FAVORITES_LIMIT', message: '最多只能收藏 20 个城市' } });
          }
          list.unshift(clone(place));
        }
        return respond(200, { favorite: clone(place) });
      }

      if (method === 'DELETE' && path === '/favorites') {
        if (!user) return respond(401, { error: { code: 'UNAUTHORIZED', message: '请先登录' } });
        const key = body && body.cityKey;
        state.favorites.set(user.id, ensureList(state.favorites, user.id).filter((item) => keyOf(item) !== key));
        return respond(204);
      }

      if (method === 'POST' && path === '/history') {
        if (!user) return respond(401, { error: { code: 'UNAUTHORIZED', message: '请先登录' } });
        const place = body && body.place;
        const list = ensureList(state.history, user.id).filter((item) => keyOf(item) !== keyOf(place));
        list.unshift(clone(place));
        state.history.set(user.id, list.slice(0, 20));
        return respond(204);
      }

      if (method === 'DELETE' && path === '/history') {
        if (!user) return respond(401, { error: { code: 'UNAUTHORIZED', message: '请先登录' } });
        state.history.set(user.id, []);
        return respond(204);
      }

      if (method === 'POST' && path === '/sync') {
        if (!user) return respond(401, { error: { code: 'UNAUTHORIZED', message: '请先登录' } });
        const favoriteList = ensureList(state.favorites, user.id);
        for (const incoming of (body && body.favorites) || []) {
          const key = keyOf(incoming);
          if (!favoriteList.some((item) => keyOf(item) === key) && favoriteList.length < 20) {
            favoriteList.unshift(clone(incoming));
          }
        }

        const incomingHistory = (body && body.history) || [];
        const existingHistory = ensureList(state.history, user.id);
        const mergedHistory = [];
        const seen = new Set();
        for (const item of [...incomingHistory, ...existingHistory]) {
          const key = keyOf(item);
          if (seen.has(key)) continue;
          seen.add(key);
          mergedHistory.push(clone(item));
          if (mergedHistory.length >= 20) break;
        }
        state.history.set(user.id, mergedHistory);

        return respond(200, {
          favorites: clone(favoriteList),
          history: clone(mergedHistory),
        });
      }

      return respond(404, { error: { code: 'NOT_FOUND', message: '接口不存在' } });
    });
  }

  return {
    state,
    install,
    seedUser,
    seedFavorites,
    seedHistory,
    latestEmail(email, type) {
      const target = String(email).trim().toLowerCase();
      for (let i = state.emails.length - 1; i >= 0; i -= 1) {
        if (state.emails[i].to === target && (!type || state.emails[i].type === type)) {
          return state.emails[i];
        }
      }
      return null;
    },
  };
}

module.exports = {
  mockConfig,
  makePlace,
  createFakeApi,
};
