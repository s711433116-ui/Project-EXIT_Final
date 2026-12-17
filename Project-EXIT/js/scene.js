import { reachableTargets } from './navigation.js';

export const SECTORS = Object.freeze({
  entrance: {title:'西側設施走廊 · B2', plate:'scene-entry.webp', atmosphere:'可見一處研究工作台與封存的補給箱。'},
  research: {title:'研究資料室 · B2', plate:'scene-lab.webp', atmosphere:'機房仍有微弱照明，安全閘門尚未復原。'},
  laboratory: {title:'實驗室外廊 · B2', plate:'scene-lab.webp', atmosphere:'實驗區警示燈閃爍，請留意隱藏風險。'},
  evacuation: {title:'東側撤離通道 · B2', plate:'scene-evac.webp', atmosphere:'緊急出口已標記，確認攜帶研究資料後撤離。'},
});

export function currentSector(position) {
  if (position.x <= 7 && position.y >= 8) return 'entrance';
  if (position.x <= 10 && position.y < 8) return 'research';
  if (position.x > 10 && position.y < 8) return 'laboratory';
  return 'evacuation';
}

const visuals = {
  W:{title:'補給箱 · 飲用水',icon:'▣',position:[76,63]},
  M:{title:'醫療補給櫃',icon:'✚',position:[82,58]},
  C:{title:'研究紀錄 · 資料晶片',icon:'▤',position:[42,57]},
  E:{title:'撤離點 · EX',icon:'⇢',position:[64,32]},
};

/** World-space targets are mapped to mini-map positions; the scene badges route there. */
export function sceneTargets(state) {
  const available=reachableTargets(state);
  const prioritize=state.inventory.intel ? ['E','M','W'] : ['C','W','M','E'];
  available.sort((a,b)=>prioritize.indexOf(a.tile)-prioritize.indexOf(b.tile) || a.distance-b.distance);
  return available.slice(0,3).map(target=>({
    ...target,...visuals[target.tile],important:target.tile===(state.inventory.intel ? 'E':'C'),
  }));
}

export function sceneAdvice(state, pendingEvent=false) {
  const inCombat=Boolean(state.combat?.active);
  const targets=reachableTargets(state);
  const objective=state.inventory.intel ? targets.find(t=>t.tile==='E') : targets.find(t=>t.tile==='C');
  const urgent=state.remainingTime<=75 || state.hp<=35;
  const risk=inCombat?'危急':urgent?'高':state.hp<=65?'中':'低';
  const items=[];
  if (inCombat) {
    items.push('已遭遇敵對目標，暫停移動；優先處理戰鬥。');
    if (state.inventory.medkit>0 && state.hp<=50)items.push('HP 偏低，可在戰鬥中使用醫療包。');
    else items.push('視敵人 HP，選擇攻擊、防禦或撤退。');
  } else if (pendingEvent) {
    items.push('AI 事件僅供選用，可以不選擇並繼續移動。');
    items.push('若要採用，按右側選項；遊戲系統會驗證效果。');
  } else if (!state.inventory.intel) {
    items.push(`先前往研究紀錄區，取得資料晶片${objective ? `（距離 ${objective.distance} 格）` : ''}。`);
    if (state.inventory.water<1)items.push('補給不足，沿途可搜刮飲用水。');
    else items.push('保留醫療包，遇到危險格時評估是否繞路。');
  } else {
    items.push(`研究晶片已回收，前往 EX 撤離點${objective ? `（距離 ${objective.distance} 格）` : ''}。`);
    if (state.hp<=65)items.push('生命值偏低，優先治療或選擇安全路線。');
    else items.push('可視剩餘時間完成支線任務，再執行撤離。');
  }
  if (state.remainingTime<=90)items.push('倒數將結束，請停止非必要探索，優先撤離。');
  else if (state.sideMission && !state.sideMission.completed)items.push(`支線進度：${state.sideMission.title.replace('支線任務：','')}（${state.sideMission.progress}/${state.sideMission.target}）。`);
  return {risk,items:items.slice(0,3),objective};
}
