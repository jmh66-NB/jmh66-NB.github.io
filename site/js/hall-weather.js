(() => {
  'use strict';

  const placeKey = 'weather-app:last-place';
  const forecastKey = 'weather-app:forecast-cache';
  const unitKey = 'weather-app:unit';
  const hallKey = 'arcade:current-weather';
  const fallback = { name: '北京', latitude: 39.9075, longitude: 116.39723 };
  const ttl = 15 * 60 * 1000;
  const root = document.documentElement;
  const image = document.querySelector('.hero-art');
  const label = document.getElementById('conditions-text');
  const weatherIcon = document.querySelector('#weather-btn use');
  const mode = document.getElementById('weather-mode');
  const effects = document.getElementById('weather-fx');
  let automatic = 'sun';
  let timer, pending;

  function read(key) {
    try { return JSON.parse(localStorage.getItem(key)); }
    catch { return null; }
  }

  function city() {
    const place = read(placeKey);
    if (typeof place?.name !== 'string' || !place.name.trim() ||
        place.latitude == null || place.longitude == null ||
        !(Math.abs(place.latitude) <= 90 && Math.abs(place.longitude) <= 180)) return fallback;
    return { name: place.name.trim(), latitude: Number(place.latitude), longitude: Number(place.longitude) };
  }

  // WMO categories used by the weather page. Keep precipitation visible after sunset.
  function scene(current) {
    const code = current.weather_code;
    if ([95, 96, 99].includes(code)) return ['storm', '雷雨'];
    if ([71, 73, 75, 77, 85, 86].includes(code)) return ['snow', '雪'];
    if ([51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82].includes(code)) return ['rain', '雨'];
    if ([45, 48].includes(code)) return ['cloud', '雾'];
    if (code === 3) return ['cloud', '阴'];
    if (code === 2) return ['cloud', '多云'];
    if (code === 0 || code === 1) return [current.is_day ? 'sun' : 'night', code ? '大部晴朗' : '晴'];
    return null;
  }

  function paint() {
    const style = mode.value === 'auto' ? automatic : mode.value;
    if (root.dataset.weather === style) return;
    root.dataset.weather = style;
    image.src = './assets/arcade/sky' + (style === 'sun' ? '' : '-' + style) + '.webp';
    const count = { sun: 12, cloud: 16, snow: 45, rain: 55, storm: 65, night: 26 }[style];
    const particles = document.createDocumentFragment();
    for (let i = 0; i < count; i++) {
      const particle = document.createElement('i');
      particle.style.left = Math.random() * 100 + '%';
      particle.style.animationDelay = -Math.random() * 16 + 's';
      particle.style.setProperty('--speed', 0.7 + Math.random() * 0.7);
      particles.append(particle);
    }
    effects.replaceChildren(particles);
    document.querySelector('meta[name="theme-color"]').content = getComputedStyle(root).getPropertyValue('--surface').trim();
  }

  function usable(data) {
    return Number.isFinite(data?.temperature_2m) &&
      [0, 1].includes(data.is_day) && scene(data) !== null;
  }

  function display(place, current) {
    const fahrenheit = read(unitKey) === 'F';
    const [style, description] = scene(current);
    const temp = Math.round(fahrenheit ? current.temperature_2m * 1.8 + 32 : current.temperature_2m);
    label.textContent = place.name + ' · ' + description + ' ' + temp + (fahrenheit ? '°F' : '°C');
    weatherIcon.setAttribute('href', '#icon-' + style);
    automatic = style;
    paint();
  }

  async function refresh() {
    clearTimeout(timer);
    pending?.abort();
    const controller = new AbortController();
    pending = controller;
    const place = city();
    const id = [place.name, place.latitude.toFixed(2), place.longitude.toFixed(2)].join('|');
    const forecast = read(forecastKey)?.[id];
    const last = read(hallKey);
    const cached = [
      { savedAt: forecast?.savedAt, current: forecast?.forecast?.current },
      last?.id === id ? last : null,
    ].filter(entry => usable(entry?.current) && Number.isFinite(entry.savedAt) &&
      entry.savedAt <= Date.now() && Date.now() - entry.savedAt < ttl)
      .sort((a, b) => b.savedAt - a.savedAt)[0];
    if (cached) {
      display(place, cached.current);
      timer = setTimeout(refresh, Math.max(1000, ttl - (Date.now() - cached.savedAt)));
      return;
    }

    label.textContent = place.name + ' · 获取天气中';
    const deadline = setTimeout(() => controller.abort(), 6500);
    try {
      const url = new URL('https://api.open-meteo.com/v1/forecast');
      url.search = new URLSearchParams({
        latitude: place.latitude, longitude: place.longitude,
        current: 'temperature_2m,weather_code,is_day', timezone: 'auto',
      });
      const response = await fetch(url, { signal: controller.signal, credentials: 'omit' });
      if (!response.ok) throw new Error('weather unavailable');
      const { current } = await response.json();
      if (pending !== controller) return;
      if (!usable(current)) throw new Error('invalid weather');
      display(place, current);
      try { localStorage.setItem(hallKey, JSON.stringify({ id, savedAt: Date.now(), current })); }
      catch { /* The current page also works with storage disabled. */ }
      timer = setTimeout(refresh, ttl);
    } catch {
      if (pending !== controller) return;
      weatherIcon.setAttribute('href', '#icon-forecast');
      label.textContent = place.name + ' · 天气暂不可用';
      const hour = new Date().getHours();
      automatic = hour < 6 || hour >= 19 ? 'night' : 'sun';
      paint();
      timer = setTimeout(refresh, 3 * 60 * 1000);
    } finally {
      clearTimeout(deadline);
    }
  }

  mode.value = 'auto';
  mode.closest('label').hidden = false;
  mode.addEventListener('change', paint);
  window.addEventListener('online', refresh);
  window.addEventListener('pageshow', event => { if (event.persisted) refresh(); });
  window.addEventListener('storage', event => {
    if ([placeKey, unitKey, forecastKey, null].includes(event.key)) refresh();
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) refresh();
    else clearTimeout(timer);
  });
  refresh();
})();
