import { randomInt } from 'node:crypto';
import rules from '../../site/gomoku/js/ai.js';
import { getBearerToken, hashToken } from './auth.mjs';
import { ApiError, jsonResponse, readJson } from './http.mjs';
import { createGomokuEngine } from '../../services/friends/lib/gomoku-engine.mjs';

// 房间状态机只有一份（services/friends/lib/gomoku-engine.mjs），
// 这里只提供主站后端的规则、鉴权与 HTTP 适配。
const engine = createGomokuEngine({
  rules,
  ApiError,
  getBearerToken,
  hashToken,
  readJson,
  randomInt,
  jsonResponse: (payload, status, request) => jsonResponse(payload, status, request),
});

export const gomoku = engine.gomoku;
