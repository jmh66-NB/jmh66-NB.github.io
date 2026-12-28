/* ============================================================
   知天气 · 应用逻辑
   原生 JavaScript：城市搜索、天气渲染、主题切换、本地存储
   数据来源：Open-Meteo（免费，无需密钥）
   ============================================================ */

(() => {
  'use strict';

  /* ============================================================
     一、常量
     ============================================================ */

  const GEO_API = 'https://geocoding-api.open-meteo.com/v1/search';
  const FORECAST_API = 'https://api.open-meteo.com/v1/forecast';
  const AIR_API = 'https://air-quality-api.open-meteo.com/v1/air-quality';

  const STORAGE_KEYS = {
    lastPlace: 'weather-app:last-place',
    history: 'weather-app:history',
    favorites: 'weather-app:favorites',
    unit: 'weather-app:unit',
    forecastCache: 'weather-app:forecast-cache',
    session: 'weather-app:session',
  };

  const MAX_HISTORY = 6;
  const MAX_USER_HISTORY = 20;
  const MAX_FAVORITES = 20;
  const MAX_FORECAST_CACHE = 6;

  // 首次访问且没有历史记录时默认展示的城市
  const DEFAULT_PLACE = {
    name: '北京',
    admin1: '北京市',
    country: '中国',
    latitude: 39.9075,
    longitude: 116.39723,
    timezone: 'Asia/Shanghai',
  };

  // WMO 天气代码 → 中文描述 + 图标（按白天 / 夜间区分）
  const WEATHER_CODES = {
    0: { desc: '晴', day: '☀️', night: '🌙' },
    1: { desc: '大部晴朗', day: '🌤️', night: '🌙' },
    2: { desc: '多云', day: '⛅', night: '☁️' },
    3: { desc: '阴', day: '☁️', night: '☁️' },
    45: { desc: '雾', day: '🌫️', night: '🌫️' },
    48: { desc: '雾凇', day: '🌫️', night: '🌫️' },
    51: { desc: '毛毛雨', day: '🌦️', night: '🌦️' },
    53: { desc: '毛毛雨', day: '🌦️', night: '🌦️' },
    55: { desc: '浓毛毛雨', day: '🌧️', night: '🌧️' },
    56: { desc: '冻毛毛雨', day: '🌧️', night: '🌧️' },
    57: { desc: '冻毛毛雨', day: '🌧️', night: '🌧️' },
    61: { desc: '小雨', day: '🌦️', night: '🌧️' },
    63: { desc: '中雨', day: '🌧️', night: '🌧️' },
    65: { desc: '大雨', day: '🌧️', night: '🌧️' },
    66: { desc: '冻雨', day: '🌧️', night: '🌧️' },
    67: { desc: '强冻雨', day: '🌧️', night: '🌧️' },
    71: { desc: '小雪', day: '🌨️', night: '🌨️' },
    73: { desc: '中雪', day: '🌨️', night: '🌨️' },
    75: { desc: '大雪', day: '❄️', night: '❄️' },
    77: { desc: '米雪', day: '❄️', night: '❄️' },
    80: { desc: '阵雨', day: '🌦️', night: '🌧️' },
    81: { desc: '阵雨', day: '🌧️', night: '🌧️' },
    82: { desc: '强阵雨', day: '🌧️', night: '🌧️' },
    85: { desc: '阵雪', day: '🌨️', night: '🌨️' },
    86: { desc: '强阵雪', day: '❄️', night: '❄️' },
    95: { desc: '雷阵雨', day: '⛈️', night: '⛈️' },
    96: { desc: '雷阵雨伴冰雹', day: '⛈️', night: '⛈️' },
    99: { desc: '强雷阵雨伴冰雹', day: '⛈️', night: '⛈️' },
  };

  const WIND_DIRECTIONS = ['北风', '东北风', '东风', '东南风', '南风', '西南风', '西风', '西北风'];
  const WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

  // Open-Meteo 的中文地理编码对部分国外城市数据不完整
  //（例如搜索“东京”只能搜到国内同名村庄），这里为常用国外城市补充英文搜索别名。
  const CITY_ALIASES = {
    '东京': 'Tokyo', '東京': 'Tokyo',
    '纽约': 'New York', '紐約': 'New York',
    '伦敦': 'London', '倫敦': 'London',
    '首尔': 'Seoul', '首爾': 'Seoul',
    '悉尼': 'Sydney', '雪梨': 'Sydney',
    '墨尔本': 'Melbourne', '墨爾本': 'Melbourne',
    '巴黎': 'Paris',
    '柏林': 'Berlin',
    '罗马': 'Rome', '羅馬': 'Rome',
    '米兰': 'Milan', '米蘭': 'Milan',
    '马德里': 'Madrid',
    '莫斯科': 'Moscow',
    '迪拜': 'Dubai',
    '曼谷': 'Bangkok',
    '吉隆坡': 'Kuala Lumpur',
    '新加坡': 'Singapore',
    '洛杉矶': 'Los Angeles',
    '旧金山': 'San Francisco', '舊金山': 'San Francisco',
    '芝加哥': 'Chicago',
    '西雅图': 'Seattle',
    '华盛顿': 'Washington',
    '温哥华': 'Vancouver', '溫哥華': 'Vancouver',
    '多伦多': 'Toronto', '多倫多': 'Toronto',
    '大阪': 'Osaka',
    '京都': 'Kyoto',
    '伊斯坦布尔': 'Istanbul',
    '开罗': 'Cairo',
    '开普敦': 'Cape Town',
    '奥克兰': 'Auckland',
    '布里斯班': 'Brisbane',
    '里约热内卢': 'Rio de Janeiro',
    '圣保罗': 'Sao Paulo',
    '墨西哥城': 'Mexico City',
  };

  // 地理编码返回的繁体 / 特殊译名 → 简体常用名
  const PLACE_NAME_FIXES = {
    '東京': '东京',
    '紐約': '纽约',
    '紐約市': '纽约',
    '倫敦': '伦敦',
    '首爾': '首尔',
    '首爾特別市': '首尔',
    '雪梨': '悉尼',
    '杜拜': '迪拜',
    '羅馬': '罗马',
    '米蘭': '米兰',
    '馬德里': '马德里',
    '溫哥華': '温哥华',
    '多倫多': '多伦多',
    '墨爾本': '墨尔本',
  };

  const COUNTRY_NAME_FIXES = {
    '中华人民共和国': '中国',
    "People's Republic of China": '中国',
  };

  /* ============================================================
     二、DOM 引用与状态
     ============================================================ */

  const $ = (selector) => document.querySelector(selector);

  const els = {
    form: $('#search-form'),
    input: $('#search-input'),
    accountBtn: $('#account-btn'),
    accountLabel: $('#account-label'),
    suggestions: $('#suggestions'),
    unitBtn: $('#unit-btn'),
    favoritesBar: $('#favorites-bar'),
    historyBar: $('#history-bar'),
    loading: $('#loading'),
    errorCard: $('#error-card'),
    errorMessage: $('#error-message'),
    retryBtn: $('#retry-btn'),
    weatherContent: $('#weather-content'),
    hero: $('#hero'),
    stats: $('#stats'),
    hourlyChart: $('#hourly-chart'),
    hourlyList: $('#hourly-list'),
    dailyList: $('#daily-list'),
    footerPlace: $('#footer-place'),
    offlineBanner: $('#offline-banner'),
    offlineText: $('#offline-text'),
    offlineRetry: $('#offline-retry'),
    installBtn: $('#install-btn'),
    authDialog: $('#auth-dialog'),
    authClose: $('#auth-close'),
    authGuestView: $('#auth-guest-view'),
    authUserView: $('#auth-user-view'),
    authTitle: $('#auth-title'),
    authTabLogin: $('#auth-tab-login'),
    authTabRegister: $('#auth-tab-register'),
    authForm: $('#auth-form'),
    authFormView: $('#auth-form-view'),
    authEmail: $('#auth-email'),
    authPassword: $('#auth-password'),
    authPasswordHint: $('#auth-password-hint'),
    authConfirmField: $('#auth-confirm-field'),
    authConfirm: $('#auth-confirm'),
    authError: $('#auth-error'),
    authSubmit: $('#auth-submit'),
    authVerifyView: $('#auth-verify-view'),
    authVerifyEmail: $('#auth-verify-email'),
    authVerifyMessage: $('#auth-verify-message'),
    authResend: $('#auth-resend'),
    authBackLogin: $('#auth-back-login'),
    authUserEmail: $('#auth-user-email'),
    authLogout: $('#auth-logout'),
    authPasswordToggle: $('#auth-password-toggle'),
    authPasswordForm: $('#auth-password-form'),
    authCurrentPassword: $('#auth-current-password'),
    authNewPassword: $('#auth-new-password'),
    authNewPasswordConfirm: $('#auth-new-password-confirm'),
    authPasswordError: $('#auth-password-error'),
    authPasswordSubmit: $('#auth-password-submit'),
    authPasswordCancel: $('#auth-password-cancel'),
    toast: $('#toast'),
  };

  const WeatherApi = window.WeatherApi || null;

  const state = {
    unit: 'C',                 // 'C' 或 'F'
    data: null,                // { place, forecast, air }
    lastPlace: null,           // 最近一次请求的城市，用于“重新加载”
    requestId: 0,              // 请求序号，防止并发请求结果乱序覆盖
    suggestTimer: null,        // 输入防抖计时器
    suggestToken: 0,           // 联想请求序号，避免过期结果覆盖
    suggestions: [],           // 当前候选城市
    installPrompt: null,       // beforeinstallprompt 事件对象
    usingCache: false,         // 当前是否在展示缓存数据
    savedAt: null,             // 当前数据写入缓存的时间
    favorites: [],             // 当前生效的收藏列表（游客本地或云端）
    history: [],               // 当前生效的最近查看列表
    user: null,                // 已登录用户
    token: null,               // 会话令牌
    authMode: 'login',         // 'login' 或 'register'
    authPending: false,        // 登录/注册请求进行中
    pendingVerificationEmail: null, // 等待验证邮箱的地址
    resendCooldownUntil: 0,    // 重发验证邮件的前端冷却截止时间
    passwordPending: false,    // 修改密码请求进行中
    favoritePending: false,    // 收藏同步请求进行中
  };

  let toastTimer = null;
  let resendCooldownTimer = null;
  let resendPending = false;
  let chartResizeObserver = null;
  let chartResizeTimer = null;
  let lastChartWidth = 0;

  /* ============================================================
     三、通用工具函数
     ============================================================ */

  function escapeHtml(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, (char) => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    }[char]));
  }

  // 统一的 JSON 请求封装：把网络错误、HTTP 错误转换成可读的中文提示
  async function fetchJson(url) {
    let response;
    try {
      response = await fetch(url);
    } catch (error) {
      throw new Error('网络连接失败，请检查网络后重试');
    }

    if (!response.ok) {
      let detail = '';
      try {
        const body = await response.json();
        detail = body && body.reason ? body.reason : '';
      } catch (error) {
        // 忽略响应体解析失败
      }
      throw new Error(detail ? `请求失败：${detail}` : `请求失败（HTTP ${response.status}）`);
    }

    try {
      return await response.json();
    } catch (error) {
      throw new Error('数据解析失败，请稍后重试');
    }
  }

  function loadStorage(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw == null ? fallback : JSON.parse(raw);
    } catch (error) {
      return fallback;
    }
  }

  function saveStorage(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch (error) {
      // 隐私模式或存储空间不足时静默失败，仅影响持久化
    }
  }

  /* ---------- 天气数据离线缓存 ---------- */

  function readForecastCache() {
    const map = loadStorage(STORAGE_KEYS.forecastCache, {});
    if (!map || typeof map !== 'object' || Array.isArray(map)) return {};
    return map;
  }

  function readCachedForecast(place) {
    const entry = readForecastCache()[placeKey(place)];
    if (!entry || !isValidPlace(entry.place)) return null;

    const forecast = entry.forecast;
    if (!forecast || !forecast.current || !forecast.daily || !forecast.hourly) return null;
    if (!forecast.hourly.time || !forecast.daily.time) return null;

    return entry;
  }

  function saveForecastCache(place, forecast, air) {
    const map = readForecastCache();
    map[placeKey(place)] = {
      place,
      forecast,
      air,
      savedAt: Date.now(),
    };

    // 只保留最近查看的若干个城市，避免缓存无限增长
    const keys = Object.keys(map).sort((a, b) => {
      return (Number(map[a] && map[a].savedAt) || 0) - (Number(map[b] && map[b].savedAt) || 0);
    });
    while (keys.length > MAX_FORECAST_CACHE) {
      delete map[keys.shift()];
    }

    saveStorage(STORAGE_KEYS.forecastCache, map);
  }

  function formatSavedAt(timestamp) {
    if (timestamp == null) return '';
    const date = new Date(Number(timestamp));
    if (Number.isNaN(date.getTime())) return '';
    const pad = (value) => String(value).padStart(2, '0');
    return `${date.getMonth() + 1}月${date.getDate()}日 ${pad(date.getHours())}:${pad(date.getMinutes())}`;
  }

  function isValidPlace(place) {
    return Boolean(
      place &&
      typeof place.name === 'string' &&
      place.name.trim() &&
      place.latitude != null &&
      place.longitude != null &&
      Number.isFinite(Number(place.latitude)) &&
      Number.isFinite(Number(place.longitude))
    );
  }

  function placeKey(place) {
    return [
      String(place.name).trim(),
      Number(place.latitude).toFixed(2),
      Number(place.longitude).toFixed(2),
    ].join('|');
  }

  function placeSubtitle(place) {
    const parts = [];

    const append = (value, skipIfSameAsName) => {
      const text = String(value || '').trim();
      if (!text) return;
      // 去掉与城市名重复的部分（例如“北京 / 北京市”）
      if (skipIfSameAsName && (text === place.name || text.startsWith(place.name) || place.name.startsWith(text))) return;
      // 去掉彼此重复的部分
      if (parts.some((part) => part === text || part.startsWith(text) || text.startsWith(part))) return;
      parts.push(text);
    };

    append(place.admin1, true);
    append(place.admin2, true);
    append(COUNTRY_NAME_FIXES[place.country] || place.country, false);

    return parts.join(' · ') || '—';
  }

  /* ---------- 温度与数值格式化 ---------- */

  function convertTemp(celsius) {
    return state.unit === 'F' ? (celsius * 9) / 5 + 32 : celsius;
  }

  function formatTemp(celsius) {
    const value = Number(celsius);
    if (celsius == null || !Number.isFinite(value)) return '--';
    return `${Math.round(convertTemp(value))}°`;
  }

  function formatTempFull(celsius) {
    const value = Number(celsius);
    if (celsius == null || !Number.isFinite(value)) return '--';
    return `${Math.round(convertTemp(value))}°${state.unit}`;
  }

  function formatNumber(value, digits = 0) {
    if (value == null || value === '') return '--';
    const num = Number(value);
    if (!Number.isFinite(num)) return '--';
    return num.toFixed(digits);
  }

  function formatPercent(value) {
    if (value == null || value === '') return '--';
    const num = Number(value);
    if (!Number.isFinite(num)) return '--';
    return `${Math.round(num)}%`;
  }

  /* ---------- 天气代码、主题与空气质量 ---------- */

  function weatherInfo(code) {
    return WEATHER_CODES[code] || { desc: '未知天气', day: '🌡️', night: '🌡️' };
  }

  // 根据天气代码与昼夜选择背景主题，对应 css/style.css 中的 body[data-theme]
  function themeFor(code, isDay) {
    if ([95, 96, 99].includes(code)) return 'thunder';
    if ([71, 73, 75, 77, 85, 86].includes(code)) return 'snow';
    if ([51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82].includes(code)) return 'rain';
    if ([45, 48].includes(code)) return 'fog';
    if ([2, 3].includes(code)) return isDay ? 'cloudy-day' : 'cloudy-night';
    return isDay ? 'clear-day' : 'clear-night';
  }

  function aqiInfo(aqi) {
    if (aqi == null || !Number.isFinite(Number(aqi))) {
      return { label: '暂无数据', color: '#9ca3af' };
    }
    const value = Number(aqi);
    if (value <= 50) return { label: '优', color: '#4ade80' };
    if (value <= 100) return { label: '良', color: '#facc15' };
    if (value <= 150) return { label: '轻度污染', color: '#fb923c' };
    if (value <= 200) return { label: '中度污染', color: '#f87171' };
    if (value <= 300) return { label: '重度污染', color: '#c084fc' };
    return { label: '严重污染', color: '#f472b6' };
  }

  function uvInfo(uv) {
    if (uv == null || !Number.isFinite(Number(uv))) return '';
    const value = Number(uv);
    if (value < 3) return '较弱';
    if (value < 6) return '中等';
    if (value < 8) return '强';
    if (value < 11) return '很强';
    return '极强';
  }

  /* ============================================================
     四、API 请求
     ============================================================ */

  // 地理编码：城市名 → 候选地点列表
  async function geocode(query) {
    const url = new URL(GEO_API);
    url.searchParams.set('name', query);
    url.searchParams.set('count', '6');
    url.searchParams.set('language', 'zh');
    url.searchParams.set('format', 'json');

    const data = await fetchJson(url);
    const results = Array.isArray(data.results) ? data.results : [];

    const seen = new Set();
    return results.map((item) => ({
      name: PLACE_NAME_FIXES[item.name] || item.name,
      admin1: item.admin1 || '',
      admin2: item.admin2 || '',
      country: item.country || '',
      latitude: item.latitude,
      longitude: item.longitude,
      timezone: item.timezone || 'auto',
    })).filter((place) => {
      const key = [place.name, place.admin1, place.admin2, place.country].join('|');
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }

  // 搜索城市：命中别名表时优先使用英文别名查询，失败或为空再退回原名
  async function searchPlaces(query) {
    const alias = CITY_ALIASES[query];
    if (alias) {
      const aliasedResults = await geocode(alias);
      if (aliasedResults.length) return aliasedResults;
    }
    return geocode(query);
  }

  // 天气预报：当前天气 + 逐小时 + 7 日
  async function fetchForecast(place) {
    const url = new URL(FORECAST_API);
    url.searchParams.set('latitude', String(place.latitude));
    url.searchParams.set('longitude', String(place.longitude));
    url.searchParams.set(
      'current',
      [
        'temperature_2m',
        'relative_humidity_2m',
        'apparent_temperature',
        'is_day',
        'precipitation',
        'weather_code',
        'wind_speed_10m',
        'wind_direction_10m',
        'surface_pressure',
      ].join(',')
    );
    url.searchParams.set('hourly', 'temperature_2m,weather_code,precipitation_probability');
    url.searchParams.set(
      'daily',
      'weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset,precipitation_probability_max,uv_index_max'
    );
    url.searchParams.set('timezone', 'auto');
    url.searchParams.set('forecast_days', '7');

    const data = await fetchJson(url);
    if (!data || !data.current || !data.daily || !data.hourly) {
      throw new Error('天气数据不完整，请稍后重试');
    }
    return data;
  }

  // 空气质量（可选数据）：失败时返回 null，不影响主天气
  async function fetchAir(place) {
    const url = new URL(AIR_API);
    url.searchParams.set('latitude', String(place.latitude));
    url.searchParams.set('longitude', String(place.longitude));
    url.searchParams.set('current', 'us_aqi,pm2_5,pm10');
    url.searchParams.set('timezone', 'auto');

    const data = await fetchJson(url);
    const current = data && data.current;
    if (!current) return null;
    return {
      aqi: current.us_aqi,
      pm25: current.pm2_5,
      pm10: current.pm10,
    };
  }

  /* ============================================================
     五、收藏与最近查看（游客本地 / 登录后云端）
     ============================================================ */

  function getUserCacheKey(userId, type) {
    return `weather-app:user:${userId}:${type}`;
  }

  function normalizeStoredPlace(place) {
    return {
      name: String(place.name).trim(),
      admin1: place.admin1 || '',
      admin2: place.admin2 || '',
      country: place.country || '',
      latitude: Number(place.latitude),
      longitude: Number(place.longitude),
      timezone: place.timezone || 'auto',
    };
  }

  function sanitizePlaceList(list, limit) {
    if (!Array.isArray(list)) return [];
    const seen = new Set();
    const result = [];

    for (const item of list) {
      if (!isValidPlace(item)) continue;
      const place = normalizeStoredPlace(item);
      const key = placeKey(place);
      if (seen.has(key)) continue;
      seen.add(key);
      result.push(place);
      if (result.length >= limit) break;
    }

    return result;
  }

  function loadGuestFavorites() {
    return sanitizePlaceList(loadStorage(STORAGE_KEYS.favorites, []), MAX_FAVORITES);
  }

  function loadGuestHistory() {
    return sanitizePlaceList(loadStorage(STORAGE_KEYS.history, []), MAX_HISTORY);
  }

  function getHistory() {
    return state.history.slice(0, MAX_HISTORY);
  }

  function getFavorites() {
    return state.favorites.slice(0, MAX_FAVORITES);
  }

  function addToHistory(place) {
    if (!isValidPlace(place)) return;

    const stored = normalizeStoredPlace(place);
    const key = placeKey(stored);
    const next = [stored, ...state.history.filter((item) => placeKey(item) !== key)];
    const limit = state.user ? MAX_USER_HISTORY : MAX_HISTORY;
    state.history = next.slice(0, limit);

    if (state.user) {
      saveStorage(getUserCacheKey(state.user.id, 'history'), state.history);
      if (WeatherApi && WeatherApi.isConfigured && state.token && navigator.onLine !== false) {
        WeatherApi.addHistory(state.token, stored).catch((error) => {
          if (error && error.status === 401) handleAuthExpired();
        });
      }
    } else {
      saveStorage(STORAGE_KEYS.history, state.history);
    }
  }

  function isFavorite(place) {
    if (!isValidPlace(place)) return false;
    const key = placeKey(place);
    return state.favorites.some((item) => placeKey(item) === key);
  }

  function favoriteButtonHtml(place) {
    const active = isFavorite(place);
    const label = active ? '取消收藏当前城市' : '收藏当前城市';
    return `<button type="button" id="favorite-btn" class="favorite-btn${active ? ' is-active' : ''}" aria-pressed="${active}" aria-label="${label}" title="${active ? '取消收藏' : '收藏城市'}">${active ? '★' : '☆'}</button>`;
  }

  function updateFavoriteButton() {
    if (!state.data) return;
    const button = els.hero.querySelector('#favorite-btn');
    if (!button) return;

    const active = isFavorite(state.data.place);
    button.classList.toggle('is-active', active);
    button.setAttribute('aria-pressed', String(active));
    button.setAttribute('aria-label', active ? '取消收藏当前城市' : '收藏当前城市');
    button.title = active ? '取消收藏' : '收藏城市';
    button.textContent = active ? '★' : '☆';
  }

  function persistFavorites() {
    const list = state.favorites.slice(0, MAX_FAVORITES);
    if (state.user) {
      saveStorage(getUserCacheKey(state.user.id, 'favorites'), list);
    } else {
      saveStorage(STORAGE_KEYS.favorites, list);
    }
  }

  function renderFavorites() {
    const list = getFavorites();
    if (!list.length) {
      els.favoritesBar.hidden = true;
      els.favoritesBar.innerHTML = '';
      return;
    }

    els.favoritesBar.hidden = false;
    els.favoritesBar.innerHTML = `
      <span class="history-label">我的收藏</span>
      ${list.map((place, index) => `
        <span class="favorite-item">
          <button type="button" class="history-chip" data-index="${index}" title="${escapeHtml(placeSubtitle(place))}">${escapeHtml(place.name)}</button>
          <button type="button" class="favorite-remove" data-remove-index="${index}" title="取消收藏" aria-label="取消收藏${escapeHtml(place.name)}">✕</button>
        </span>
      `).join('')}
    `;
  }

  function renderHistory() {
    const list = getHistory();
    if (!list.length) {
      els.historyBar.hidden = true;
      els.historyBar.innerHTML = '';
      return;
    }

    els.historyBar.hidden = false;
    els.historyBar.innerHTML = `
      <span class="history-label">最近查看</span>
      ${list.map((place, index) => (
        `<button type="button" class="history-chip" data-index="${index}">${escapeHtml(place.name)}</button>`
      )).join('')}
      <button type="button" class="history-clear" data-action="clear" title="清空记录" aria-label="清空搜索记录">✕</button>
    `;
  }

  /* ============================================================
     六、渲染
     ============================================================ */

  function render() {
    if (!state.data) return;

    const { place, forecast, air } = state.data;
    const { current, daily } = forecast;

    renderHero(place, current, daily);
    renderStats(current, daily, air);
    renderChart(forecast);
    renderHourly(forecast);
    renderDaily(daily);
    renderFavorites();
    renderHistory();

    document.title = `${place.name}天气 · 知天气`;
    els.footerPlace.textContent = `当前查看：${place.name} · 时区 ${forecast.timezone || '—'}`;
  }

  function renderHero(place, current, daily) {
    const info = weatherInfo(current.weather_code);
    const icon = current.is_day ? info.day : info.night;

    const [datePart = '', timePart = ''] = String(current.time || '').split('T');
    const [, month = '', day = ''] = datePart.split('-');
    const timeText = timePart.slice(0, 5);
    const updatedText = month && day && timeText
      ? `${Number(month)}月${Number(day)}日 ${timeText} 更新`
      : '';

    els.hero.innerHTML = `
      <div class="hero-top">
        <div>
          <div class="hero-name-row">
            <h1 class="hero-name">${escapeHtml(place.name)}</h1>
            ${favoriteButtonHtml(place)}
          </div>
          <p class="hero-sub">${escapeHtml(placeSubtitle(place))}</p>
        </div>
        ${updatedText ? `<span class="hero-updated">当地时间 ${escapeHtml(updatedText)}</span>` : ''}
      </div>
      <div class="hero-body">
        <div class="hero-temp">
          <span class="temp-value">${formatTemp(current.temperature_2m).replace('°', '')}</span>
          <span class="temp-unit">°${state.unit}</span>
        </div>
        <div class="hero-weather">
          <span class="hero-icon" aria-hidden="true">${icon}</span>
          <div>
            <div class="hero-desc">${info.desc}</div>
            <div class="hero-range">最高 ${formatTemp(daily.temperature_2m_max[0])} · 最低 ${formatTemp(daily.temperature_2m_min[0])}</div>
          </div>
        </div>
      </div>
      <div class="hero-foot">
        <span>体感温度 <strong>${formatTempFull(current.apparent_temperature)}</strong></span>
        <span>今日降水概率 <strong>${formatPercent(daily.precipitation_probability_max[0])}</strong></span>
      </div>
    `;
  }

  function renderStats(current, daily, air) {
    const windDeg = Number(current.wind_direction_10m) || 0;
    const windName = WIND_DIRECTIONS[Math.round(windDeg / 45) % 8];
    const uv = daily.uv_index_max ? daily.uv_index_max[0] : null;
    const aqi = air && air.aqi != null ? air.aqi : null;
    const airInfo = aqiInfo(aqi);

    const stats = [
      {
        icon: '💧',
        label: '相对湿度',
        value: formatNumber(current.relative_humidity_2m, 0),
        unit: '%',
        sub: '',
      },
      {
        icon: '💨',
        label: '风速',
        value: formatNumber(current.wind_speed_10m, 1),
        unit: 'km/h',
        sub: `<span class="wind-arrow" style="transform: rotate(${(windDeg + 180) % 360}deg)">↑</span>${escapeHtml(windName)}`,
      },
      {
        icon: '🧭',
        label: '气压',
        value: formatNumber(current.surface_pressure, 0),
        unit: 'hPa',
        sub: '',
      },
      {
        icon: '🌧️',
        label: '当前降水',
        value: formatNumber(current.precipitation, 1),
        unit: 'mm',
        sub: '',
      },
      {
        icon: '🕶️',
        label: '紫外线指数',
        value: formatNumber(uv, 1),
        unit: '',
        sub: escapeHtml(uvInfo(uv)),
      },
      {
        icon: '🍃',
        label: '空气质量 (AQI)',
        value: aqi == null ? '--' : String(Math.round(Number(aqi))),
        unit: '',
        sub: `<span class="aqi-dot" style="background:${airInfo.color}"></span>${escapeHtml(airInfo.label)}`,
      },
    ];

    els.stats.innerHTML = stats.map((item) => `
      <div class="stat">
        <div class="stat-top">
          <span class="stat-icon" aria-hidden="true">${item.icon}</span>
          <span>${item.label}</span>
        </div>
        <div class="stat-value">${item.value}<span class="stat-unit">${item.unit}</span></div>
        <div class="stat-sub">${item.sub}</div>
      </div>
    `).join('');
  }

  // 判断某个小时是否处于夜间（利用当日日出 / 日落时间）
  function nightAt(timeStr, daily) {
    if (!daily || !Array.isArray(daily.time)) return false;
    const date = timeStr.slice(0, 10);
    const index = daily.time.indexOf(date);
    if (index === -1) return false;

    const sunrise = daily.sunrise ? daily.sunrise[index] : '';
    const sunset = daily.sunset ? daily.sunset[index] : '';
    if (!sunrise || !sunset) return false;

    return timeStr < sunrise || timeStr > sunset;
  }

  function getHourlyStart(forecast) {
    const times = forecast && forecast.hourly && Array.isArray(forecast.hourly.time)
      ? forecast.hourly.time
      : [];
    const currentTime = forecast && forecast.current ? forecast.current.time || '' : '';
    const currentHourKey = String(currentTime).slice(0, 13);
    const index = times.findIndex((time) => time.slice(0, 13) === currentHourKey);
    return index < 0 ? 0 : index;
  }

  // 生成一条平滑的折线路径（Catmull-Rom 转三次贝塞尔）
  function buildSmoothPath(coords) {
    if (!coords.length) return '';
    if (coords.length === 1) return `M ${coords[0].x.toFixed(1)} ${coords[0].y.toFixed(1)}`;

    let path = `M ${coords[0].x.toFixed(1)} ${coords[0].y.toFixed(1)}`;
    for (let i = 0; i < coords.length - 1; i += 1) {
      const p0 = coords[i - 1] || coords[i];
      const p1 = coords[i];
      const p2 = coords[i + 1];
      const p3 = coords[i + 2] || p2;
      const cp1x = p1.x + (p2.x - p0.x) / 6;
      const cp1y = p1.y + (p2.y - p0.y) / 6;
      const cp2x = p2.x - (p3.x - p1.x) / 6;
      const cp2y = p2.y - (p3.y - p1.y) / 6;
      path += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
    }
    return path;
  }

  // 原生 SVG 绘制未来 24 小时气温曲线与降水概率柱状图
  function renderChart(forecast) {
    if (!els.hourlyChart) return;

    const hourly = forecast && forecast.hourly ? forecast.hourly : {};
    const times = Array.isArray(hourly.time) ? hourly.time : [];
    const start = getHourlyStart(forecast);
    const end = Math.min(start + 24, times.length);

    const points = [];
    for (let i = start; i < end; i += 1) {
      const tempValue = Number(hourly.temperature_2m ? hourly.temperature_2m[i] : NaN);
      const rainValue = Number(hourly.precipitation_probability ? hourly.precipitation_probability[i] : NaN);
      points.push({
        time: times[i] || '',
        temp: Number.isFinite(tempValue) ? tempValue : null,
        rain: Number.isFinite(rainValue) ? Math.min(100, Math.max(0, rainValue)) : null,
      });
    }

    const validTemps = points.map((point) => point.temp).filter((value) => value != null);
    if (!points.length || !validTemps.length) {
      els.hourlyChart.innerHTML = '<p class="chart-empty">暂无趋势数据</p>';
      return;
    }

    // 让 viewBox 宽度等于容器实际宽度，这样文字不会随屏幕缩放变得过小
    const containerWidth = els.hourlyChart.clientWidth;
    const width = Math.round(Math.max(280, Math.min(1040, containerWidth || 720)));
    lastChartWidth = width;
    const height = width < 480 ? 200 : 220;
    const left = 44;
    const right = 14;
    const top = 14;
    const plotWidth = width - left - right;
    const xLabelsY = height - 10;
    const barsBottom = height - 28;
    const barsHeight = 30;
    const barsTop = barsBottom - barsHeight;
    const tempBottom = barsTop - 18;
    const tempTop = top;

    const minTemp = Math.min(...validTemps);
    const maxTemp = Math.max(...validTemps);
    const maxRain = points.reduce((max, point) => (point.rain != null ? Math.max(max, point.rain) : max), 0);
    const tempPad = Math.max((maxTemp - minTemp) * 0.15, 1.5);
    const yMin = minTemp - tempPad;
    const yMax = maxTemp + tempPad;

    const xFor = (index) => {
      if (points.length === 1) return left + plotWidth / 2;
      return left + (plotWidth * index) / (points.length - 1);
    };
    const yFor = (temp) => tempBottom - ((temp - yMin) / (yMax - yMin)) * (tempBottom - tempTop);

    const tempCoords = [];
    points.forEach((point, index) => {
      if (point.temp == null) return;
      tempCoords.push({ x: xFor(index), y: yFor(point.temp) });
    });

    const linePath = buildSmoothPath(tempCoords);
    const first = tempCoords[0];
    const last = tempCoords[tempCoords.length - 1];
    const areaPath = tempCoords.length > 1
      ? `${linePath} L ${last.x.toFixed(1)} ${tempBottom} L ${first.x.toFixed(1)} ${tempBottom} Z`
      : '';

    const labelCount = width < 420 ? 4 : 6;
    const labelIndexes = [];
    if (points.length <= labelCount) {
      for (let i = 0; i < points.length; i += 1) labelIndexes.push(i);
    } else {
      for (let i = 0; i < labelCount; i += 1) {
        const index = Math.round((i * (points.length - 1)) / (labelCount - 1));
        if (!labelIndexes.includes(index)) labelIndexes.push(index);
      }
    }

    const grid = [0, 0.5, 1].map((ratio) => {
      const y = tempBottom - ratio * (tempBottom - tempTop);
      const tempText = formatTemp(yMin + ratio * (yMax - yMin));
      return `
        <line class="chart-grid" x1="${left}" y1="${y.toFixed(1)}" x2="${width - right}" y2="${y.toFixed(1)}"></line>
        <text class="chart-axis-label" x="${left - 8}" y="${(y + 4).toFixed(1)}" text-anchor="end">${escapeHtml(tempText)}</text>
      `;
    }).join('');

    const barWidth = Math.max(3, Math.min(16, (plotWidth / Math.max(points.length - 1, 1)) * 0.55));
    const bars = points.map((point, index) => {
      if (point.rain == null || point.rain <= 0) return '';
      const barHeight = Math.max(1.5, (point.rain / 100) * barsHeight);
      const x = xFor(index) - barWidth / 2;
      const y = barsBottom - barHeight;
      const hour = Number(String(point.time).slice(11, 13));
      const label = index === 0 ? '现在' : `${hour}时`;
      const cls = index === 0 ? 'chart-bar is-now' : 'chart-bar';
      return `<rect class="${cls}" x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barWidth.toFixed(1)}" height="${barHeight.toFixed(1)}" rx="2"><title>${escapeHtml(`${label} · 降水概率 ${Math.round(point.rain)}%`)}</title></rect>`;
    }).join('');

    const dots = tempCoords.map((coord, index) => {
      const cls = index === 0 ? 'chart-dot is-now' : 'chart-dot';
      return `<circle class="${cls}" cx="${coord.x.toFixed(1)}" cy="${coord.y.toFixed(1)}" r="${index === 0 ? 3.4 : 2}"></circle>`;
    }).join('');

    const xLabels = labelIndexes.map((index) => {
      const point = points[index];
      const hour = Number(String(point.time).slice(11, 13));
      const label = index === 0 ? '现在' : `${hour}时`;
      return `<text class="chart-axis-label" x="${xFor(index).toFixed(1)}" y="${xLabelsY}" text-anchor="middle">${label}</text>`;
    }).join('');

    const ariaLabel = `未来24小时气温趋势：最高 ${formatTempFull(maxTemp)}，最低 ${formatTempFull(minTemp)}，最大降水概率 ${formatPercent(maxRain)}`;

    els.hourlyChart.innerHTML = `
      <div class="chart-legend" aria-hidden="true">
        <span class="chart-legend-item"><span class="legend-line"></span>气温</span>
        <span class="chart-legend-item"><span class="legend-bar"></span>降水概率</span>
      </div>
      <svg class="chart-svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="${escapeHtml(ariaLabel)}">
        <defs>
          <linearGradient id="chart-temp-area" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#ffffff" stop-opacity="0.30"></stop>
            <stop offset="100%" stop-color="#ffffff" stop-opacity="0"></stop>
          </linearGradient>
        </defs>
        ${grid}
        <line class="chart-baseline" x1="${left}" y1="${barsBottom}" x2="${width - right}" y2="${barsBottom}"></line>
        ${bars}
        ${areaPath ? `<path class="chart-temp-area" d="${areaPath}"></path>` : ''}
        ${linePath ? `<path class="chart-temp-line" d="${linePath}"></path>` : ''}
        ${dots}
        ${xLabels}
      </svg>
    `;
  }

  function setupChartResize() {
    if (!els.hourlyChart) return;

    if ('ResizeObserver' in window) {
      chartResizeObserver = new ResizeObserver((entries) => {
        const entry = entries[0];
        const width = entry ? Math.round(entry.contentRect.width) : 0;
        if (!width || width === lastChartWidth) return;

        clearTimeout(chartResizeTimer);
        chartResizeTimer = setTimeout(() => {
          if (state.data) renderChart(state.data.forecast);
        }, 120);
      });
      chartResizeObserver.observe(els.hourlyChart);
      return;
    }

    window.addEventListener('resize', () => {
      clearTimeout(chartResizeTimer);
      chartResizeTimer = setTimeout(() => {
        if (state.data) renderChart(state.data.forecast);
      }, 150);
    });
  }

  function renderHourly(forecast) {
    const { hourly, daily } = forecast;
    const times = Array.isArray(hourly.time) ? hourly.time : [];

    const start = getHourlyStart(forecast);

    const end = Math.min(start + 24, times.length);
    const items = [];

    for (let i = start; i < end; i += 1) {
      const timeStr = times[i];
      const hour = Number(timeStr.slice(11, 13));
      const isNight = nightAt(timeStr, daily);
      const info = weatherInfo(hourly.weather_code[i]);
      const rain = hourly.precipitation_probability ? hourly.precipitation_probability[i] : null;

      items.push(`
        <div class="hour-item">
          <span class="hour-time">${i === start ? '现在' : `${hour}时`}</span>
          <span class="hour-icon" aria-hidden="true">${isNight ? info.night : info.day}</span>
          <span class="hour-temp">${formatTemp(hourly.temperature_2m[i])}</span>
          <span class="hour-rain">${rain == null ? '' : `💧 ${Math.round(Number(rain))}%`}</span>
        </div>
      `);
    }

    els.hourlyList.innerHTML = items.join('') || '<p class="suggestion-empty">暂无逐小时数据</p>';
    els.hourlyList.scrollLeft = 0;
  }

  function renderDaily(daily) {
    const times = Array.isArray(daily.time) ? daily.time : [];
    if (!times.length) {
      els.dailyList.innerHTML = '<p class="suggestion-empty">暂无 7 日预报数据</p>';
      return;
    }

    const mins = daily.temperature_2m_min || [];
    const maxs = daily.temperature_2m_max || [];
    const minAll = Math.min(...mins);
    const maxAll = Math.max(...maxs);
    const span = maxAll - minAll || 1;

    const rows = times.map((date, i) => {
      const dateObj = new Date(`${date}T00:00:00`);
      const dayLabel = i === 0 ? '今天' : i === 1 ? '明天' : WEEKDAYS[dateObj.getDay()];
      const info = weatherInfo(daily.weather_code[i]);
      const min = mins[i];
      const max = maxs[i];

      // 温度区间条：根据 7 天整体最低/最高温计算相对位置
      const left = ((min - minAll) / span) * 100;
      const width = Math.max(((max - min) / span) * 100, 6);
      const safeLeft = Math.min(Math.max(left, 0), 100 - width);
      const rain = daily.precipitation_probability_max ? daily.precipitation_probability_max[i] : null;

      return `
        <div class="day-row">
          <div class="day-name">${dayLabel}<small>${date.slice(5).replace('-', '/')}</small></div>
          <span class="day-icon" aria-hidden="true">${info.day}</span>
          <span class="day-desc">${info.desc}</span>
          <span class="day-rain">${rain == null ? '' : `💧 ${Math.round(Number(rain))}%`}</span>
          <span class="day-min">${formatTemp(min)}</span>
          <div class="day-bar" aria-hidden="true"><span style="left:${safeLeft.toFixed(1)}%;width:${width.toFixed(1)}%"></span></div>
          <span class="day-max">${formatTemp(max)}</span>
        </div>
      `;
    });

    els.dailyList.innerHTML = rows.join('');
  }

  /* ---------- 搜索联想 ---------- */

  function hideSuggestions() {
    state.suggestToken += 1;
    state.suggestions = [];
    els.suggestions.hidden = true;
    els.suggestions.innerHTML = '';
  }

  function renderSuggestions(list) {
    if (!list.length) {
      els.suggestions.innerHTML = '<li class="suggestion-empty">没有找到相关城市</li>';
      els.suggestions.hidden = false;
      return;
    }

    els.suggestions.innerHTML = list.map((place, index) => `
      <li>
        <button type="button" class="suggestion" data-index="${index}">
          <span class="suggestion-name">${escapeHtml(place.name)}</span>
          <span class="suggestion-sub">${escapeHtml(placeSubtitle(place))}</span>
        </button>
      </li>
    `).join('');
    els.suggestions.hidden = false;
  }

  function handleInput() {
    const query = els.input.value.trim();
    clearTimeout(state.suggestTimer);

    if (query.length < 2) {
      hideSuggestions();
      return;
    }

    const token = ++state.suggestToken;
    state.suggestTimer = setTimeout(async () => {
      try {
        const results = await searchPlaces(query);
        if (token !== state.suggestToken || els.input.value.trim() !== query) return;
        state.suggestions = results;
        renderSuggestions(results);
      } catch (error) {
        if (token === state.suggestToken) hideSuggestions();
      }
    }, 300);
  }

  function handleSuggestionClick(event) {
    const button = event.target.closest('button[data-index]');
    if (!button) return;

    const place = state.suggestions[Number(button.dataset.index)];
    if (!isValidPlace(place)) return;

    els.input.value = place.name;
    hideSuggestions();
    els.input.blur();
    selectPlace(place);
  }

  /* ============================================================
     七、加载 / 错误 / 提示状态
     ============================================================ */

  function showLoading() {
    els.loading.hidden = false;
    els.errorCard.hidden = true;
    els.offlineBanner.hidden = true;
    els.weatherContent.hidden = !state.data;
    els.weatherContent.classList.toggle('is-loading', true);
  }

  function showContent() {
    els.loading.hidden = true;
    els.errorCard.hidden = true;
    els.offlineBanner.hidden = true;
    els.weatherContent.hidden = false;
    els.weatherContent.classList.remove('is-loading');
  }

  function showError(message) {
    els.loading.hidden = true;
    els.errorCard.hidden = false;
    els.offlineBanner.hidden = true;
    els.errorMessage.textContent = message;
    els.weatherContent.hidden = true;
    els.weatherContent.classList.remove('is-loading');
  }

  function showOfflineBanner(savedAt, isOffline) {
    const timeText = formatSavedAt(savedAt);
    const modeText = isOffline ? '离线模式' : '更新失败';
    els.offlineText.textContent = timeText
      ? `${modeText} · 正在显示 ${timeText} 的缓存数据`
      : `${modeText} · 正在显示上次缓存数据`;
    els.offlineBanner.hidden = false;
  }

  function showCachedContent(savedAt, isOffline) {
    els.loading.hidden = true;
    els.errorCard.hidden = true;
    els.weatherContent.hidden = false;
    els.weatherContent.classList.remove('is-loading');
    showOfflineBanner(savedAt, isOffline);
  }

  function showToast(message, duration = 3000) {
    els.toast.textContent = message;
    els.toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      els.toast.classList.remove('show');
    }, duration);
  }

  /* ============================================================
     八、主要流程
     ============================================================ */

  // 加载某个城市的天气（搜索、联想、历史都走这里）
  async function selectPlace(place) {
    if (!isValidPlace(place)) {
      showToast('城市信息无效，请重新搜索');
      return;
    }

    const requestId = ++state.requestId;
    state.lastPlace = place;
    showLoading();

    try {
      // 天气与空气质量并行请求；空气质量失败不影响主天气
      const [forecastResult, airResult] = await Promise.allSettled([
        fetchForecast(place),
        fetchAir(place),
      ]);

      if (forecastResult.status === 'rejected') {
        throw forecastResult.reason;
      }
      if (requestId !== state.requestId) return;

      const forecast = forecastResult.value;
      const air = airResult.status === 'fulfilled' ? airResult.value : null;

      state.data = { place, forecast, air };
      state.usingCache = false;
      state.savedAt = Date.now();

      saveForecastCache(place, forecast, air);
      saveStorage(STORAGE_KEYS.lastPlace, place);
      addToHistory(place);

      document.body.dataset.theme = themeFor(forecast.current.weather_code, forecast.current.is_day);

      showContent();
      render();
    } catch (error) {
      if (requestId !== state.requestId) return;

      // 有缓存时优先展示缓存数据，让断网或接口异常时仍能看到上次天气
      const cached = readCachedForecast(place);
      if (cached) {
        state.data = {
          place: cached.place,
          forecast: cached.forecast,
          air: cached.air,
        };
        state.usingCache = true;
        state.savedAt = cached.savedAt;

        saveStorage(STORAGE_KEYS.lastPlace, cached.place);
        addToHistory(cached.place);

        document.body.dataset.theme = themeFor(cached.forecast.current.weather_code, cached.forecast.current.is_day);

        showCachedContent(cached.savedAt, navigator.onLine === false);
        render();
        return;
      }

      state.data = null;
      state.usingCache = false;
      state.savedAt = null;
      showError(error && error.message ? error.message : '加载天气失败，请稍后重试');
    }
  }

  async function handleSubmit(event) {
    event.preventDefault();
    const query = els.input.value.trim();

    if (!query) {
      els.input.focus();
      showToast('请输入城市名称');
      return;
    }

    clearTimeout(state.suggestTimer);
    hideSuggestions();

    try {
      const results = await searchPlaces(query);
      if (els.input.value.trim() !== query) return;

      if (!results.length) {
        showToast(`没有找到「${query}」，换个关键词试试`);
        return;
      }

      els.input.value = results[0].name;
      els.input.blur();
      await selectPlace(results[0]);
    } catch (error) {
      showToast(error && error.message ? error.message : '搜索失败，请稍后重试');
    }
  }

  function toggleUnit() {
    state.unit = state.unit === 'C' ? 'F' : 'C';
    saveStorage(STORAGE_KEYS.unit, state.unit);
    els.unitBtn.textContent = state.unit === 'F' ? '°F' : '°C';
    els.unitBtn.title = state.unit === 'F' ? '切换为摄氏度' : '切换为华氏度';
    if (state.data) render();
    showToast(state.unit === 'F' ? '已切换为华氏度 (°F)' : '已切换为摄氏度 (°C)');
  }

  /* ============================================================
     十、账户、收藏与云端同步
     ============================================================ */

  function isValidEmailClient(value) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
  }

  function isStrongPasswordClient(value) {
    return (
      typeof value === 'string' &&
      value.length >= 8 &&
      value.length <= 128 &&
      /[A-Za-z]/.test(value) &&
      /[0-9]/.test(value)
    );
  }

  function updateAuthUi() {
    const configured = Boolean(WeatherApi && WeatherApi.isConfigured);
    els.accountBtn.hidden = !configured;

    if (!configured) {
      els.authGuestView.hidden = false;
      els.authUserView.hidden = true;
      return;
    }

    const loggedIn = Boolean(state.user);
    els.accountLabel.textContent = loggedIn ? '账户' : '登录';
    els.accountBtn.title = loggedIn
      ? `已登录：${state.user.email || state.user.displayName || ''}`
      : '登录 / 注册';
    els.accountBtn.setAttribute('aria-label', loggedIn ? '打开账户' : '登录或注册');
    els.accountBtn.classList.toggle('is-logged-in', loggedIn);
    els.authGuestView.hidden = loggedIn;
    els.authUserView.hidden = !loggedIn;

    if (loggedIn) {
      els.authUserEmail.textContent = state.user.email || state.user.displayName || '';
    }
  }

  function showAuthError(message) {
    els.authError.textContent = message;
    els.authError.hidden = false;
  }

  function hideAuthError() {
    els.authError.hidden = true;
    els.authError.textContent = '';
  }

  function setAuthBusy(busy) {
    els.authSubmit.disabled = busy;
    els.authLogout.disabled = busy;
    els.authSubmit.textContent = busy
      ? '请稍候…'
      : (state.authMode === 'register' ? '注册' : '登录');
  }

  function setAuthMode(mode) {
    state.authMode = mode === 'register' ? 'register' : 'login';
    const register = state.authMode === 'register';

    els.authTitle.textContent = register ? '注册知天气' : '登录知天气';
    els.authTabLogin.classList.toggle('is-active', !register);
    els.authTabRegister.classList.toggle('is-active', register);
    els.authTabLogin.setAttribute('aria-selected', String(!register));
    els.authTabRegister.setAttribute('aria-selected', String(register));
    els.authConfirmField.hidden = !register;
    els.authConfirm.required = register;
    els.authPasswordHint.hidden = !register;
    els.authPassword.placeholder = register ? '8–128 位，含字母和数字' : '输入密码';
    els.authPassword.autocomplete = register ? 'new-password' : 'current-password';

    if (!state.authPending) {
      els.authSubmit.textContent = register ? '注册' : '登录';
    }
    hideAuthError();
  }

  function updateResendButton() {
    const remaining = Math.max(0, Math.ceil((state.resendCooldownUntil - Date.now()) / 1000));
    if (resendPending) {
      els.authResend.disabled = true;
      els.authResend.textContent = '发送中…';
      return;
    }
    if (remaining > 0) {
      els.authResend.disabled = true;
      els.authResend.textContent = `已发送，${remaining} 秒后可重发`;
      return;
    }
    els.authResend.disabled = !state.pendingVerificationEmail;
    els.authResend.textContent = '重新发送验证邮件';
  }

  function stopResendCooldownTimer() {
    if (resendCooldownTimer) {
      clearInterval(resendCooldownTimer);
      resendCooldownTimer = null;
    }
  }

  function resetResendCooldown() {
    stopResendCooldownTimer();
    state.resendCooldownUntil = 0;
  }

  function startResendCooldown() {
    state.resendCooldownUntil = Date.now() + 60 * 1000;
    stopResendCooldownTimer();
    updateResendButton();
    resendCooldownTimer = setInterval(() => {
      updateResendButton();
      if (Date.now() >= state.resendCooldownUntil) {
        stopResendCooldownTimer();
        updateResendButton();
      }
    }, 1000);
  }

  function showVerifyMessage(message) {
    els.authVerifyMessage.textContent = message || '';
    els.authVerifyMessage.hidden = !message;
  }

  function showVerifyView(email, message) {
    if (state.pendingVerificationEmail !== email) {
      resetResendCooldown();
    }
    state.pendingVerificationEmail = email;
    els.authPassword.value = '';
    els.authConfirm.value = '';
    hideAuthError();
    els.authFormView.hidden = true;
    els.authVerifyView.hidden = false;
    els.authVerifyEmail.textContent = email;
    showVerifyMessage(message);
    updateResendButton();
  }

  function showAuthFormView() {
    state.pendingVerificationEmail = null;
    resetResendCooldown();
    els.authVerifyView.hidden = true;
    els.authFormView.hidden = false;
    showVerifyMessage('');
    updateResendButton();
  }

  function showPasswordError(message) {
    els.authPasswordError.textContent = message;
    els.authPasswordError.hidden = false;
  }

  function hidePasswordError() {
    els.authPasswordError.hidden = true;
    els.authPasswordError.textContent = '';
  }

  function setPasswordBusy(busy) {
    state.passwordPending = busy;
    els.authPasswordSubmit.disabled = busy;
    els.authPasswordToggle.disabled = busy;
    els.authCurrentPassword.disabled = busy;
    els.authNewPassword.disabled = busy;
    els.authNewPasswordConfirm.disabled = busy;
    els.authPasswordSubmit.textContent = busy ? '保存中…' : '保存新密码';
  }

  function hidePasswordForm() {
    els.authPasswordForm.reset();
    els.authPasswordForm.hidden = true;
    els.authPasswordToggle.setAttribute('aria-expanded', 'false');
    els.authPasswordToggle.textContent = '修改密码';
    hidePasswordError();
  }

  function resetAuthForm() {
    els.authForm.reset();
    showAuthFormView();
    hidePasswordForm();
    setAuthMode('login');
  }

  function openAuthDialog() {
    if (!WeatherApi || !WeatherApi.isConfigured) return;

    updateAuthUi();
    if (!state.user) resetAuthForm();
    else hidePasswordForm();

    if (typeof els.authDialog.showModal === 'function') {
      els.authDialog.showModal();
    } else {
      els.authDialog.setAttribute('open', '');
    }

    if (state.user) {
      els.authLogout.focus();
    } else {
      els.authEmail.focus();
    }
  }

  function closeAuthDialog() {
    hidePasswordForm();
    if (els.authDialog.open) {
      els.authDialog.close();
    }
  }

  function applySession(result) {
    state.token = result.token;
    state.user = result.user;
    saveStorage(STORAGE_KEYS.session, { token: result.token, user: result.user });
  }

  function loadUserListsFromCache(userId) {
    state.favorites = sanitizePlaceList(
      loadStorage(getUserCacheKey(userId, 'favorites'), []),
      MAX_FAVORITES
    );
    state.history = sanitizePlaceList(
      loadStorage(getUserCacheKey(userId, 'history'), []),
      MAX_USER_HISTORY
    );
  }

  function saveUserLists() {
    if (!state.user) return;
    saveStorage(
      getUserCacheKey(state.user.id, 'favorites'),
      state.favorites.slice(0, MAX_FAVORITES)
    );
    saveStorage(
      getUserCacheKey(state.user.id, 'history'),
      state.history.slice(0, MAX_USER_HISTORY)
    );
  }

  function setUserLists(data) {
    state.favorites = sanitizePlaceList(data && data.favorites, MAX_FAVORITES);
    state.history = sanitizePlaceList(data && data.history, MAX_USER_HISTORY);
    saveUserLists();
    renderHistory();
    renderFavorites();
    updateFavoriteButton();
  }

  function clearSessionState() {
    const userId = state.user && state.user.id;
    state.user = null;
    state.token = null;

    try {
      localStorage.removeItem(STORAGE_KEYS.session);
      if (userId) {
        localStorage.removeItem(getUserCacheKey(userId, 'favorites'));
        localStorage.removeItem(getUserCacheKey(userId, 'history'));
      }
    } catch (error) {
      // 忽略本地存储异常
    }

    state.favorites = loadGuestFavorites();
    state.history = loadGuestHistory();
    updateAuthUi();
    renderHistory();
    renderFavorites();
    updateFavoriteButton();
  }

  function handleAuthExpired() {
    const hadUser = Boolean(state.user || state.token);
    clearSessionState();
    if (hadUser) {
      showToast('登录已过期，请重新登录');
    }
  }

  async function handleAuthSuccess(result) {
    applySession(result);
    updateAuthUi();

    const guestFavorites = loadGuestFavorites();
    const guestHistory = loadGuestHistory();
    let synced = false;

    try {
      const data = await WeatherApi.sync(state.token, {
        favorites: guestFavorites,
        history: guestHistory,
      });
      setUserLists(data);
      saveStorage(STORAGE_KEYS.favorites, []);
      saveStorage(STORAGE_KEYS.history, []);
      synced = true;
    } catch (error) {
      if (error && error.status === 401) {
        handleAuthExpired();
        throw error;
      }

      try {
        const data = await WeatherApi.getData(state.token);
        setUserLists(data);
      } catch (fetchError) {
        if (fetchError && fetchError.status === 401) {
          handleAuthExpired();
          throw fetchError;
        }
        state.favorites = [];
        state.history = [];
        saveUserLists();
        renderHistory();
        renderFavorites();
        updateFavoriteButton();
      }
    }

    updateAuthUi();
    renderHistory();
    renderFavorites();
    updateFavoriteButton();

    if (state.user) {
      resetAuthForm();
      closeAuthDialog();
      showToast(
        synced
          ? '登录成功，已同步收藏与最近查看'
          : '登录成功，但访客数据同步失败，请稍后重试'
      );
    }
  }

  async function handleAuthSubmit(event) {
    event.preventDefault();
    if (state.authPending) return;
    hideAuthError();

    const email = els.authEmail.value.trim();
    const password = els.authPassword.value;
    const register = state.authMode === 'register';

    if (!isValidEmailClient(email)) {
      showAuthError('请输入有效的邮箱地址');
      els.authEmail.focus();
      return;
    }
    if (register && !isStrongPasswordClient(password)) {
      showAuthError('密码需为 8–128 位，且至少包含一个字母和一个数字');
      els.authPassword.focus();
      return;
    }
    if (!register && password.length === 0) {
      showAuthError('请输入密码');
      els.authPassword.focus();
      return;
    }
    if (register && els.authConfirm.value !== password) {
      showAuthError('两次输入的密码不一致');
      els.authConfirm.focus();
      return;
    }
    if (!WeatherApi || !WeatherApi.isConfigured) {
      showAuthError('云端服务尚未配置，请稍后再试');
      return;
    }

    state.authPending = true;
    setAuthBusy(true);

    try {
      const result = register
        ? await WeatherApi.register(email, password)
        : await WeatherApi.login(email, password);
      if (result && result.verificationRequired) {
        showVerifyView(email, '验证邮件已发送，请查收（也请看看垃圾邮件箱）。');
        return;
      }
      if (!result || !result.token || !result.user) {
        throw new Error('服务器返回的登录信息不完整，请刷新页面后重试');
      }
      await handleAuthSuccess(result);
    } catch (error) {
      if (error && error.code === 'EMAIL_NOT_VERIFIED') {
        showVerifyView(email, '这个邮箱还没有完成验证，请查收验证邮件，或点击下方重新发送。');
        return;
      }
      if (register && error && error.code === 'EMAIL_SEND_FAILED') {
        showVerifyView(email, error.message || '账号已创建，但验证邮件发送失败，请点击重新发送。');
        return;
      }
      showAuthError(error && error.message ? error.message : '操作失败，请稍后重试');
    } finally {
      state.authPending = false;
      setAuthBusy(false);
    }
  }

  async function handleResendVerification() {
    if (resendPending || state.authPending) return;
    if (!state.pendingVerificationEmail) return;
    if (state.resendCooldownUntil > Date.now()) return;
    if (!WeatherApi || !WeatherApi.isConfigured) {
      showVerifyMessage('云端服务尚未配置，请稍后再试');
      return;
    }

    const email = state.pendingVerificationEmail;
    resendPending = true;
    updateResendButton();
    showVerifyMessage('');
    try {
      const result = await WeatherApi.resendVerification(email);
      showVerifyMessage(
        result && result.message
          ? result.message
          : '如果该邮箱尚未验证，我们已发送验证邮件，请查收'
      );
      startResendCooldown();
    } catch (error) {
      showVerifyMessage(error && error.message ? error.message : '发送失败，请稍后重试');
    } finally {
      resendPending = false;
      updateResendButton();
    }
  }

  function handleBackToLogin() {
    showAuthFormView();
    setAuthMode('login');
    hideAuthError();
    els.authEmail.focus();
  }

  function handleTogglePasswordForm() {
    if (state.passwordPending) return;
    if (els.authPasswordForm.hidden) {
      hidePasswordError();
      els.authPasswordForm.hidden = false;
      els.authPasswordToggle.setAttribute('aria-expanded', 'true');
      els.authPasswordToggle.textContent = '收起修改密码';
      els.authCurrentPassword.focus();
    } else {
      hidePasswordForm();
      els.authPasswordToggle.focus();
    }
  }

  async function handlePasswordSubmit(event) {
    event.preventDefault();
    if (state.passwordPending) return;
    hidePasswordError();

    const currentPassword = els.authCurrentPassword.value;
    const newPassword = els.authNewPassword.value;
    const confirmPassword = els.authNewPasswordConfirm.value;

    if (!currentPassword) {
      showPasswordError('请输入当前密码');
      els.authCurrentPassword.focus();
      return;
    }
    if (!isStrongPasswordClient(newPassword)) {
      showPasswordError('新密码需为 8–128 位，且至少包含一个字母和一个数字');
      els.authNewPassword.focus();
      return;
    }
    if (newPassword !== confirmPassword) {
      showPasswordError('两次输入的新密码不一致');
      els.authNewPasswordConfirm.focus();
      return;
    }
    if (newPassword === currentPassword) {
      showPasswordError('新密码不能与当前密码相同');
      els.authNewPassword.focus();
      return;
    }
    if (!WeatherApi || !WeatherApi.isConfigured || !state.token) {
      handleAuthExpired();
      return;
    }

    setPasswordBusy(true);
    try {
      await WeatherApi.changePassword(state.token, currentPassword, newPassword);
      hidePasswordForm();
      showToast('密码已修改，其他设备已退出登录');
    } catch (error) {
      if (error && error.status === 401) {
        handleAuthExpired();
        return;
      }
      showPasswordError(error && error.message ? error.message : '修改密码失败，请稍后重试');
    } finally {
      setPasswordBusy(false);
    }
  }

  async function handleLogout() {
    if (state.authPending) return;
    const token = state.token;

    state.authPending = true;
    setAuthBusy(true);
    try {
      if (token && WeatherApi && WeatherApi.isConfigured) {
        try {
          await WeatherApi.logout(token);
        } catch (error) {
          // 网络异常也继续本地退出
        }
      }
      clearSessionState();
      resetAuthForm();
      closeAuthDialog();
      showToast('已退出登录');
    } finally {
      state.authPending = false;
      setAuthBusy(false);
    }
  }

  async function restoreSession() {
    if (!WeatherApi || !WeatherApi.isConfigured) {
      updateAuthUi();
      return;
    }

    const session = loadStorage(STORAGE_KEYS.session, null);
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
    loadUserListsFromCache(state.user.id);
    updateAuthUi();
    renderHistory();
    renderFavorites();
    updateFavoriteButton();

    try {
      const meResult = await WeatherApi.me(restoredToken);
      // 请求期间用户可能已退出或切换账号，旧请求不能把登录状态又写回来
      if (state.token !== restoredToken) return;

      state.user = meResult.user;
      saveStorage(STORAGE_KEYS.session, { token: restoredToken, user: state.user });
      updateAuthUi();

      const data = await WeatherApi.getData(restoredToken);
      if (state.token !== restoredToken) return;
      setUserLists(data);
    } catch (error) {
      if (state.token !== restoredToken) return;
      if (error && error.status === 401) {
        handleAuthExpired();
      } else {
        showToast('云端暂时无法连接，已显示本地缓存');
      }
      // 网络异常时保留本地缓存的登录视图
    }
  }

  async function toggleFavorite(place) {
    if (!isValidPlace(place)) return;

    const stored = normalizeStoredPlace(place);
    const key = placeKey(stored);
    const exists = state.favorites.some((item) => placeKey(item) === key);
    const cloudUser = Boolean(state.user && WeatherApi && WeatherApi.isConfigured);

    if (!exists && state.favorites.length >= MAX_FAVORITES) {
      showToast(`最多只能收藏 ${MAX_FAVORITES} 个城市`);
      return;
    }

    if (!cloudUser) {
      if (exists) {
        state.favorites = state.favorites.filter((item) => placeKey(item) !== key);
      } else {
        state.favorites = [stored, ...state.favorites].slice(0, MAX_FAVORITES);
      }
      persistFavorites();
      renderFavorites();
      updateFavoriteButton();
      return;
    }

    if (state.favoritePending) return;
    if (navigator.onLine === false) {
      showToast('离线状态下无法同步收藏');
      return;
    }

    state.favoritePending = true;
    const previous = state.favorites.slice();

    if (exists) {
      state.favorites = state.favorites.filter((item) => placeKey(item) !== key);
    } else {
      state.favorites = [stored, ...state.favorites].slice(0, MAX_FAVORITES);
    }
    persistFavorites();
    renderFavorites();
    updateFavoriteButton();

    try {
      if (exists) {
        await WeatherApi.removeFavorite(state.token, key);
      } else {
        await WeatherApi.addFavorite(state.token, stored);
      }
    } catch (error) {
      if (error && error.status === 401) {
        handleAuthExpired();
      } else {
        state.favorites = previous;
        persistFavorites();
        renderFavorites();
        updateFavoriteButton();
        showToast(error && error.message ? error.message : '收藏同步失败，请稍后重试');
      }
    } finally {
      state.favoritePending = false;
    }
  }

  async function handleFavoriteClick() {
    if (!state.data || !isValidPlace(state.data.place)) return;
    await toggleFavorite(state.data.place);
  }

  async function handleClearHistory() {
    if (state.user) {
      if (!WeatherApi || !WeatherApi.isConfigured || navigator.onLine === false) {
        showToast('离线状态下无法清空云端记录');
        return;
      }

      try {
        await WeatherApi.clearHistory(state.token);
      } catch (error) {
        if (error && error.status === 401) {
          handleAuthExpired();
        } else {
          showToast(error && error.message ? error.message : '清空失败，请稍后重试');
        }
        return;
      }

      state.history = [];
      saveStorage(getUserCacheKey(state.user.id, 'history'), []);
    } else {
      state.history = [];
      saveStorage(STORAGE_KEYS.history, []);
    }

    renderHistory();
    showToast('已清空搜索记录');
  }

  /* ============================================================
     九、事件绑定与初始化
     ============================================================ */

  function retryLastPlace() {
    const place = state.lastPlace || loadStorage(STORAGE_KEYS.lastPlace, null) || DEFAULT_PLACE;
    selectPlace(isValidPlace(place) ? place : DEFAULT_PLACE);
  }

  function setupInstallPrompt() {
    window.addEventListener('beforeinstallprompt', (event) => {
      event.preventDefault();
      state.installPrompt = event;
      els.installBtn.hidden = false;
    });

    els.installBtn.addEventListener('click', async () => {
      if (!state.installPrompt) return;

      const promptEvent = state.installPrompt;
      state.installPrompt = null;
      els.installBtn.hidden = true;
      promptEvent.prompt();

      try {
        await promptEvent.userChoice;
      } catch (error) {
        // 用户关闭安装提示时忽略
      }
    });

    window.addEventListener('appinstalled', () => {
      state.installPrompt = null;
      els.installBtn.hidden = true;
      showToast('已安装到桌面');
    });
  }

  function registerServiceWorker() {
    if (!('serviceWorker' in navigator)) return;
    if (!/^https?:$/.test(window.location.protocol)) return;

    navigator.serviceWorker.register('./sw.js').catch((error) => {
      // PWA 不可用时静默降级，不影响正常使用
    });
  }

  function bindEvents() {
    els.form.addEventListener('submit', handleSubmit);
    els.input.addEventListener('input', handleInput);
    els.input.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') hideSuggestions();
    });

    els.suggestions.addEventListener('click', handleSuggestionClick);
    els.unitBtn.addEventListener('click', toggleUnit);
    els.offlineRetry.addEventListener('click', retryLastPlace);
    els.accountBtn.addEventListener('click', openAuthDialog);
    els.authClose.addEventListener('click', closeAuthDialog);
    els.authDialog.addEventListener('click', (event) => {
      if (event.target === els.authDialog) closeAuthDialog();
    });
    els.authTabLogin.addEventListener('click', () => {
      if (!state.authPending) setAuthMode('login');
    });
    els.authTabRegister.addEventListener('click', () => {
      if (!state.authPending) setAuthMode('register');
    });
    els.authForm.addEventListener('submit', handleAuthSubmit);
    els.authLogout.addEventListener('click', handleLogout);
    els.authResend.addEventListener('click', handleResendVerification);
    els.authBackLogin.addEventListener('click', handleBackToLogin);
    els.authPasswordToggle.addEventListener('click', handleTogglePasswordForm);
    els.authPasswordForm.addEventListener('submit', handlePasswordSubmit);
    els.authPasswordCancel.addEventListener('click', () => {
      if (state.passwordPending) return;
      hidePasswordForm();
      els.authPasswordToggle.focus();
    });
    els.authDialog.addEventListener('close', hidePasswordForm);

    els.hero.addEventListener('click', (event) => {
      if (event.target.closest('#favorite-btn')) handleFavoriteClick();
    });

    els.favoritesBar.addEventListener('click', (event) => {
      const removeBtn = event.target.closest('[data-remove-index]');
      if (removeBtn) {
        const place = getFavorites()[Number(removeBtn.dataset.removeIndex)];
        if (place) toggleFavorite(place);
        return;
      }

      const chip = event.target.closest('.history-chip');
      if (!chip) return;

      const place = getFavorites()[Number(chip.dataset.index)];
      if (!place) return;

      els.input.value = place.name;
      selectPlace(place);
    });

    els.retryBtn.addEventListener('click', retryLastPlace);

    els.historyBar.addEventListener('click', (event) => {
      const clearBtn = event.target.closest('[data-action="clear"]');
      if (clearBtn) {
        handleClearHistory();
        return;
      }

      const chip = event.target.closest('.history-chip');
      if (!chip) return;

      const place = getHistory()[Number(chip.dataset.index)];
      if (!place) return;

      els.input.value = place.name;
      selectPlace(place);
    });

    // 点击搜索区域以外的地方时收起联想列表
    document.addEventListener('click', (event) => {
      if (!event.target.closest('.search-area')) hideSuggestions();
    });

    // 断网时提示当前展示的是缓存数据；恢复网络后自动刷新最近城市
    window.addEventListener('offline', () => {
      if (!state.data) return;
      state.usingCache = true;
      if (state.savedAt == null) state.savedAt = Date.now();
      showOfflineBanner(state.savedAt, true);
    });

    window.addEventListener('online', () => {
      if (state.usingCache && state.lastPlace) {
        selectPlace(state.lastPlace);
      }
    });
  }

  function init() {
    // 恢复温度单位偏好
    const savedUnit = loadStorage(STORAGE_KEYS.unit, 'C');
    state.unit = savedUnit === 'F' ? 'F' : 'C';
    els.unitBtn.textContent = state.unit === 'F' ? '°F' : '°C';
    els.unitBtn.title = state.unit === 'F' ? '切换为摄氏度' : '切换为华氏度';

    state.favorites = loadGuestFavorites();
    state.history = loadGuestHistory();

    bindEvents();
    setupChartResize();
    setupInstallPrompt();
    registerServiceWorker();
    renderFavorites();
    renderHistory();
    updateAuthUi();

    // 恢复上次查看的城市，否则使用默认城市
    const savedPlace = loadStorage(STORAGE_KEYS.lastPlace, null);
    const place = isValidPlace(savedPlace) ? savedPlace : DEFAULT_PLACE;
    selectPlace(place);
    void restoreSession();
  }

  init();
})();
