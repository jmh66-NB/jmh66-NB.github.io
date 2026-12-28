import { ApiError } from './http.mjs';

export const MAX_FAVORITES = 20;
export const MAX_HISTORY = 20;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function normalizeEmail(value) {
  if (typeof value !== 'string') {
    throw new ApiError(400, 'INVALID_EMAIL', '请输入有效的邮箱地址');
  }
  const email = value.trim().toLowerCase();
  if (!email || email.length > 254 || !EMAIL_PATTERN.test(email)) {
    throw new ApiError(400, 'INVALID_EMAIL', '请输入有效的邮箱地址');
  }
  return email;
}

export function validateNewPassword(value) {
  if (
    typeof value !== 'string' ||
    value.length < 8 ||
    value.length > 128 ||
    !/[A-Za-z]/.test(value) ||
    !/[0-9]/.test(value)
  ) {
    throw new ApiError(400, 'INVALID_PASSWORD', '密码需为 8–128 位，且至少包含一个字母和一个数字');
  }
  return value;
}

export function validatePasswordForLogin(value) {
  if (typeof value !== 'string' || value.length === 0) {
    throw new ApiError(401, 'INVALID_CREDENTIALS', '邮箱或密码错误');
  }
  return value;
}

function requireString(value, maxLength, label) {
  if (typeof value !== 'string') {
    throw new ApiError(400, 'INVALID_PLACE', `${label}格式不正确`);
  }
  const text = value.trim();
  if (!text || text.length > maxLength) {
    throw new ApiError(400, 'INVALID_PLACE', `${label}格式不正确`);
  }
  return text;
}

function optionalString(value, maxLength, fallback) {
  if (value == null) return fallback;
  if (typeof value !== 'string') {
    throw new ApiError(400, 'INVALID_PLACE', '城市信息格式不正确');
  }
  const text = value.trim();
  if (text.length > maxLength) {
    throw new ApiError(400, 'INVALID_PLACE', '城市信息格式不正确');
  }
  return text || fallback;
}

function requireCoordinate(value, min, max) {
  if (value == null || value === '' || typeof value === 'boolean') {
    throw new ApiError(400, 'INVALID_PLACE', '城市坐标格式不正确');
  }
  const number = Number(value);
  if (!Number.isFinite(number) || number < min || number > max) {
    throw new ApiError(400, 'INVALID_PLACE', '城市坐标格式不正确');
  }
  return number;
}

export function normalizePlace(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new ApiError(400, 'INVALID_PLACE', '城市信息格式不正确');
  }

  return {
    name: requireString(input.name, 120, '城市名称'),
    admin1: optionalString(input.admin1, 120, ''),
    admin2: optionalString(input.admin2, 120, ''),
    country: optionalString(input.country, 120, ''),
    latitude: requireCoordinate(input.latitude, -90, 90),
    longitude: requireCoordinate(input.longitude, -180, 180),
    timezone: optionalString(input.timezone, 64, 'auto'),
  };
}

export function cityKey(place) {
  return `${place.name}|${Number(place.latitude).toFixed(2)}|${Number(place.longitude).toFixed(2)}`;
}

export function rowToPlace(row) {
  return {
    name: row.city_name,
    admin1: row.admin1 || '',
    admin2: row.admin2 || '',
    country: row.country || '',
    latitude: Number(row.latitude),
    longitude: Number(row.longitude),
    timezone: row.timezone || 'auto',
  };
}
