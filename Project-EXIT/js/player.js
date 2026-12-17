import { tileAt } from './map.js';
import { collectAt } from './inventory.js';
import { addLog } from './state.js';

export function movePlayer(state, dx, dy) {
  if (state.status !== 'playing') return { moved: false, reason: 'not_playing' };
  const x = state.player.x + dx, y = state.player.y + dy;
  const tile = tileAt(state, x, y);
  if (tile === '#') return { moved: false, reason: 'wall' };

  state.player.x = x;
  state.player.y = y;
  state.turns += 1;
  collectAt(state, x, y);

  if (tile === '!') {
    const damage = state.hazardShield > 0 ? 10 : 25;
    if (state.hazardShield > 0) state.hazardShield -= 1;
    state.hp = Math.max(0, state.hp - damage);
    state.tiles[y][x] = '.';
    addLog(state, `危險區域！受到 ${damage} 點傷害。`);
    if (state.hp <= 0) { state.status = 'defeated'; addLog(state, 'HP 歸零，任務失敗。'); }
  }
  if (tile === 'E') addLog(state, '已抵達撤離點。按 E 執行撤離。');
  return { moved: true, tile };
}

export function tryExtract(state) {
  if (state.status !== 'playing') return { ok:false, reason:'任務已結束。' };
  if (state.player.x !== state.extraction.x || state.player.y !== state.extraction.y) {
    addLog(state, '尚未抵達綠色撤離點（EX）。');
    return { ok:false, reason:'請先到達綠色撤離點。' };
  }
  if (state.inventory.intel < 1) {
    addLog(state, '撤離條件不足：尚未取得資料晶片。');
    return { ok:false, reason:'尚未取得資料晶片。' };
  }
  state.status = 'extracted';
  state.missionComplete = true;
  state.baseResources += state.inventory.water + state.inventory.medkit;
  addLog(state, '撤離成功！研究資料已帶回基地。');
  return { ok:true, reason:'撤離成功' };
}
