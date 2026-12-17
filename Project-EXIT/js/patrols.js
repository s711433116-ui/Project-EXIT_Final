/** Map-space encounter triggers; patrols are explicit scenario entities, not AI-created mutations. */
import { startCombat } from './combat.js';

export function createPatrols(){
  return [
    {id:'p1',x:3,y:10,enemyId:'SCAVENGER',name:'異變拾荒者',defeated:false,avoidUntil:0},
    {id:'p2',x:14,y:6,enemyId:'HUNTER',name:'感染獵犬',defeated:false,avoidUntil:0},
  ];
}
export function maybeEncounterPatrol(state){
  if(state.status!=='playing'||state.combat?.active)return false;
  for(const patrol of state.patrols || []){
    if(patrol.defeated||state.turns<patrol.avoidUntil)continue;
    if(Math.abs(state.player.x-patrol.x)+Math.abs(state.player.y-patrol.y)<=1){
      if(startCombat(state,patrol.enemyId,'設施內巡邏敵人')){
        state.combat.patrolId=patrol.id;
        return true;
      }
    }
  }
  return false;
}
export function settlePatrol(state, combatBefore, actionResult){
  if(!combatBefore?.patrolId || !actionResult.ok || !actionResult.finished)return;
  const p=(state.patrols||[]).find(p=>p.id===combatBefore.patrolId);
  if(!p)return;
  if(state.combat.enemyHp<=0)p.defeated=true;
  else p.avoidUntil=state.turns+5;
}
