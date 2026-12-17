/** Deterministic gameplay effects. The AI selects an ID, never arbitrary effects. */
import { addLog } from './state.js';
import { startCombat } from './combat.js';
import { grantItem, fits } from './backpack.js';

export const EVENT_IDS = Object.freeze(['MEDICAL_CACHE', 'RADIO_RELAY', 'SUPPLY_STASH', 'ROUTE_RECON', 'HOSTILE_CONTACT']);
export const EVENT_CATALOG = Object.freeze({
  MEDICAL_CACHE: {
    title: '封存醫療櫃',
    message: '附近維修區有一個封存的補給櫃。搜尋可能取得醫療包，但會消耗撤離時間。',
    options: [
      {id:'SEARCH_LOCKER',label:'搜尋醫療櫃',effect:'耗時 12 秒，取得醫療包 ×1'},
      {id:'SKIP',label:'放棄搜尋',effect:'不改變遊戲資源'},
    ],
  },
  SUPPLY_STASH: {
    title: '走廊補給箱',
    message: '廢棄走廊留下少量飲用水。取得補給需要額外停留。',
    options: [
      {id:'COLLECT_WATER',label:'取得飲用水',effect:'耗時 8 秒，飲用水 +1'},
      {id:'SKIP',label:'繼續探索',effect:'不改變遊戲資源'},
    ],
  },
  RADIO_RELAY: {
    title: '緊急通訊中繼站',
    message: '回收資料晶片後，設施中繼台可向撤離單位傳送延時訊號；啟動會消耗基地資源。',
    options: [
      {id:'ACTIVATE_RELAY',label:'啟動延時訊號',effect:'基地資源 -1，撤離時間 +25 秒'},
      {id:'SKIP',label:'不啟動',effect:'不改變遊戲資源'},
    ],
  },
  ROUTE_RECON: {
    title: '防護路線情報',
    message: '設施留下短暫可用的路線警示記錄，分析後能降低下一次危險區域受到的傷害。',
    options: [
      {id:'SCOUT_ROUTE',label:'分析路線',effect:'耗時 10 秒，下次危險傷害降低至 10'},
      {id:'SKIP',label:'維持原路線',effect:'不改變遊戲資源'},
    ],
  },

  HOSTILE_CONTACT: {
    title: '敵對目標逼近',
    message: '感測器偵測到附近有移動中的敵對個體。你可以主動迎擊，或立刻迴避。',
    options: [
      {id:'ENGAGE',label:'主動迎擊',effect:'立即進入戰鬥；勝利可取得戰利品'},
      {id:'SKIP',label:'避免接觸',effect:'維持目前資源，不進入戰鬥'},
    ],
  },
});

export function eligibleEvents(state) {
  if (state.status !== 'playing' || state.hp <= 0 || state.remainingTime <= 20 || state.combat?.active) return [];
  const used = new Set(state.usedEvents || []);
  const allowed = {
    MEDICAL_CACHE: state.hp <= 65 && state.inventory.medkit < 2 && fits(state,'medkit'),
    RADIO_RELAY: state.inventory.intel >= 1 && state.baseResources >= 1,
    SUPPLY_STASH: state.inventory.water < 2 && fits(state,'water'),
    ROUTE_RECON: state.hazardShield === 0,
    HOSTILE_CONTACT: !state.combat?.active && state.turns >= 3,
  };
  return EVENT_IDS.filter(id => allowed[id] && !used.has(id));
}

export function localEvent(state, source='browser-offline') {
  const eventId = eligibleEvents(state)[0] || 'NONE';
  if (eventId === 'NONE') return {event_id:'NONE',title:'沒有新的動態事件',message:'目前沒有符合條件的未觸發事件，繼續探索即可。',flavor_text:'',options:[],source};
  return {event_id:eventId, ...EVENT_CATALOG[eventId],flavor_text:'',source};
}

/** Return trusted local representation of a server event; reject invalid IDs. */
export function normalizeDirectorEvent(raw, state) {
  if (!raw || typeof raw !== 'object' || typeof raw.event_id !== 'string') throw Error('event payload invalid');
  if (raw.event_id === 'NONE') {
    if (eligibleEvents(state).length) throw Error('unexpected empty event');
    return localEvent(state, raw.source === 'groq-no-event' ? 'groq' : 'offline-rules');
  }
  if (!eligibleEvents(state).includes(raw.event_id)) throw Error('event not eligible');
  if (typeof raw.title !== 'string' || typeof raw.message !== 'string' || raw.title.length > 60 || raw.message.length > 260) {
    throw Error('event text invalid');
  }
  const flavor = typeof raw.flavor_text === 'string' && raw.flavor_text.length <= 100 ? raw.flavor_text : '';
  const source = ['groq','offline-rules','rules-fallback'].includes(raw.source) ? raw.source : 'offline-rules';
  // Discard any remote titles, options or effects. The local catalog is authoritative.
  const storyTitle=source==='groq'&&typeof raw.scene_title==='string'&&raw.scene_title.length<=55&&raw.scene_title.trim() ? raw.scene_title.trim() : EVENT_CATALOG[raw.event_id].title;
  const storyMessage=source==='groq'&&typeof raw.scene_message==='string'&&raw.scene_message.length<=210&&raw.scene_message.trim() ? raw.scene_message.trim() : EVENT_CATALOG[raw.event_id].message;
  return {event_id:raw.event_id, ...EVENT_CATALOG[raw.event_id],title:storyTitle,message:storyMessage,flavor_text:flavor,source};
}

/** Apply only fixed catalog actions, never state mutation instructions from LLM. */
export function resolveEvent(state, eventId, optionId) {
  if (!eligibleEvents(state).includes(eventId)) return {ok:false,reason:'事件已失效或不符合目前狀態。'};
  if (!EVENT_CATALOG[eventId].options.some(o => o.id === optionId)) return {ok:false,reason:'不合法的事件選項。'};
  let result = '';
  if (optionId === 'SKIP') {
    result = '已略過事件，繼續主線任務。';
  } else if (eventId === 'MEDICAL_CACHE' && optionId === 'SEARCH_LOCKER') {
    if (state.remainingTime <= 12) return {ok:false,reason:'剩餘時間不足，無法搜尋醫療櫃。'};
    state.remainingTime -= 12;
    grantItem(state,'medkit');
    result = '花費 12 秒，取得醫療包 ×1。';
  } else if (eventId === 'SUPPLY_STASH' && optionId === 'COLLECT_WATER') {
    if (state.remainingTime <= 8) return {ok:false,reason:'剩餘時間不足，無法取得飲水。'};
    state.remainingTime -= 8;
    grantItem(state,'water');
    result = '花費 8 秒，取得飲用水 ×1。';
  } else if (eventId === 'RADIO_RELAY' && optionId === 'ACTIVATE_RELAY') {
    if (state.baseResources < 1) return {ok:false,reason:'基地資源不足。'};
    state.baseResources -= 1;
    state.remainingTime = Math.min(3600,state.remainingTime + 25);
    result = '消耗基地資源 ×1，撤離時間增加 25 秒。';
  } else if (eventId === 'ROUTE_RECON' && optionId === 'SCOUT_ROUTE') {
    if (state.remainingTime <= 10) return {ok:false,reason:'剩餘時間不足，無法分析路線。'};
    state.remainingTime -= 10;
    state.hazardShield = 1;
    result = '花費 10 秒；下一次進入危險格，傷害從 25 降至 10。';
  } else if (eventId === 'HOSTILE_CONTACT' && optionId === 'ENGAGE') {
    startCombat(state, state.turns >= 8 ? 'HUNTER' : 'SCAVENGER', 'AI Director 事件');
    result = '已進入戰鬥。';
  } else {
    return {ok:false,reason:'不合法的事件處理組合。'};
  }
  state.usedEvents.push(eventId);
  state.resolvedEvents += 1;
  addLog(state, `事件「${EVENT_CATALOG[eventId].title}」：${result}`);
  return {ok:true,reason:result};
}
