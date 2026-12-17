import { addLog } from './state.js';

const MISSION_POOL = [
  {
    id: 'supply_chain',
    title: '支線任務：補給回收',
    description: '在撤離前至少帶回 2 份飲用水。',
    type: 'inventory',
    key: 'water',
    target: 2,
    rewardText: '基地資源 +2',
    reward: { baseResources: 2 },
  },
  {
    id: 'field_medic',
    title: '支線任務：戰地救護',
    description: '至少保留 1 個醫療包並成功撤離。',
    type: 'extract_with_item',
    key: 'medkit',
    target: 1,
    rewardText: '基地資源 +2（撤離後自動結算）',
    reward: { baseResources: 2 },
  },
  {
    id: 'hostile_cleanup',
    title: '支線任務：清除威脅',
    description: '擊敗 1 名敵人，降低撤離風險。',
    type: 'combat_win',
    target: 1,
    rewardText: '基地資源 +1，飲用水 +1',
    reward: { baseResources: 1, inventory: { water: 1 } },
  },
];

export function assignMission(state) {
  const index = Math.floor(Math.random() * MISSION_POOL.length);
  const m = MISSION_POOL[index];
  state.sideMission = {
    ...m,
    progress: 0,
    completed: false,
    claimed: false,
  };
  addLog(state, `新支線任務：${m.title}`);
  return state.sideMission;
}

export function updateMissionProgress(state) {
  const m = state.sideMission;
  if (!m || m.completed) return m;
  if (m.type === 'inventory') m.progress = state.inventory[m.key] || 0;
  else if (m.type === 'combat_win') m.progress = state.enemiesDefeated || 0;
  else if (m.type === 'extract_with_item') m.progress = state.status === 'extracted' ? (state.inventory[m.key] || 0) : 0;

  if (m.progress >= m.target && (m.type !== 'extract_with_item' || state.status === 'extracted')) {
    m.completed = true;
  }
  return m;
}

export function claimMissionReward(state) {
  const m = updateMissionProgress(state);
  if (!m) return { ok: false, reason: '目前沒有支線任務。' };
  if (!m.completed) return { ok: false, reason: '支線任務尚未完成。' };
  if (m.claimed) return { ok: false, reason: '支線任務獎勵已領取。' };
  if (m.reward.baseResources) state.baseResources += m.reward.baseResources;
  if (m.reward.hp) state.hp = Math.min(state.maxHp, state.hp + m.reward.hp);
  if (m.reward.inventory) {
    for (const [k, v] of Object.entries(m.reward.inventory)) state.inventory[k] += v;
  }
  m.claimed = true;
  addLog(state, `已完成支線任務：${m.title}，獲得獎勵：${m.rewardText}`);
  return { ok: true, reason: m.rewardText };
}
