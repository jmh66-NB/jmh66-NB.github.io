import { getPool } from './db.mjs';
import { ApiError } from './http.mjs';

export const SICNU_CATEGORIES = ['焦点新闻', '校园新闻', '通知公告', '学术活动', '媒体师大'];

const MAX_TITLE = 160;
const MAX_SUMMARY = 500;
const MAX_BODY = 20000;
const MAX_COVER_URL = 512;
const MAX_LIST_LIMIT = 50;
const DEFAULT_LIST_LIMIT = 12;

const COLUMNS =
  'id, title, category, summary, body, cover_url, pinned, status, published_at, created_at, updated_at';

function text(value, max, { required = false, label = '内容' } = {}) {
  const raw = value == null ? '' : String(value).replace(/\r\n/g, '\n').trim();
  if (required && !raw) throw new ApiError(400, 'INVALID_REQUEST', `${label}不能为空`);
  if (raw.length > max) throw new ApiError(400, 'INVALID_REQUEST', `${label}不能超过 ${max} 个字符`);
  return raw;
}

function category(value) {
  const raw = text(value, 20, { required: true, label: '分类' });
  if (!SICNU_CATEGORIES.includes(raw)) {
    throw new ApiError(400, 'INVALID_REQUEST', '分类不在允许范围内');
  }
  return raw;
}

function coverUrl(value) {
  const raw = text(value, MAX_COVER_URL, { label: '封面地址' });
  if (!raw) return null;
  // 只接受站内相对路径、data 图片或 http(s) 地址，挡掉 javascript: 之类
  if (!/^([./]|data:image\/|https?:\/\/)/i.test(raw)) {
    throw new ApiError(400, 'INVALID_REQUEST', '封面地址格式不正确');
  }
  return raw;
}

function status(value, fallback = 'published') {
  if (value === undefined) return fallback;
  const raw = String(value).trim();
  if (!['published', 'draft'].includes(raw)) {
    throw new ApiError(400, 'INVALID_REQUEST', '状态只能是 published 或 draft');
  }
  return raw;
}

function publishedAt(value) {
  const raw = text(value, 32, { label: '发布时间' });
  if (!raw) return null;
  const date = new Date(raw.length <= 10 ? `${raw}T00:00:00Z` : raw);
  if (Number.isNaN(date.getTime())) {
    throw new ApiError(400, 'INVALID_REQUEST', '发布时间格式不正确');
  }
  return date.toISOString().slice(0, 23).replace('T', ' ');
}

function rowToNews(row, { withBody = false } = {}) {
  const item = {
    id: Number(row.id),
    title: row.title,
    category: row.category,
    summary: row.summary || '',
    coverUrl: row.cover_url || null,
    pinned: Number(row.pinned) === 1,
    status: row.status,
    publishedAt: String(row.published_at || '').slice(0, 19).replace(' ', 'T'),
    createdAt: String(row.created_at || '').slice(0, 19).replace(' ', 'T'),
    updatedAt: String(row.updated_at || '').slice(0, 19).replace(' ', 'T'),
  };
  if (withBody) item.body = row.body || '';
  return item;
}

function clampLimit(value) {
  const number = Number(value);
  if (!Number.isFinite(number) || number <= 0) return DEFAULT_LIST_LIMIT;
  return Math.min(Math.floor(number), MAX_LIST_LIMIT);
}

export async function listPublishedNews({ category: categoryFilter, limit, offset } = {}) {
  const filters = ["status = 'published'"];
  const values = [];
  if (categoryFilter) {
    if (!SICNU_CATEGORIES.includes(categoryFilter)) {
      throw new ApiError(400, 'INVALID_REQUEST', '分类不在允许范围内');
    }
    filters.push('category = ?');
    values.push(categoryFilter);
  }
  const start = Math.max(0, Number(offset) || 0);
  const [rows] = await getPool().execute(
    `SELECT ${COLUMNS} FROM sicnu_news
     WHERE ${filters.join(' AND ')}
     ORDER BY pinned DESC, published_at DESC, id DESC
     LIMIT ${clampLimit(limit)} OFFSET ${start}`,
    values
  );
  return rows.map(row => rowToNews(row));
}

export async function getPublishedNews(id) {
  const [rows] = await getPool().execute(
    `SELECT ${COLUMNS} FROM sicnu_news WHERE id = ? AND status = 'published' LIMIT 1`,
    [Number(id)]
  );
  if (!rows.length) throw new ApiError(404, 'NOT_FOUND', '这条新闻不存在或已下线');
  return rowToNews(rows[0], { withBody: true });
}

export async function listAllNews({ status: statusFilter, keyword } = {}) {
  const filters = ['1 = 1'];
  const values = [];
  if (statusFilter && ['published', 'draft'].includes(statusFilter)) {
    filters.push('status = ?');
    values.push(statusFilter);
  }
  const search = text(keyword, 60, { label: '搜索词' });
  if (search) {
    filters.push('(title LIKE ? OR summary LIKE ?)');
    values.push(`%${search}%`, `%${search}%`);
  }
  const [rows] = await getPool().execute(
    `SELECT ${COLUMNS} FROM sicnu_news
     WHERE ${filters.join(' AND ')}
     ORDER BY pinned DESC, published_at DESC, id DESC
     LIMIT 200`,
    values
  );
  return rows.map(row => rowToNews(row));
}

export async function createNews(body) {
  const title = text(body.title, MAX_TITLE, { required: true, label: '标题' });
  const itemCategory = category(body.category);
  const summary = text(body.summary, MAX_SUMMARY, { label: '摘要' });
  const content = text(body.body, MAX_BODY, { label: '正文' });
  const cover = coverUrl(body.coverUrl);
  const itemStatus = status(body.status);
  const when = publishedAt(body.publishedAt) || new Date().toISOString().slice(0, 23).replace('T', ' ');

  const [result] = await getPool().execute(
    `INSERT INTO sicnu_news (title, category, summary, body, cover_url, pinned, status, published_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [title, itemCategory, summary, content, cover, body.pinned ? 1 : 0, itemStatus, when]
  );

  const [rows] = await getPool().execute(`SELECT ${COLUMNS} FROM sicnu_news WHERE id = ? LIMIT 1`, [
    result.insertId,
  ]);
  return rowToNews(rows[0], { withBody: true });
}

export async function updateNews(id, body) {
  const newsId = Number(id);
  if (!Number.isInteger(newsId) || newsId <= 0) {
    throw new ApiError(400, 'INVALID_REQUEST', '缺少要修改的新闻 id');
  }

  const fields = [];
  const values = [];
  if (body.title !== undefined) {
    fields.push('title = ?');
    values.push(text(body.title, MAX_TITLE, { required: true, label: '标题' }));
  }
  if (body.category !== undefined) {
    fields.push('category = ?');
    values.push(category(body.category));
  }
  if (body.summary !== undefined) {
    fields.push('summary = ?');
    values.push(text(body.summary, MAX_SUMMARY, { label: '摘要' }));
  }
  if (body.body !== undefined) {
    fields.push('body = ?');
    values.push(text(body.body, MAX_BODY, { label: '正文' }));
  }
  if (body.coverUrl !== undefined) {
    fields.push('cover_url = ?');
    values.push(coverUrl(body.coverUrl));
  }
  if (body.pinned !== undefined) {
    fields.push('pinned = ?');
    values.push(body.pinned ? 1 : 0);
  }
  if (body.status !== undefined) {
    fields.push('status = ?');
    values.push(status(body.status));
  }
  if (body.publishedAt !== undefined) {
    const when = publishedAt(body.publishedAt);
    if (when) {
      fields.push('published_at = ?');
      values.push(when);
    }
  }

  if (!fields.length) {
    throw new ApiError(400, 'INVALID_REQUEST', '没有需要保存的修改');
  }

  const [result] = await getPool().execute(
    `UPDATE sicnu_news SET ${fields.join(', ')} WHERE id = ?`,
    [...values, newsId]
  );
  if (!result.affectedRows) {
    throw new ApiError(404, 'NOT_FOUND', '这条新闻不存在');
  }

  const [rows] = await getPool().execute(`SELECT ${COLUMNS} FROM sicnu_news WHERE id = ? LIMIT 1`, [
    newsId,
  ]);
  return rowToNews(rows[0], { withBody: true });
}

export async function deleteNews(id) {
  const newsId = Number(id);
  if (!Number.isInteger(newsId) || newsId <= 0) {
    throw new ApiError(400, 'INVALID_REQUEST', '缺少要删除的新闻 id');
  }
  const [result] = await getPool().execute('DELETE FROM sicnu_news WHERE id = ?', [newsId]);
  if (!result.affectedRows) {
    throw new ApiError(404, 'NOT_FOUND', '这条新闻不存在');
  }
  return { deleted: newsId };
}
