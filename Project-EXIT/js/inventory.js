import { addLog } from './state.js';
import { grantItem, freeCapacity } from './backpack.js';

const ITEMS = {
  W: { id: 'water', label: '飲用水' },
  M: { id: 'medkit', label: '醫療包' },
  C: { id: 'intel', label: '研究資料晶片' },
};

export function collectAt(state, x, y) {
  const tile = state.tiles[y][x];
  const item = ITEMS[tile];
  if (!item) return false;
  if(!grantItem(state,item.id,1)){ addLog(state, `背包已滿，無法取得${item.label}（剩餘容量 ${freeCapacity(state)}）。`); return false; }
  state.tiles[y][x] = '.';
  addLog(state, `已搜刮：${item.label} ×1`);
  return true;
}

export function useMedkit(state) {
  if (state.status !== 'playing') return false;
  if (state.inventory.medkit <= 0) { addLog(state, '沒有可使用的醫療包。'); return false; }
  if (state.hp === state.maxHp) { addLog(state, '目前 HP 已滿，無需使用醫療包。'); return false; }
  state.inventory.medkit -= 1;
  const before = state.hp;
  state.hp = Math.min(state.maxHp, state.hp + 40 + (state.equipment?.medical||0)*10);
  addLog(state, `使用醫療包：HP ${before} → ${state.hp}`);
  return true;
}

export function useFood(state){
  if(state.status!=='playing'||state.combat?.active)return false;
  if((state.inventory.food||0)<=0){addLog(state,'沒有可食用的乾糧。');return false;}
  if(state.hp>=state.maxHp){addLog(state,'目前生命值已滿，不需要食用乾糧。');return false;}
  state.inventory.food-=1;const before=state.hp;
  state.hp=Math.min(state.maxHp,state.hp+15);
  addLog(state,`食用乾糧：HP ${before} → ${state.hp}`);return true;
}
