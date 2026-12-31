// Local preview. Serve only the game assets, never .env, scripts or database files.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { gomoku } from '../../server/lib/gomoku.mjs';
import { ApiError, jsonResponse } from '../../server/lib/http.mjs';

const rooms = new Map();
const store = {
  prepare(_, now) {
    for (const [code, record] of rooms) {
      if (record.expires <= now) rooms.delete(code);
    }
  },
  create(room, creator, now, expires) {
    if (rooms.has(room.code)) return false;
    rooms.set(room.code, { room, expires });
    return true;
  },
  read(code, now) {
    const record = rooms.get(code);
    return record?.expires > now ? structuredClone(record.room) : null;
  },
  save(room, now, expires) {
    const old = rooms.get(room.code);
    if (!old || old.expires <= now || old.room.version !== room.version - 1) return false;
    rooms.set(room.code, { room, expires });
    return true;
  },
};

const files = new Map([
  ['/gomoku/index.html', 'text/html'],
  ['/gomoku/js/game.js', 'text/javascript'],
  ['/gomoku/js/online.js', 'text/javascript'],
  ['/js/arcade.js', 'text/javascript'],
  ['/gomoku/js/qrcode.js', 'text/javascript'],
  ['/gomoku/js/ai.js', 'text/javascript'],
  ['/gomoku/css/style.css', 'text/css'],
  ['/gomoku/css/shore.css', 'text/css'],
  ['/assets/arcade/gomoku.webp', 'image/webp'],
  ['/assets/arcade/icons/gomoku.png', 'image/png'],
  ['/assets/scenes/sea.webp', 'image/webp'],
  ['/gomoku/js/whale.js', 'text/javascript'],
  ['/gomoku/assets/run.webp', 'image/webp'],
  ['/xixi/assets/maid.webp', 'image/webp'],
  ['/xixi/assets/coast.webp', 'image/webp'],
]);

const server = createServer(async (req, res) => {
  try {
    let path = new URL(req.url, 'http://localhost').pathname;
    if (path === '/') return res.writeHead(302, { Location: '/gomoku/' }).end();
    if (path === '/gomoku/') path += 'index.html';
    if (path === '/js/config.js') {
      return res.writeHead(200, { 'Content-Type': 'text/javascript' })
        .end('window.WEATHER_CONFIG = Object.freeze({apiBase: "/api", gomokuOnline: true});');
    }
    if (files.has(path)) {
      const content = await readFile(new URL('../../site' + path, import.meta.url));
      return res.writeHead(200, { 'Content-Type': files.get(path) + '; charset=utf-8' }).end(content);
    }
    if (req.method !== 'POST' || path !== '/api/gomoku') return res.writeHead(404).end();
    const request = new Request('http://localhost/api/gomoku', {
      method: 'POST', headers: req.headers, body: req, duplex: 'half',
    });
    let response;
    try {
      response = await gomoku(request, store, 'local');
    } catch (error) {
      if (!(error instanceof ApiError)) throw error;
      response = jsonResponse({ error: { code: error.code, message: error.message } }, error.status, request);
    }
    res.writeHead(response.status, Object.fromEntries(response.headers)).end(await response.text());
  } catch (error) {
    console.error(error);
    res.writeHead(500).end();
  }
});

server.listen(8140, '127.0.0.1', () => console.log('五子棋本地试玩 http://127.0.0.1:8140/gomoku/'));
