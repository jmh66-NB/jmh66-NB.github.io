// 川师大官网 Demo 的新闻接口：/sicnu-api/*
// 独立函数而不是塞进主站 api.mjs，是为了与既有 /api/* 完全隔开：
// 这是演示性质的模块，路由、鉴权、数据表都是自己的，互不影响。
import { ApiError } from '../lib/http.mjs';
import {
  SICNU_CATEGORIES,
  createNews,
  deleteNews,
  getPublishedNews,
  listAllNews,
  listPublishedNews,
  updateNews,
} from '../lib/sicnu-news.mjs';
import { checkAdminPassword, issueAdminToken, requireAdmin } from '../lib/sicnu-auth.mjs';

const ALLOWED_ORIGINS = [
  'https://jmh66-nb.github.io',
  'http://localhost:8139',
  'http://127.0.0.1:8139',
  'http://localhost:8142',
  'http://127.0.0.1:8142',
];

function corsHeaders(request) {
  const origin = (request.headers.get('origin') || '').replace(/\/+$/, '').toLowerCase();
  const headers = { Vary: 'Origin' };
  const configured = process.env.ALLOWED_ORIGINS
    ? process.env.ALLOWED_ORIGINS.split(',').map((item) => item.trim().replace(/\/+$/, '').toLowerCase())
    : ALLOWED_ORIGINS;
  if (origin && configured.includes(origin)) {
    headers['Access-Control-Allow-Origin'] = origin;
    headers['Access-Control-Allow-Methods'] = 'GET, POST, PUT, DELETE, OPTIONS';
    headers['Access-Control-Allow-Headers'] = 'Content-Type, Authorization';
    headers['Access-Control-Max-Age'] = '600';
  }
  return headers;
}

function json(payload, status, request) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      ...corsHeaders(request),
    },
  });
}

async function readBody(request) {
  const text = await request.text();
  if (!text.trim()) return {};
  if (text.length > 64 * 1024) throw new ApiError(413, 'PAYLOAD_TOO_LARGE', '请求内容过大');
  try {
    const data = JSON.parse(text);
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      throw new Error('bad shape');
    }
    return data;
  } catch (error) {
    throw new ApiError(400, 'INVALID_JSON', '请求格式不正确');
  }
}

// 把 /sicnu-api/xxx 归一成 /xxx，再按「方法 + 路径」分发
function routeOf(request) {
  const url = new URL(request.url);
  let path = url.pathname.replace(/\/+$/, '') || '/';
  if (path.startsWith('/sicnu-api')) path = path.slice('/sicnu-api'.length) || '/';
  else if (path.startsWith('/.netlify/functions/sicnu')) {
    path = path.slice('/.netlify/functions/sicnu'.length) || '/';
  }
  return { path, url };
}

async function handle(request) {
  const { path, url } = routeOf(request);
  const method = request.method.toUpperCase();

  if (method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders(request) });
  }

  if (path === '/news' && method === 'GET') {
    const id = url.searchParams.get('id');
    if (id) return json({ item: await getPublishedNews(id) }, 200, request);
    const items = await listPublishedNews({
      category: url.searchParams.get('category') || undefined,
      limit: url.searchParams.get('limit') || undefined,
      offset: url.searchParams.get('offset') || undefined,
    });
    return json({ items, categories: SICNU_CATEGORIES }, 200, request);
  }

  if (path === '/admin/login' && method === 'POST') {
    const body = await readBody(request);
    checkAdminPassword(body.password);
    const { token, expiresAt } = issueAdminToken();
    return json({ ok: true, token, expiresAt: new Date(expiresAt).toISOString() }, 200, request);
  }

  if (path === '/admin/news' && method === 'GET') {
    requireAdmin(request);
    const items = await listAllNews({
      status: url.searchParams.get('status') || undefined,
      keyword: url.searchParams.get('keyword') || undefined,
    });
    return json({ items, categories: SICNU_CATEGORIES }, 200, request);
  }

  if (path === '/admin/news' && method === 'POST') {
    requireAdmin(request);
    const body = await readBody(request);
    return json({ item: await createNews(body) }, 201, request);
  }

  if (path === '/admin/news' && method === 'PUT') {
    requireAdmin(request);
    const body = await readBody(request);
    const id = body.id || url.searchParams.get('id');
    return json({ item: await updateNews(id, body) }, 200, request);
  }

  if (path === '/admin/news' && method === 'DELETE') {
    requireAdmin(request);
    const id = url.searchParams.get('id');
    return json({ ok: true, ...(await deleteNews(id)) }, 200, request);
  }

  throw new ApiError(404, 'NOT_FOUND', '接口不存在');
}

export default async function handler(request) {
  try {
    return await handle(request);
  } catch (error) {
    if (error instanceof ApiError) {
      return json({ error: { code: error.code, message: error.message } }, error.status, request);
    }
    console.error('[sicnu-api]', error && error.code ? error.code : '', error && error.message);
    return json({ error: { code: 'INTERNAL_ERROR', message: '服务器内部错误' } }, 500, request);
  }
}

export const config = { path: '/sicnu-api/*' };
