import { addLog } from './state.js';
import { grantItem } from './backpack.js';

const ENEMIES = {
  SCAVENGER: { name: '異變拾荒者', maxHp: 45, attack: [8, 14], reward: { water: 1 }, defeatDamage: 0 },
  HUNTER: { name: '感染獵犬', maxHp: 60, attack: [10, 18], reward: { medkit: 1 }, defeatDamage: 0 },
  BRUTE: { name: '重裝突變體', maxHp: 82, attack: [12, 20], reward: { intel: 1 }, defeatDamage: 0 },
};

function randBetween(min, max) { return Math.floor(Math.random() * (max - min + 1)) + min; }

export function createCombat(enemyId='SCAVENGER') {
  const base = ENEMIES[enemyId] || ENEMIES.SCAVENGER;
  return {
    active: true,
    enemyId,
    enemyName: base.name,
    enemyHp: base.maxHp,
    enemyMaxHp: base.maxHp,
    enemyAttack: [...base.attack],
    reward: { ...base.reward },
    defending: false,
    canFlee: true,
    log: [`遭遇 ${base.name}，請立即決定行動。`],
  };
}

export function isInCombat(state) {
  return Boolean(state.combat?.active);
}

function applyRewards(state, reward) {
  for (const [key, value] of Object.entries(reward || {})) {
    if (typeof state.inventory[key] === 'number' && !grantItem(state,key,value)) addLog(state, `背包容量不足，無法帶走 ${key} ×${value}。`);
  }
}

function enemyStrike(state) {
  const combat = state.combat;
  if (!combat?.active) return;
  const raw = randBetween(combat.enemyAttack[0], combat.enemyAttack[1]);
  const damage = combat.defending ? Math.max(3, Math.floor(raw * 0.45)) : raw;
  state.hp = Math.max(0, state.hp - Math.max(1,damage-(state.equipment?.armor||0)*2));
  combat.log.unshift(`${combat.enemyName} 反擊，造成 ${damage} 點傷害。`);
  addLog(state, `${combat.enemyName} 對玩家造成 ${damage} 點傷害。`);
  combat.defending = false;
  if (state.hp <= 0) {
    state.status = 'defeated';
    combat.active = false;
    addLog(state, '玩家在戰鬥中倒下，任務失敗。');
  }
}

export function startCombat(state, enemyId='SCAVENGER', source='區域遭遇') {
  if (state.status !== 'playing' || state.combat?.active) return false;
  state.combat = createCombat(enemyId);
  addLog(state, `${source}：遭遇 ${state.combat.enemyName}。`);
  return true;
}

export function resolveCombatAction(state, action) {
  const combat = state.combat;
  if (!combat?.active || state.status !== 'playing') return { ok: false, reason: '目前沒有進行中的戰鬥。' };

  if (action === 'attack' || action === 'shoot') {
    if(action==='shoot' && (state.inventory.ammo||0)<=0)return {ok:false,reason:'沒有剩餘彈藥。'};
    if(action==='shoot')state.inventory.ammo-=1;
    const damage = action==='shoot'?randBetween(27,35):randBetween(12, 20);
    combat.enemyHp = Math.max(0, combat.enemyHp - damage);
    combat.log.unshift(`你${action==='shoot'?'射擊':'發動近戰攻擊'}，造成 ${damage} 點傷害。`);
    addLog(state, `玩家${action==='shoot'?'射擊':'攻擊'} ${combat.enemyName}，造成 ${damage} 點傷害。`);
    if (combat.enemyHp <= 0) {
      combat.active = false;
      state.enemiesDefeated += 1;
      applyRewards(state, combat.reward);
      addLog(state, `擊敗 ${combat.enemyName}。取得戰利品。`);
      return { ok: true, reason: `成功擊敗 ${combat.enemyName}。`, finished: true };
    }
    enemyStrike(state);
    return { ok: true, reason: '已完成攻擊。' };
  }

  if (action === 'defend') {
    combat.defending = true;
    combat.log.unshift('你採取防禦姿態，準備減少下一次傷害。');
    addLog(state, '玩家進入防禦姿態。');
    enemyStrike(state);
    return { ok: true, reason: '已採取防禦。' };
  }

  if (action === 'medkit') {
    if (state.inventory.medkit <= 0) return { ok: false, reason: '背包中沒有醫療包。' };
    if (state.hp >= state.maxHp) return { ok: false, reason: '目前 HP 已滿，不需使用醫療包。' };
    state.inventory.medkit -= 1;
    const heal = 30;
    state.hp = Math.min(state.maxHp, state.hp + heal);
    combat.log.unshift(`你在戰鬥中使用醫療包，恢復 ${heal} HP。`);
    addLog(state, `戰鬥中使用醫療包，恢復 ${heal} HP。`);
    enemyStrike(state);
    return { ok: true, reason: '已使用醫療包。' };
  }

  if (action === 'flee') {
    if (!combat.canFlee) return { ok: false, reason: '目前無法脫離戰鬥。' };
    const success = Math.random() < 0.6;
    if (success) {
      combat.active = false;
      addLog(state, `成功擺脫 ${combat.enemyName}。`);
      return { ok: true, reason: '成功撤退。', finished: true };
    }
    combat.log.unshift('撤退失敗，敵人追上來了。');
    addLog(state, '戰鬥撤退失敗。');
    enemyStrike(state);
    return { ok: true, reason: '撤退失敗。' };
  }

  return { ok: false, reason: '未知戰鬥行動。' };
}
