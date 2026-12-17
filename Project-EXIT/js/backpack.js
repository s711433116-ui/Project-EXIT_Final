/** V7: backpack slots/weight and guarded grants. Legacy V6 state remains compatible. */
export const ITEM_WEIGHTS=Object.freeze({intel:2,water:1,medkit:2,food:1,ammo:1,scrap:1});
export const ITEM_NAMES=Object.freeze({intel:'研究晶片',water:'飲用水',medkit:'醫療包',food:'乾糧',ammo:'彈藥',scrap:'零件'});
export function usedCapacity(state){return Object.entries(ITEM_WEIGHTS).reduce((n,[key,w])=>n+(state.inventory[key]||0)*w,0);}
export function maxCapacity(state){return Math.max(4,Math.min(32,state.capacity??9));}
export function fits(state,key,n=1){return key in ITEM_WEIGHTS&&Number.isInteger(n)&&n>0&&usedCapacity(state)+ITEM_WEIGHTS[key]*n<=maxCapacity(state);}
export function grantItem(state,key,n=1){
  if(!fits(state,key,n))return false;
  state.inventory[key]=(state.inventory[key]||0)+n;
  return true;
}
export function freeCapacity(state){return maxCapacity(state)-usedCapacity(state);}
