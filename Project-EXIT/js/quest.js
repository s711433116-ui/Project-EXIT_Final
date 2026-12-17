/** V7 bounded multi-step executable quests. LLM proposes storyline and step IDs; game is authority. */
import { findPath } from './navigation.js';
import { addLog } from './state.js';
const LABELS={VISIT_WATER:'前往飲水補給區',COLLECT_WATER:'回收飲用水',VISIT_MEDKIT:'前往醫療補給區',COLLECT_MEDKIT:'取得醫療包',VISIT_INTEL:'前往研究資料終端',COLLECT_INTEL:'回收研究晶片',DEFEAT_ENEMY:'擊敗一名感染體',VISIT_EXIT:'抵達撤離點'};
const LOCATE={VISIT_WATER:'W',COLLECT_WATER:'W',VISIT_MEDKIT:'M',COLLECT_MEDKIT:'M',VISIT_INTEL:'C',COLLECT_INTEL:'C',VISIT_EXIT:'E'};
export function questCandidates(state){
  if(state.status!=='playing')return [];
  const locs={};
  for(let y=0;y<state.tiles.length;y++)for(let x=0;x<state.tiles[y].length;x++){
    const t=state.tiles[y][x];if(['W','M','C','E'].includes(t)&&!(t in locs))locs[t]={x,y};
  }
  const result=[];
  for(const [id,label] of Object.entries(LABELS)){
    if(id==='DEFEAT_ENEMY'){
      if((state.patrols||[]).some(p=>!p.defeated))result.push({id,label,kind:'defeat',x:null,y:null});
      continue;
    }
    const pos=locs[LOCATE[id]];if(!pos)continue;
    const reachable=findPath(state,pos).length>0||(state.player.x===pos.x&&state.player.y===pos.y);
    if(!reachable)continue;
    // A collect step consumes item and must fit in backpack.
    if(id==='COLLECT_MEDKIT'&&state.capacity && ((state.inventory.intel||0)*2+(state.inventory.water||0)+(state.inventory.medkit||0)*2+2>state.capacity))continue;
    result.push({id,label,kind:id.startsWith('COLLECT_')?'collect':'visit',...pos});
  }
  return result;
}
const isString=(s,max)=>typeof s==='string'&&s.length>0&&s.length<=max;
export function validateQuestProposal(raw,state){
  if(!raw||typeof raw!=='object'||!isString(raw.title,45)||!isString(raw.story,240))throw Error('任務標題或劇情格式不合法');
  if(!Array.isArray(raw.steps)||raw.steps.length<2||raw.steps.length>4)throw Error('任務必須有 2～4 個步驟');
  const choices=new Map(questCandidates(state).map(c=>[c.id,c]));
  const ids=raw.steps.map(x=>typeof x==='string'?x:x?.id);
  if(ids.some(id=>!choices.has(id))||new Set(ids).size!==ids.length)throw Error('任務有不存在、無法抵達或重複的目標');
  for(const id of ids){
    if(id.startsWith('COLLECT_')){
      const visit=id.replace('COLLECT_','VISIT_');
      if(ids.includes(visit)&&ids.indexOf(visit)>ids.indexOf(id))throw Error('蒐集目標必須在前往目標之後');
    }
  }
  return {
    id:`quest_${state.turns}_${ids.join('_').slice(0,80)}`,
    title:raw.title.trim(),story:raw.story.trim(),
    steps:ids.map(id=>({id,label:choices.get(id).label,target:choices.get(id),done:false})),
    reward:Math.min(3,Math.max(1,Number.isInteger(raw.reward)?raw.reward:2)),
    progress:0,completed:false,claimed:false,source:raw.source==='groq'?'groq':'procedural-fallback',
    reflection:Array.isArray(raw.reflection)?raw.reflection.filter(x=>typeof x==='string').slice(0,6):[],
    baseline:{...state.inventory,kills:state.enemiesDefeated},
  };
}
export function updateQuest(state){
  const quest=state.dynamicQuest;if(!quest||quest.completed)return quest;
  while(quest.progress<quest.steps.length){
    const step=quest.steps[quest.progress];let done=false;
    if(step.id.startsWith('VISIT_'))done=state.player.x===step.target.x&&state.player.y===step.target.y;
    else if(step.id==='DEFEAT_ENEMY')done=state.enemiesDefeated>quest.baseline.kills;
    else if(step.id.startsWith('COLLECT_')){
      const key={COLLECT_WATER:'water',COLLECT_MEDKIT:'medkit',COLLECT_INTEL:'intel'}[step.id];
      // Collecting from map is one-way: item tile disappears on a successful pickup.
      done=(state.inventory[key]||0)>(quest.baseline[key]||0)&&state.tiles[step.target.y]?.[step.target.x]!==({water:'W',medkit:'M',intel:'C'})[key];
    }
    if(!done)break;
    step.done=true;quest.progress++;
    addLog(state,`AI Quest 第 ${quest.progress} 步完成：${step.label}`);
  }
  if(quest.progress===quest.steps.length){quest.completed=true;addLog(state,`多階段任務完成：${quest.title}`);}
  return quest;
}
export function claimQuest(state){
  const quest=updateQuest(state);
  if(!quest?.completed||quest.claimed)return {ok:false,reason:'AI 多階段任務未完成或已領取'};
  quest.claimed=true;state.baseResources+=quest.reward;
  addLog(state,`AI Quest 領取獎勵：基地資源 +${quest.reward}`);
  return {ok:true,reason:`基地資源 +${quest.reward}`};
}
export function offlineQuest(state){
  const choices=questCandidates(state),ids=choices.map(x=>x.id);
  const pools=[['VISIT_WATER','COLLECT_WATER','VISIT_EXIT'],['VISIT_MEDKIT','COLLECT_MEDKIT','VISIT_EXIT'],['VISIT_INTEL','COLLECT_INTEL','VISIT_EXIT'],['DEFEAT_ENEMY','VISIT_EXIT']];
  const eligible=pools.filter(pool=>pool.every(id=>ids.includes(id)));
  if(!eligible.length){
    const fallback=ids.filter(id=>id.startsWith('VISIT_')||id==='DEFEAT_ENEMY').slice(0,3);
    if(fallback.length<2)throw Error('目前沒有足夠的可行目標，建議先重開新局');
    eligible.push(fallback);
  }
  const chosen=eligible[Math.abs((state.turns||0)+(state.player.x||0)+(state.player.y||0))%eligible.length];
  return validateQuestProposal({title:`設施勤務：${chosen.map(x=>LABELS[x]).join(' → ').slice(0,28)}`,story:'按照目標順序完成回收與撤離前準備。此任務由程序式備援建立，並非 LLM 生成。',steps:chosen,reward:2,source:'procedural-fallback',reflection:['本地可達性與步驟類型檢查通過','離線模式：未執行模型反思']},state);
}
