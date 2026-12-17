/** Additional finite caches; F searches nearby, resources remain if capacity is full. */
import {grantItem,ITEM_NAMES} from './backpack.js';
import {addLog} from './state.js';
const CACHE_DATA=[
  {id:'cache_entry',name:'入口維修箱',x:4,y:12,loot:{food:1,scrap:1}},
  {id:'cache_center',name:'設備維護箱',x:12,y:10,loot:{ammo:2,food:1}},
  {id:'cache_east',name:'封存工具箱',x:19,y:9,loot:{scrap:2,ammo:1}},
];
export function createCaches(){return CACHE_DATA.map(c=>({...c,loot:{...c.loot},done:false}));}
export function nearbyCache(state){return (state.caches||[]).find(c=>!c.done&&Object.values(c.loot).some(n=>n>0)&&Math.abs(state.player.x-c.x)+Math.abs(state.player.y-c.y)<=1)||null;}
export function searchCache(state){
  if(state.status!=='playing'||state.combat?.active)return {ok:false,reason:'目前無法搜刮'};
  const cache=nearbyCache(state);if(!cache)return {ok:false,reason:'附近沒有尚未搜刮的補給箱'};
  const items=[];
  for(const [key,count] of Object.entries(cache.loot)){
    for(let i=0;i<count;i++){
      if(grantItem(state,key)){
        cache.loot[key]-=1;
        items.push(ITEM_NAMES[key]);
      }else break;
    }
  }
  cache.done=Object.values(cache.loot).every(n=>n<=0);
  const message=items.length?`搜刮「${cache.name}」：${items.join('、')}${cache.done?'（已清空）':'（背包容量不足，尚有物資）'}`:`背包已滿，「${cache.name}」還留有物資。`;
  addLog(state,message);return {ok:items.length>0,reason:message};
}
