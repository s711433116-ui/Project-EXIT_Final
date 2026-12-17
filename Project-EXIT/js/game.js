import { TILE_SIZE, MAP_WIDTH, MAP_HEIGHT, paintMap, tileAt } from './map.js';
import { createInitialState, addLog, snapshotGameState } from './state.js';
import { movePlayer, tryExtract } from './player.js';
import { useMedkit, useFood } from './inventory.js';
import { eligibleEvents, localEvent, normalizeDirectorEvent, resolveEvent } from './events.js';
import { assignMission, updateMissionProgress, claimMissionReward } from './missions.js';
import { isInCombat, resolveCombatAction } from './combat.js';
import { findPath, paintNavigation } from './navigation.js';
import { currentSector, SECTORS, sceneTargets, sceneAdvice } from './scene.js';
import { WebGL3DView } from './scene3d.js';
import { FirstPersonView } from './firstperson.js'; // graceful fallback on devices with WebGL blocked
import { maybeEncounterPatrol, settlePatrol } from './patrols.js';
import { loadProfile, saveProfile, beginExpedition, settleExpedition } from './base.js';
import { usedCapacity, maxCapacity } from './backpack.js';
import { updateQuest, claimQuest } from './quest.js';
import { setupV7Terminal } from './v7ui.js';
import { nearbyCache,searchCache } from './scavenge.js';

const $ = id => document.getElementById(id);
const mapCanvas = $('gameCanvas');
const ctx = mapCanvas.getContext('2d');
// Genuine WebGL 3D geometry — movement/mission logic remains the original Game State.
let firstPerson;
try { firstPerson = new WebGL3DView($('firstPersonCanvas'), () => state); }
catch(error){
  // Do not let a disabled GPU erase gameplay; this is only a compatibility fallback.
  console.warn('WebGL 3D unavailable; loading the V5 2D compatibility renderer.', error);
  const c = document.createElement('canvas');
  c.id='firstPersonCanvas';c.className='first-person-canvas';
  $('firstPersonCanvas').replaceWith(c);
  firstPerson = new FirstPersonView(c, () => state);
  $('zoneName').textContent='無法啟用 WebGL，已切換相容模式';
}

const logicalWidth = MAP_WIDTH * TILE_SIZE, logicalHeight = MAP_HEIGHT * TILE_SIZE;
let state, pendingEvent=null, eventBusy=false, requestToken=0, autoTriggerIndex=0, paintTick=0;
let navTimer=null, navPath=[], navLabel='';
let lastSector='';
let profile=loadProfile(),inBase=true,terminal=null;
const autoTurnThresholds=[3,7,12,18];

function setupCanvas() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  mapCanvas.width=logicalWidth*dpr;mapCanvas.height=logicalHeight*dpr;
  ctx.setTransform(dpr,0,0,dpr,0,0);
}
function fmtTime(secs) {return `${String(Math.floor(secs/60)).padStart(2,'0')}:${String(secs%60).padStart(2,'0')}`;}
function statusText(message) {$('sceneMessage').textContent=message;}
function stopNav(quiet=false) {
  if (navTimer!==null){clearInterval(navTimer);navTimer=null;}
  navPath=[];navLabel='';
  if (!quiet){statusText('導航已停止，可繼續使用 WASD 或點選場景目標。');}
  $('navStatus').textContent='◉ 自由探索';
  if(state)paintMiniMap();
}
function paintMiniMap() {
  paintMap(ctx,state,paintTick++);paintNavigation(ctx,navPath);
  for(const p of state.patrols||[]){
    if(p.defeated)continue;
    ctx.fillStyle='#fa6356';ctx.strokeStyle='#fff0e7';ctx.lineWidth=1.5;
    const x=(p.x+.5)*TILE_SIZE,y=(p.y+.5)*TILE_SIZE;
    ctx.beginPath();ctx.arc(x,y,7,0,Math.PI*2);ctx.fill();ctx.stroke();
  }
}
function renderLogs(){
  $('logList').replaceChildren(...state.logs.slice(0,9).map((message,index)=>{
    const li=document.createElement('li');li.textContent=message;
    li.style.borderLeftColor=index===0?'#f1ae57':'#385e67';return li;
  }));
}
function renderMission(){
  const m=updateMissionProgress(state);
  if (!m)return;
  $('missionProgress').textContent=state.inventory.intel>=1?'✓ 晶片已取得 · 前往 EX 撤離':'◇ 取得研究資料晶片並撤離';
  $('sideMissionTitleHero').textContent=m.title.replace('支線任務：','支線：');
  $('sideMissionProgressHero').textContent=`${m.progress} / ${m.target} · ${m.claimed?'獎勵已領取':m.completed?'已完成，可領獎':'進行中'}`;
  $('claimMissionBtn').disabled=!m.completed||m.claimed||state.status!=='playing';
  $('claimMissionBtn').textContent=m.claimed?'✓ 已領取獎勵':m.completed?'領取支線獎勵':'支線任務尚未完成';
}
function renderCombat(){
  const c=state.combat,active=Boolean(c?.active)&&state.status==='playing';
  $('combatPanel').hidden=!active;
  if(!active)return;
  $('combatTitle').textContent=c.enemyName;
  $('combatEnemyHp').textContent=`敵人 HP ${c.enemyHp} / ${c.enemyMaxHp}`;
  $('combatEnemyBar').style.width=`${Math.max(0,c.enemyHp/c.enemyMaxHp*100)}%`;
  $('combatLog').textContent=c.log.slice(0,4).join('\n');
  for(const id of ['attackBtn','shootBtn','defendBtn','combatMedkitBtn','fleeBtn']) $(id).disabled=!active;
  $('shootBtn').disabled=state.inventory.ammo<=0;
  $('combatMedkitBtn').disabled=state.inventory.medkit<=0 || state.hp>=state.maxHp;
}
function renderOverlay(){
  const el=$('overlay');
  el.hidden=state.status==='playing';
  if (el.hidden)return;
  if(state.status==='extracted'){
    $('overlayKicker').textContent='MISSION COMPLETE';$('overlayTitle').textContent='撤離成功';
    $('overlayMessage').textContent=`研究資料已回收，成功抵達撤離點。步數 ${state.turns}，擊敗敵人 ${state.enemiesDefeated} 名，剩餘時間 ${fmtTime(state.remainingTime)}。`;
  }else{
    $('overlayKicker').textContent='MISSION FAILED';
    $('overlayTitle').textContent=state.status==='timeout'?'撤離逾時':'任務中止';
    $('overlayMessage').textContent=state.status==='timeout'?'倒數時間已耗盡，未能完成撤離。':'生命值歸零，行動已終止。';
  }
}
function renderAI(){
  const a=sceneAdvice(state,Boolean(pendingEvent));
  $('riskLabel').textContent=`風險：${a.risk}`;
  $('riskLabel').classList.toggle('warning',a.risk!=='低');
  $('statusLabel').textContent=state.status==='playing'?(isInCombat(state)?'戰鬥中':'自由探索中'):'任務結束';
  $('aiAnalysis').textContent=[
    `座標：${state.player.x}, ${state.player.y} · ${SECTORS[currentSector(state.player)].title}`,
    `狀態：HP ${state.hp}/${state.maxHp} · 倒數 ${fmtTime(state.remainingTime)}`,
    `資源：飲水 ${state.inventory.water}／醫療包 ${state.inventory.medkit}／晶片 ${state.inventory.intel}`,
    `其他物資：乾糧 ${state.inventory.food||0}／零件 ${state.inventory.scrap||0}／彈藥 ${state.inventory.ammo||0}`,
    `執行：${isInCombat(state)?'敵人遭遇中':'自由探索（不需 AI 核准）'}`,
    `區域威脅：${(state.patrols||[]).filter(p=>!p.defeated).length} 名未清除巡邏敵人`,
    `背包：${usedCapacity(state)} / ${maxCapacity(state)} 格 · 物資滿載需取捨`,
    `AI Quest：${state.dynamicQuest?`${state.dynamicQuest.progress}/${state.dynamicQuest.steps.length} · ${state.dynamicQuest.title}`:'未生成（選用）'}`,
    `提示類型：規則式即時建議（不是 LLM 推論）`,
  ].join('\n');
  $('aiAdvice').replaceChildren(...a.items.map(text=>{const li=document.createElement('li');li.textContent=text;return li;}));
  $('eventBtn').disabled=inBase||eventBusy ||Boolean(pendingEvent)||isInCombat(state)||state.status!=='playing'||eligibleEvents(state).length===0;
}
function renderScene(){
  const sectorId=currentSector(state.player), sector=SECTORS[sectorId];
  if(lastSector!==sectorId){
    $('sceneCamera').style.backgroundImage=`url('./assets/${sector.plate}')`;
    $('zoneName').textContent=sector.title;
    lastSector=sectorId;
  }
  // The camera subtly tracks the real player position. This is an interactive 2.5D scene,
  // not a static screenshot used as a fake interface or a full 3D simulation.
  const driftX=Math.max(-24,Math.min(24,(state.player.x-10)*2.3));
  const driftY=Math.max(-11,Math.min(11,(state.player.y-7)*1.2));
  $('sceneCamera').style.transform=`translate3d(${driftX}px,${driftY}px,0) scale(1.06)`;
  $('coordDisplay').textContent=`X ${String(state.player.x).padStart(2,'0')} / Y ${String(state.player.y).padStart(2,'0')}`;
  const mainTarget=state.inventory.intel?'撤離點 EX':'研究資料晶片';
  $('objectivePinText').textContent=`主目標 · ${mainTarget}`;
  const targets=sceneTargets(state);
  $('sceneHotspots').replaceChildren(...targets.map((t,i)=>{
    const btn=document.createElement('button');btn.type='button';
    btn.className=`scene-hotspot${t.important?' important':''}`;
    // Place badges over existing plausible scene objects; their click action is backed by actual grid pathfinding.
    const positions=[t.position,[35,71],[73,45]][i] || t.position;
    btn.style.left=`${positions[0]}%`;btn.style.top=`${positions[1]}%`;
    const marker=document.createElement('span');marker.className='spot-icon';marker.textContent=t.icon;
    const title=document.createElement('span');title.className='spot-text';title.textContent=t.title;
    const distance=document.createElement('span');distance.className='spot-distance';distance.textContent=t.distance?`點擊導航 · ${t.distance} 格`:'已抵達 · 可互動';
    btn.append(marker,title,distance);
    btn.disabled=state.status!=='playing'||isInCombat(state);
    btn.addEventListener('click',()=>startNavigation({x:t.x,y:t.y},t.title));
    return btn;
  }));
}
function render(light=false){
  finalizeOnce();
  $('hpValue').textContent=`${state.hp} / ${state.maxHp}`;
  $('hpBar').style.width=`${100*state.hp/state.maxHp}%`;
  $('timeValue').textContent=fmtTime(state.remainingTime);
  $('timeBar').style.width=`${100*state.remainingTime/300}%`;
  $('baseValue').textContent=state.baseResources;
  $('turnValue').textContent=`STEP ${String(state.turns).padStart(3,'0')}`;
  $('intelCount').textContent=state.inventory.intel;
  $('waterCount').textContent=state.inventory.water;
  $('medkitCount').textContent=state.inventory.medkit;
  $('killCount').textContent=state.enemiesDefeated;
  $('enemyCount').textContent=`${state.enemiesDefeated} KILLS`;
  $('shieldStatus').textContent=state.hazardShield?'✓ 已啟動危險防護（下次傷害 -15）':'○ 危險防護：尚未啟用';
  renderAI();
  if(light)return;
  paintMiniMap();renderMission();renderLogs();renderCombat();renderScene();renderOverlay();
}

function doStep(dx,dy,fromNav=false){
  if(inBase)return false;
  if(state.status!=='playing'||isInCombat(state)){
    if(!fromNav)statusText('目前正在戰鬥，請先完成戰鬥或撤退。');
    return false;
  }
  const result=movePlayer(state,dx,dy);
  if(!result.moved){if(!fromNav)statusText('路線受阻：該方向有牆壁。');return false;}
  updateMissionProgress(state);updateQuest(state);terminal?.refreshQuest();
  const patrolTriggered=maybeEncounterPatrol(state);
  if(patrolTriggered){stopNav(true);statusText(`⚠ 巡邏敵人現身：${state.combat.enemyName}！請在主場景正面應戰。`);}
  if(patrolTriggered){}
  else if(result.tile==='C')statusText('研究晶片已取得！前往 EX 撤離點。');
  else if(result.tile==='W')statusText('補給搜刮成功：飲用水 +1。');
  else if(result.tile==='M')statusText('補給搜刮成功：醫療包 +1。');
  else if(result.tile==='!')statusText(`觸發危險格！目前 HP ${state.hp}。`);
  else if(result.tile==='E')statusText('抵達撤離點！按 E 或底部「撤離」。');
  else if(nearbyCache(state))statusText(`發現附近補給箱「${nearbyCache(state).name}」，按 F 搜刮。`);
  else statusText(`探索中：X ${state.player.x} / Y ${state.player.y} · ${SECTORS[currentSector(state.player)].atmosphere}`);
  firstPerson.sync(state,{turn:fromNav});
  render();
  // AI guidance is optional; exploration never forces or auto-opens an event.
  return true;
}
function move(dx,dy){stopNav(true);doStep(dx,dy);}
function startNavigation(destination,label='目標'){
  if(inBase)return;
  if(state.status!=='playing'||isInCombat(state))return;
  stopNav(true);
  const path=findPath(state,destination);
  if(!path.length){
    if(state.player.x===destination.x&&state.player.y===destination.y){
      if(tileAt(state,destination.x,destination.y)==='E')extraction();
      else statusText('你已抵達目標位置。');
    }else statusText('找不到可通行的路徑。');
    return;
  }
  navPath=path;navLabel=label;
  $('navStatus').textContent=`◇ 自動導航：${label}（${path.length} 格）`;
  statusText(`沿安全路線前往「${label}」，路徑會在小地圖上顯示。按 ESC 可停止。`);
  paintMiniMap();
  navTimer=setInterval(()=>{
    if(!navPath.length){stopNav(true);render();return;}
    if(state.status!=='playing'||isInCombat(state)){stopNav(true);return;}
    const next=navPath.shift();
    const moved=doStep(next.x-state.player.x,next.y-state.player.y,true);
    if(!moved){stopNav();return;}
    $('navStatus').textContent=`◇ 自動導航：${navLabel}（${navPath.length} 格）`;
    if(!navPath.length){
      stopNav(true);
      statusText(`已抵達「${label}」附近；地圖物資會自動拾取，撤離點請按 E 完成撤離。`);
      render();
    }
  },250);
}
function showEvent(event){
  $('eventOptions').replaceChildren();
  pendingEvent=event.event_id!=='NONE'?event:null;
  const source=event.source==='groq'?'Groq LLM':event.source==='rules-fallback'?'LLM 失敗 → 離線備援':event.source==='browser-offline'?'瀏覽器離線':'Python 離線規則';
  $('directorMode').textContent=source;
  $('directorResult').textContent=`${event.title}\n${event.message}${event.flavor_text?'\n\n'+event.flavor_text:''}`;
  $('eventOutcome').textContent=pendingEvent?'這是選用事件，不用回應也能繼續探索；可直接略過建議。':'目前沒有新的事件。';
  $('dismissEventBtn').hidden=!pendingEvent;
  if(!pendingEvent){render();return;}
  statusText(`AI 輔助建議：${event.title}。不影響移動，可自由決定是否採用。`);
  for(const option of event.options){
    const btn=document.createElement('button');btn.className='event-choice';btn.type='button';
    const strong=document.createElement('strong');strong.textContent=option.label;
    const small=document.createElement('small');small.textContent=option.effect;
    btn.append(strong,small);
    btn.addEventListener('click',()=>{
      if(!pendingEvent||state.status!=='playing')return;
      const result=resolveEvent(state,pendingEvent.event_id,option.id);
      pendingEvent=null;$('eventOptions').replaceChildren();$('dismissEventBtn').hidden=true;
      $('eventOutcome').textContent=result.ok?`✓ ${result.reason}`:`事件取消：${result.reason}`;
      statusText(result.reason);
      updateMissionProgress(state);updateQuest(state);terminal?.refreshQuest();render();
    });
    $('eventOptions').append(btn);
  }
  addLog(state,`AI Director [${source}]：${event.title}`);
  render();
}
async function requestDirector(auto=false){
  if(inBase)return;
  if(eventBusy||pendingEvent||state.status!=='playing'||isInCombat(state)||!eligibleEvents(state).length)return;
  // Advisory request is asynchronous and never interrupts movement or pathfinding.
  eventBusy=true;
  const token=++requestToken;
  $('directorResult').textContent='正在取得選用事件建議；你可以繼續行動…';
  $('eventOutcome').textContent='';
  renderAI();
  let event;
  try{
    const controller=new AbortController();
    const timeout=setTimeout(()=>controller.abort(),6500);
    let response;
    try{
      response=await fetch('./api/event',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({state:snapshotGameState(state)}),signal:controller.signal});
    }finally{clearTimeout(timeout);}
    if(!response.ok)throw Error('backend unavailable');
    event=normalizeDirectorEvent(await response.json(),state);
  }catch{event=localEvent(state);}
  if(token!==requestToken||state.status!=='playing')return;
  eventBusy=false;showEvent(event);
}
function extraction(){
  if(inBase)return;
  stopNav(true);
  if(isInCombat(state)){statusText('正在戰鬥，請先完成戰鬥或撤退。');return;}
  const result=tryExtract(state);
  updateMissionProgress(state);updateQuest(state);
  if(result.ok&&state.sideMission?.completed&&!state.sideMission.claimed){
    const bonus=claimMissionReward(state);
    if(bonus.ok)addLog(state,`支線獎勵自動結算：${bonus.reason}`);
  }
  statusText(result.reason);render();terminal?.refreshQuest();
}
function inspectNearby(){
  if(inBase)return;
  if(isInCombat(state)||state.status!=='playing')return;
  const p=state.player;
  const adjacent=[[1,0],[-1,0],[0,1],[0,-1]];
  for(const [dx,dy] of adjacent){
    const tile=tileAt(state,p.x+dx,p.y+dy);
    if(['C','W','M'].includes(tile)){
      stopNav(true);doStep(dx,dy);return;
    }
  }
  if(nearbyCache(state)){const loot=searchCache(state);statusText(loot.reason);updateMissionProgress(state);updateQuest(state);render();return;}
  if(p.x===state.extraction.x&&p.y===state.extraction.y){extraction();return;}
  const targets=sceneTargets(state);
  if(targets.length){
    const near=targets.sort((a,b)=>a.distance-b.distance)[0];
    statusText(`附近沒有可直接拾取的物品。最近目標「${near.title}」距離 ${near.distance} 格；點畫面標記可導航。`);
  }else statusText('此處沒有可以調查的物品。');
}
function combatAction(action){
  const beforeEnemy=state.combat?.enemyHp ?? 0;
  const beforeHp=state.hp;
  const beforeCombat=state.combat?{...state.combat}:null;
  const result=resolveCombatAction(state,action);
  settlePatrol(state,beforeCombat,result);
  if(result.ok && (action==='attack'||action==='shoot')){
    const hit=Math.max(0,beforeEnemy-(state.combat?.enemyHp??0));
    firstPerson.attack(hit,Boolean(result.finished));
  }
  if(state.hp<beforeHp)firstPerson.takeHit();
  statusText(result.reason);updateMissionProgress(state);updateQuest(state);terminal?.refreshQuest();render();
}
function finalizeOnce(){
  if(!state||inBase||state.status==='playing'||state.settled)return;
  if(state.status==='extracted'&&state.dynamicQuest?.completed&&!state.dynamicQuest.claimed)claimQuest(state);
  const result=settleExpedition(profile,state);
  if(result.ok){saveProfile(profile);addLog(state,result.reason);statusText(result.reason);}
  $('overlayRestart').textContent='返回基地';
}
function deploy(){
  if(!inBase)return {ok:false,reason:'本局已出發'};
  const result=beginExpedition(profile,state);
  if(!result.ok)return result;
  inBase=false;
  state.historySummary={runs:profile.runs,successes:profile.history.filter(r=>r.result==='extracted').length,failures:profile.history.filter(r=>r.result!=='extracted').length,avg_kills:profile.history.length?Math.round(profile.history.reduce((sum,r)=>sum+r.kills,0)/profile.history.length):0,avg_loot:profile.history.length?Math.round(profile.history.reduce((sum,r)=>sum+r.loot,0)/profile.history.length):0};
  addLog(state,result.reason);
  saveProfile(profile);
  firstPerson.sync(state);
  statusText('已從基地出發。直接使用 WASD 探索；AI Quest 會在背景提出建議，不會阻擋操作。');
  render();return result;
}
function reset(){
  stopNav(true);++requestToken;
  state=createInitialState();assignMission(state);firstPerson.reset(state);
  pendingEvent=null;eventBusy=false;autoTriggerIndex=0;lastSector='';inBase=true;
  $('directorMode').textContent='離線規則';
  $('directorResult').textContent='AI 僅提供輔助；先從基地配置裝備，再自行探索。';
  $('eventOptions').replaceChildren();$('eventOutcome').textContent='';$('dismissEventBtn').hidden=true;
  statusText('基地勤務：進入終端設定裝備後出發。');
  render();terminal?.open('base');
}
function backToBase(){
  if(!inBase&&state.status==='playing'){
    if(!window.confirm('確定放棄這局並返回基地？本局背包物資將全部損失。'))return;
    state.status='defeated';
    finalizeOnce();
  }
  reset();
}
// V5 controls: hold WASD for continuous steps in a freely rotatable first-person view.
// Collision, pickups and hazards are processed exclusively by the original
// discrete Game State so the visual camera cannot bypass gameplay rules.
const heldKeys=new Set();
let lastMoveAt=-Infinity,lastTurnAt=-Infinity;
function cardinal(dx,dy){
  return Math.abs(dx)>=Math.abs(dy)?[Math.sign(dx),0]:[0,Math.sign(dy)];
}
function moveRelative(key){
  if(!state||inBase||state.status!=='playing'||isInCombat(state))return;
  const angle=firstPerson.target.angle;
  const fx=Math.cos(angle),fy=Math.sin(angle);
  let vector;
  if(key==='w'||key==='ArrowUp')vector=[fx,fy];
  else if(key==='s'||key==='ArrowDown')vector=[-fx,-fy];
  else if(key==='a')vector=[fy,-fx];
  else if(key==='d')vector=[-fy,fx];
  else return;
  const [dx,dy]=cardinal(...vector);
  stopNav(true);
  doStep(dx,dy);
}
function controlTick(now=performance.now()){
  if(!state||inBase||terminal?.isOpen()||!heldKeys.size)return;
  if(now-lastTurnAt>=65){
    if(heldKeys.has('ArrowLeft')||heldKeys.has('q')){firstPerson.rotate(-.073);lastTurnAt=now;}
    else if(heldKeys.has('ArrowRight')||heldKeys.has('t')){firstPerson.rotate(.073);lastTurnAt=now;}
  }
  if(now-lastMoveAt>=165){
    const moveKey=['w','ArrowUp','s','ArrowDown','a','d'].find(k=>heldKeys.has(k));
    if(moveKey){moveRelative(moveKey);lastMoveAt=now;}
  }
}
const navKeys=new Set(['w','a','s','d','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','q','t']);
document.addEventListener('keydown',event=>{
  const tag=document.activeElement?.tagName?.toLowerCase();
  if(tag==='input'||tag==='textarea')return;
  const key=event.key.length===1?event.key.toLowerCase():event.key;
  if(terminal?.isOpen()){if(terminal.handleKey(key))event.preventDefault();return;}
  if(navKeys.has(key)){
    event.preventDefault();heldKeys.add(key);
    controlTick(performance.now());
  }
  else if(key==='e'){event.preventDefault();extraction();}
  else if(key==='r'){event.preventDefault();backToBase();}
  else if(key==='h'){event.preventDefault();if(isInCombat(state))statusText('戰鬥中請使用戰鬥面板醫療包。');else {useMedkit(state);render();}}
  else if(key==='f'){event.preventDefault();inspectNearby();}
  else if(key==='j'){event.preventDefault();if(!inBase){useFood(state);render();}}
  else if(key===' '){event.preventDefault();if(isInCombat(state))combatAction('attack');}
  else if(key==='Escape'){event.preventDefault();stopNav();}
});
document.addEventListener('keyup',event=>{
  const key=event.key.length===1?event.key.toLowerCase():event.key;
  heldKeys.delete(key);
});
window.addEventListener?.('blur',()=>heldKeys.clear());
for(const btn of document.querySelectorAll('[data-dir]'))btn.addEventListener('click',()=>{const key=({up:'w',down:'s',left:'a',right:'d'})[btn.dataset.dir];moveRelative(key);});
mapCanvas.addEventListener('click',event=>{
  const r=mapCanvas.getBoundingClientRect();
  const x=Math.floor(((event.clientX-r.left)/r.width)*MAP_WIDTH);
  const y=Math.floor(((event.clientY-r.top)/r.height)*MAP_HEIGHT);
  if(!Number.isInteger(x)||!Number.isInteger(y)||tileAt(state,x,y)==='#'){
    statusText('該位置是牆壁，請點選可通行的格子。');return;
  }
  startNavigation({x,y},`小地圖 ${x},${y}`);
});
$('restartBtn').addEventListener('click',backToBase);
$('overlayRestart').addEventListener('click',backToBase);
$('healBtn').addEventListener('click',()=>{if(isInCombat(state))statusText('戰鬥中請使用戰鬥面板醫療包。');else{useMedkit(state);render();}});
$('eventBtn').addEventListener('click',()=>requestDirector());
$('dismissEventBtn').addEventListener('click',()=>{pendingEvent=null;$('eventOptions').replaceChildren();$('dismissEventBtn').hidden=true;$('eventOutcome').textContent='已收起這次事件建議，可繼續遊戲。';render();});
$('extractBtn').addEventListener('click',extraction);
$('inspectBtn').addEventListener('click',inspectNearby);
$('stopNavBtn').addEventListener('click',()=>stopNav());
$('claimMissionBtn').addEventListener('click',()=>{
  const result=claimMissionReward(state);statusText(result.reason);
  $('eventOutcome').textContent=result.reason;render();
});
$('attackBtn').addEventListener('click',()=>combatAction('attack'));
$('shootBtn').addEventListener('click',()=>combatAction('shoot'));
$('defendBtn').addEventListener('click',()=>combatAction('defend'));
$('combatMedkitBtn').addEventListener('click',()=>combatAction('medkit'));
$('fleeBtn').addEventListener('click',()=>combatAction('flee'));
terminal=setupV7Terminal({getState:()=>state,getProfile:()=>profile,inBase:()=>inBase,deploy,onChange:()=>render()});
setupCanvas();reset();
setInterval(()=>controlTick(performance.now()),32);
setInterval(()=>{
  if(inBase||state.status!=='playing'||isInCombat(state))return;
  state.remainingTime=Math.max(0,state.remainingTime-1);
  if(state.remainingTime===0){stopNav(true);state.status='timeout';addLog(state,'剩餘時間耗盡，撤離任務失敗。');render();return;}
  render(true);
},1000);
setInterval(()=>{if(state?.status==='playing')paintMiniMap();},320);
