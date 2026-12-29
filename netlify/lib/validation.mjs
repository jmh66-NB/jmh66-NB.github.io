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

export const MAX_DISPLAY_NAME_LENGTH = 30;
export const MAX_AVATAR_URL_LENGTH = 512;
// 与前端 js/account.js 中的预设头像列表保持一致
export const AVATAR_PRESETS = [
  'fish',
  'cat',
  'dog',
  'panda',
  'fox',
  'frog',
  'owl',
  'rabbit',
  'bear',
  'penguin',
  'whale',
  'dino',
];

export function normalizeDisplayName(value) {
  if (typeof value !== 'string') {
    throw new ApiError(400, 'INVALID_DISPLAY_NAME', '昵称格式不正确');
  }
  const name = value.trim();
  if (!name) {
    throw new ApiError(400, 'INVALID_DISPLAY_NAME', '昵称不能为空');
  }
  if (/[\u0000-\u001f\u007f-\u009f]/.test(name)) {
    throw new ApiError(400, 'INVALID_DISPLAY_NAME', '昵称不能包含控制字符');
  }
  if (Array.from(name).length > MAX_DISPLAY_NAME_LENGTH) {
    throw new ApiError(
      400,
      'INVALID_DISPLAY_NAME',
      `昵称最多 ${MAX_DISPLAY_NAME_LENGTH} 个字符`
    );
  }
  return name;
}

export function normalizeAvatarUrl(value) {
  if (value == null) return null;
  if (typeof value !== 'string') {
    throw new ApiError(400, 'INVALID_AVATAR', '头像格式不正确');
  }
  const avatar = value.trim();
  if (!avatar) return null;

  if (avatar.startsWith('preset:')) {
    const key = avatar.slice('preset:'.length);
    if (!AVATAR_PRESETS.includes(key)) {
      throw new ApiError(400, 'INVALID_AVATAR', '头像格式不正确');
    }
    return avatar;
  }

  if (avatar.length > MAX_AVATAR_URL_LENGTH) {
    throw new ApiError(400, 'INVALID_AVATAR', '头像图片链接过长');
  }
  let parsed;
  try {
    parsed = new URL(avatar);
  } catch (error) {
    throw new ApiError(400, 'INVALID_AVATAR', '头像需为预设头像或 https 图片链接');
  }
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password) {
    throw new ApiError(400, 'INVALID_AVATAR', '头像图片链接需以 https:// 开头');
  }
  return avatar;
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
