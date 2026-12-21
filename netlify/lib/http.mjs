const MAX_BODY_BYTES = 64 * 1024;

const DEFAULT_ALLOWED_ORIGINS = [
  'https://jmh66-nb.github.io',
  'http://localhost:8139',
  'http://127.0.0.1:8139',
  'http://localhost:8888',
  'http://127.0.0.1:8888',
];

export class ApiError extends Error {
  constructor(status, code, message) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

function normalizeOrigin(origin) {
  return String(origin || '').trim().replace(/\/+$/, '').toLowerCase();
}

function getAllowedOrigins() {
  const configured = process.env.ALLOWED_ORIGINS
    ? process.env.ALLOWED_ORIGINS.split(',')
    : DEFAULT_ALLOWED_ORIGINS;
  return new Set(configured.map(normalizeOrigin).filter(Boolean));
}

export function getCorsHeaders(request) {
  const origin = request.headers.get('origin');
  const headers = { Vary: 'Origin' };
  if (!origin) return headers;

  const normalized = normalizeOrigin(origin);
  if (!getAllowedOrigins().has(normalized)) return headers;

  return {
    ...headers,
    'Access-Control-Allow-Origin': normalized,
    'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Max-Age': '600',
  };
}

function baseHeaders(request) {
  return {
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    ...getCorsHeaders(request),
  };
}

export function jsonResponse(payload, status, request) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      ...baseHeaders(request),
      'Content-Type': 'application/json; charset=utf-8',
    },
  });
}

export function emptyResponse(status, request) {
  return new Response(null, {
    status,
    headers: baseHeaders(request),
  });
}

export function optionsResponse(request) {
  return new Response(null, {
    status: 204,
    headers: baseHeaders(request),
  });
}

export async function readJson(request) {
  const declaredLength = Number(request.headers.get('content-length') || 0);
  if (declaredLength > MAX_BODY_BYTES) {
    throw new ApiError(413, 'PAYLOAD_TOO_LARGE', '请求内容过大');
  }

  let text;
  try {
    text = await request.text();
  } catch (error) {
    throw new ApiError(400, 'INVALID_REQUEST', '请求内容无法读取');
  }

  if (text.length > MAX_BODY_BYTES) {
    throw new ApiError(413, 'PAYLOAD_TOO_LARGE', '请求内容过大');
  }

  if (!text.trim()) return {};

  let data;
  try {
    data = JSON.parse(text);
  } catch (error) {
    throw new ApiError(400, 'INVALID_JSON', '请求格式不正确');
  }

  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new ApiError(400, 'INVALID_JSON', '请求格式不正确');
  }

  return data;
}
