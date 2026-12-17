/** V7 persistent base profile. No full Game State, API keys or prompts are stored. */
export const SAVE_KEY='project_exit_v7_profile_1';
export const STASH_ITEMS=['water','medkit','food','ammo','scrap'];
export const UPGRADE_COSTS={capacity:[4,7,10],armor:[5,8],medical:[4,7]};
export function defaultProfile(){return {version:1,credits:12,stash:{water:2,medkit:1,food:0,ammo:0,scrap:0},upgrades:{capacity:0,armor:0,medical:0},loadout:{water:1,medkit:1,food:0,ammo:0,scrap:0},history:[],runs:0};}
const integer=(x,max)=>Number.isInteger(x)&&x>=0&&x<=max?x:0;
export function normalizeProfile(input){
  const p=defaultProfile();if(!input||typeof input!=='object'||input.version!==1)return p;
  p.credits=integer(input.credits,100000);p.runs=integer(input.runs,100000);
  for(const k of STASH_ITEMS){p.stash[k]=integer(input.stash?.[k],10000);p.loadout[k]=integer(input.loadout?.[k],30);}
  for(const k of Object.keys(UPGRADE_COSTS))p.upgrades[k]=Math.min(UPGRADE_COSTS[k].length,integer(input.upgrades?.[k],10));
  if(Array.isArray(input.history))p.history=input.history.slice(-20).filter(r=>r&&typeof r==='object').map(r=>({run:integer(r.run,100000),result:['extracted','timeout','defeated'].includes(r.result)?r.result:'defeated',kills:integer(r.kills,999),steps:integer(r.steps,99999),loot:integer(r.loot,999),quest:r.quest===true}));
  return p;
}
export function loadProfile(storage=globalThis.localStorage){try{return normalizeProfile(JSON.parse(storage.getItem(SAVE_KEY)));}catch{return defaultProfile();}}
export function saveProfile(profile,storage=globalThis.localStorage){try{storage.setItem(SAVE_KEY,JSON.stringify(normalizeProfile(profile)));return true;}catch{return false;}}
export function setLoadout(profile,item,count){
  if(!STASH_ITEMS.includes(item)||!Number.isInteger(count)||count<0||count>profile.stash[item])return false;
  const pending={...profile.loadout,[item]:count};
  const used=Object.entries(pending).reduce((sum,[key,n])=>sum+({medkit:2}[key]||1)*n,0);
  if(used>9+profile.upgrades.capacity*4-2)return false; // reserve 2 capacity for mission chip
  profile.loadout=pending;return true;
}
export function buyUpgrade(profile,type){
  const costs=UPGRADE_COSTS[type];if(!costs)return {ok:false,reason:'無效升級項目'};
  const level=profile.upgrades[type]||0,cost=costs[level];
  if(!cost)return {ok:false,reason:'已達最高等級'};
  if(profile.credits<cost)return {ok:false,reason:'基地資源不足'};
  profile.credits-=cost;profile.upgrades[type]=level+1;
  return {ok:true,reason:`${type} 升級至 Lv.${level+1}，消耗 ${cost} 點基地資源。`};
}
export function beginExpedition(profile,state){
  if(state.status!=='playing')return {ok:false,reason:'遊戲狀態不允許出發'};
  const desired={...profile.loadout};
  for(const k of STASH_ITEMS)if(desired[k]>profile.stash[k])return {ok:false,reason:`倉庫 ${k} 不足`};
  state.capacity=9+profile.upgrades.capacity*4;
  state.maxHp=100+profile.upgrades.armor*20;
  state.hp=state.maxHp;
  state.baseResources=profile.credits;
  state.equipment={armor:profile.upgrades.armor,medical:profile.upgrades.medical};
  for(const k of STASH_ITEMS){state.inventory[k]=desired[k];profile.stash[k]-=desired[k];}
  profile.runs+=1;state.runNumber=profile.runs;
  return {ok:true,reason:`第 ${state.runNumber} 次出發，裝備已從基地倉庫扣除。`};
}
export function settleExpedition(profile,state){
  if(!['extracted','defeated','timeout'].includes(state.status))return {ok:false,reason:'尚未結算'};
  if(state.settled)return {ok:false,reason:'本局已結算'};
  const success=state.status==='extracted';
  let loot=0;
  if(success){
    for(const k of STASH_ITEMS){const n=state.inventory[k]||0;profile.stash[k]+=n;loot+=n;}
    profile.credits=Math.max(0,Math.min(100000,state.baseResources+3));
  }else{
    // Risk: carried supplies and all unsafely collected resources are lost. Retain permanent upgrades/stash.
    profile.credits=Math.max(0,state.baseResources);
  }
  profile.history.push({run:state.runNumber||profile.runs,result:state.status,kills:state.enemiesDefeated||0,steps:state.turns,loot,quest:!!state.dynamicQuest?.completed});
  profile.history=profile.history.slice(-20);
  state.settled=true;
  return {ok:true,success,loot,reason:success?`撤離成功，${loot} 件物資入庫，基地資源 +3。`:'撤離失敗，本局背包物資損失。倉庫與永久升級保留。'};
}
export const BASE_MAP=['......','..W.U.','..B...','.Q..N.'];
export const BASE_FACILITIES=Object.freeze({W:'倉庫',U:'升級台',Q:'任務終端',N:'NPC 通訊站'});
export function moveInBase(base,dx,dy){const x=base.x+dx,y=base.y+dy;if(x<0||x>=6||y<0||y>=4)return false;base.x=x;base.y=y;return true;}
export function nearFacility(base,id){for(let y=0;y<BASE_MAP.length;y++)for(let x=0;x<6;x++)if(BASE_MAP[y][x]===id&&Math.abs(base.x-x)+Math.abs(base.y-y)<=1)return true;return false;}
