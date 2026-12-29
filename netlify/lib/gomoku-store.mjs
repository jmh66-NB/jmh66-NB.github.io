import { getPool } from './db.mjs';
import { ApiError } from './http.mjs';

export const roomStore = {
  async prepare(creator, now) {
    const pool = getPool();
    await pool.execute('DELETE FROM gomoku_rooms WHERE expires_ms <= ? LIMIT 50', [now]);
    const [rows] = await pool.execute(
      'SELECT COUNT(*) AS n FROM gomoku_rooms WHERE creator = ? AND created_ms > ?',
      [creator, now - 60000]
    );
    if (Number(rows[0].n) >= 20) throw new ApiError(429, 'LIMIT', '建房过于频繁，请稍后再试');
  },

  async create(room, creator, now, expires) {
    try {
      await getPool().execute(
        'INSERT INTO gomoku_rooms (code, version, snapshot, creator, created_ms, expires_ms) VALUES (?, ?, ?, ?, ?, ?)',
        [room.code, room.version, JSON.stringify(room), creator, now, expires]
      );
      return true;
    } catch (error) {
      if (error.code === 'ER_DUP_ENTRY') return false;
      throw error;
    }
  },

  async read(code, now) {
    const [rows] = await getPool().execute(
      'SELECT snapshot FROM gomoku_rooms WHERE code = ? AND expires_ms > ?', [code, now]
    );
    return rows.length ? JSON.parse(rows[0].snapshot) : null;
  },

  async save(room, now, expires) {
    const [result] = await getPool().execute(
      `UPDATE gomoku_rooms SET snapshot = ?, version = ?, expires_ms = ?
       WHERE code = ? AND version = ? AND expires_ms > ?`,
      [JSON.stringify(room), room.version, expires, room.code, room.version - 1, now]
    );
    return result.affectedRows === 1;
  },
};
