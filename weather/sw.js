/* ============================================================
   知天气 · Service Worker
   - 预缓存应用外壳，保证断网时仍能打开页面
   - 导航请求 network-first，静态资源 cache-first
   - 天气接口（跨域）不在这里缓存，数据缓存由 localStorage 负责
   发布新版本时请递增 CACHE_VERSION
   ============================================================ */

const CACHE_VERSION = 'v5';
const CACHE_PREFIX = 'weather-shell-';
const CACHE_NAME = `${CACHE_PREFIX}${CACHE_VERSION}`;

const SW_SCOPE = new URL('./', self.location.href).href;
const INDEX_URL = new URL('./index.html', SW_SCOPE).href;
const CONFIG_URL = new URL('./js/config.js', SW_SCOPE).href;

const APP_SHELL = [
  './',
  './index.html',
  './verify-email.html',
  './css/style.css',
  './js/config.js',
  './js/api.js',
  './js/app.js',
  './js/verify-email.js',
  './manifest.webmanifest',
  './assets/icons/icon-192.png',
  './assets/icons/icon-512.png',
  './assets/icons/icon-maskable-512.png',
  './assets/icons/apple-touch-icon.png',
].map((path) => new URL(path, SW_SCOPE).href);

const NAVIGATION_TIMEOUT = 4000;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys
          .filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

function fetchWithTimeout(request, timeout) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('network timeout')), timeout);
    fetch(request).then(
      (response) => {
        clearTimeout(timer);
        resolve(response);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      }
    );
  });
}

async function networkFirstNavigation(request) {
  const cache = await caches.open(CACHE_NAME);

  try {
    const response = await fetchWithTimeout(request, NAVIGATION_TIMEOUT);
    if (response && response.ok) {
      cache.put(request, response.clone());
    }
    return response;
  } catch (error) {
    const cached = (await cache.match(request)) || (await cache.match(INDEX_URL));
    if (cached) return cached;
    throw error;
  }
}

async function cacheFirst(request) {
  const cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(request);
  if (cached) return cached;

  const response = await fetch(request);
  if (response && response.ok) {
    cache.put(request, response.clone());
  }
  return response;
}

// 配置文件使用 network-first，确保以后只在 config.js 中填入后端地址时能及时生效
async function networkFirstConfig(request) {
  const cache = await caches.open(CACHE_NAME);
  try {
    const response = await fetch(request);
    if (response && response.ok) {
      cache.put(request, response.clone());
    }
    return response;
  } catch (error) {
    const cached = (await cache.match(request)) || (await cache.match(CONFIG_URL));
    if (cached) return cached;
    throw error;
  }
}

self.addEventListener('fetch', (event) => {
  const { request } = event;

  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // 跨域请求（如 Open-Meteo 天气接口）直接交给浏览器处理
  if (url.origin !== self.location.origin) return;

  // 登录会话和个人数据接口一律不缓存（Netlify 镜像上与页面同源时尤其重要）
  if (url.pathname === '/api' || url.pathname.startsWith('/api/')) return;

  if (request.mode === 'navigate') {
    event.respondWith(networkFirstNavigation(request));
    return;
  }

  if (url.href === CONFIG_URL) {
    event.respondWith(networkFirstConfig(request));
    return;
  }

  event.respondWith(cacheFirst(request));
});
