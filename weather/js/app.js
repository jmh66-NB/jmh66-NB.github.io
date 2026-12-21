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
  const REVERSE_API = 'https://api.bigdatacloud.net/data/reverse-geocode-client';

  const STORAGE_KEYS = {
    lastPlace: 'weather-app:last-place',
    history: 'weather-app:history',
    unit: 'weather-app:unit',
  };

  const MAX_HISTORY = 6;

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
    suggestions: $('#suggestions'),
    locateBtn: $('#locate-btn'),
    unitBtn: $('#unit-btn'),
    historyBar: $('#history-bar'),
    loading: $('#loading'),
    errorCard: $('#error-card'),
    errorMessage: $('#error-message'),
    retryBtn: $('#retry-btn'),
    weatherContent: $('#weather-content'),
    hero: $('#hero'),
    stats: $('#stats'),
    hourlyList: $('#hourly-list'),
    dailyList: $('#daily-list'),
    footerPlace: $('#footer-place'),
    toast: $('#toast'),
  };

  // 定位按钮的原始图标（定位中会临时替换成加载动画）
  const locateIconHtml = els.locateBtn.innerHTML;

  const state = {
    unit: 'C',                 // 'C' 或 'F'
    data: null,                // { place, forecast, air }
    lastPlace: null,           // 最近一次请求的城市，用于“重新加载”
    requestId: 0,              // 请求序号，防止并发请求结果乱序覆盖
    suggestTimer: null,        // 输入防抖计时器
    suggestToken: 0,           // 联想请求序号，避免过期结果覆盖
    suggestions: [],           // 当前候选城市
  };

  let toastTimer = null;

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
      place.name,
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
     五、最近查看记录（localStorage）
     ============================================================ */

  function getHistory() {
    const list = loadStorage(STORAGE_KEYS.history, []);
    return Array.isArray(list) ? list.filter(isValidPlace).slice(0, MAX_HISTORY) : [];
  }

  function addToHistory(place) {
    const list = getHistory().filter((item) => placeKey(item) !== placeKey(place));
    list.unshift({
      name: place.name,
      admin1: place.admin1 || '',
      admin2: place.admin2 || '',
      country: place.country || '',
      latitude: place.latitude,
      longitude: place.longitude,
      timezone: place.timezone || 'auto',
    });
    saveStorage(STORAGE_KEYS.history, list.slice(0, MAX_HISTORY));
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
    renderHourly(forecast);
    renderDaily(daily);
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
          <h1 class="hero-name">${escapeHtml(place.name)}</h1>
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

  function renderHourly(forecast) {
    const { hourly, current, daily } = forecast;
    const times = Array.isArray(hourly.time) ? hourly.time : [];

    const currentHourKey = String(current.time || '').slice(0, 13);
    let start = times.findIndex((time) => time.slice(0, 13) === currentHourKey);
    if (start < 0) start = 0;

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
    els.weatherContent.hidden = !state.data;
    els.weatherContent.classList.toggle('is-loading', true);
  }

  function showContent() {
    els.loading.hidden = true;
    els.errorCard.hidden = true;
    els.weatherContent.hidden = false;
    els.weatherContent.classList.remove('is-loading');
  }

  function showError(message) {
    els.loading.hidden = true;
    els.errorCard.hidden = false;
    els.errorMessage.textContent = message;
    els.weatherContent.hidden = true;
    els.weatherContent.classList.remove('is-loading');
  }

  function showToast(message) {
    els.toast.textContent = message;
    els.toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      els.toast.classList.remove('show');
    }, 3000);
  }

  /* ============================================================
     八、主要流程
     ============================================================ */

  // 加载某个城市的天气（搜索、联想、历史、定位都走这里）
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

      saveStorage(STORAGE_KEYS.lastPlace, place);
      addToHistory(place);

      document.body.dataset.theme = themeFor(forecast.current.weather_code, forecast.current.is_day);

      render();
      showContent();
    } catch (error) {
      if (requestId !== state.requestId) return;
      state.data = null;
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

  function handleLocate() {
    if (!('geolocation' in navigator)) {
      showToast('当前浏览器不支持定位功能');
      return;
    }

    const setLocating = (locating) => {
      els.locateBtn.disabled = locating;
      els.locateBtn.innerHTML = locating
        ? '<span class="spinner" aria-hidden="true"></span>'
        : locateIconHtml;
    };

    setLocating(true);

    navigator.geolocation.getCurrentPosition(
      async (position) => {
        const { latitude, longitude } = position.coords;

        let place = {
          name: '我的位置',
          admin1: '',
          country: '',
          latitude,
          longitude,
          timezone: 'auto',
        };

        // 反向地理编码：坐标 → 城市名；失败时沿用“我的位置”
        try {
          const url = new URL(REVERSE_API);
          url.searchParams.set('latitude', String(latitude));
          url.searchParams.set('longitude', String(longitude));
          url.searchParams.set('localityLanguage', 'zh');
          const info = await fetchJson(url);
          const city = info.city || info.locality || info.principalSubdivision;
          if (city) {
            place = {
              name: city,
              admin1: info.principalSubdivision || '',
              country: info.countryName || '',
              latitude,
              longitude,
              timezone: 'auto',
            };
          }
        } catch (error) {
          // 使用“我的位置”兜底
        }

        setLocating(false);
        els.input.value = place.name;
        await selectPlace(place);
      },
      (error) => {
        setLocating(false);
        const messages = {
          1: '定位失败：你拒绝了位置权限',
          2: '定位失败：无法获取位置信息',
          3: '定位失败：定位超时',
        };
        showToast(messages[error.code] || '定位失败，请稍后重试');
      },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 }
    );
  }

  /* ============================================================
     九、事件绑定与初始化
     ============================================================ */

  function bindEvents() {
    els.form.addEventListener('submit', handleSubmit);
    els.input.addEventListener('input', handleInput);
    els.input.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') hideSuggestions();
    });

    els.suggestions.addEventListener('click', handleSuggestionClick);
    els.locateBtn.addEventListener('click', handleLocate);
    els.unitBtn.addEventListener('click', toggleUnit);

    els.retryBtn.addEventListener('click', () => {
      const place = state.lastPlace || loadStorage(STORAGE_KEYS.lastPlace, null) || DEFAULT_PLACE;
      selectPlace(isValidPlace(place) ? place : DEFAULT_PLACE);
    });

    els.historyBar.addEventListener('click', (event) => {
      const clearBtn = event.target.closest('[data-action="clear"]');
      if (clearBtn) {
        saveStorage(STORAGE_KEYS.history, []);
        renderHistory();
        showToast('已清空搜索记录');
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
  }

  function init() {
    // 恢复温度单位偏好
    const savedUnit = loadStorage(STORAGE_KEYS.unit, 'C');
    state.unit = savedUnit === 'F' ? 'F' : 'C';
    els.unitBtn.textContent = state.unit === 'F' ? '°F' : '°C';
    els.unitBtn.title = state.unit === 'F' ? '切换为摄氏度' : '切换为华氏度';

    bindEvents();
    renderHistory();

    // 恢复上次查看的城市，否则使用默认城市
    const savedPlace = loadStorage(STORAGE_KEYS.lastPlace, null);
    const place = isValidPlace(savedPlace) ? savedPlace : DEFAULT_PLACE;
    selectPlace(place);
  }

  init();
})();
