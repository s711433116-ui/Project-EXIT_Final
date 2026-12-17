import assert from 'node:assert/strict';
import test from 'node:test';
import { createInitialState } from '../js/state.js';
import { startCombat, resolveCombatAction, isInCombat } from '../js/combat.js';
import { eligibleEvents, resolveEvent, localEvent } from '../js/events.js';
import { movePlayer } from '../js/player.js';
import { assignMission, updateMissionProgress, claimMissionReward } from '../js/missions.js';

function fresh() { return createInitialState(); }

test('hostile event appears after exploration and triggers actual combat', () => {
  const s=fresh();
  assert.equal(eligibleEvents(s).includes('HOSTILE_CONTACT'),false);
  s.turns=3;
  assert.equal(eligibleEvents(s).includes('HOSTILE_CONTACT'),true);
  assert.equal(resolveEvent(s,'HOSTILE_CONTACT','ENGAGE').ok,true);
  assert.equal(isInCombat(s),true);
  assert.equal(eligibleEvents(s).length,0);
  assert.equal(s.usedEvents.includes('HOSTILE_CONTACT'),true);
  assert.equal(resolveEvent(s,'SUPPLY_STASH','COLLECT_WATER').ok,false);
});

test('attacking wins combat and rewards water exactly once', () => {
  const s=fresh();
  startCombat(s, 'SCAVENGER');
  const prevRandom=Math.random;
  Math.random=()=>0.99999; // 20 damage per hit, enemy counterattack at high range.
  try{
    for(let i=0;i<3;i++) assert.equal(resolveCombatAction(s,'attack').ok,true);
  }finally {Math.random=prevRandom;}
  assert.equal(isInCombat(s),false);
  assert.equal(s.enemiesDefeated,1);
  assert.equal(s.inventory.water,1);
  assert.equal(resolveCombatAction(s,'attack').ok,false);
  assert.equal(s.inventory.water,1);
});

test('defend mitigates enemy strike and medical pack consumes an action', () => {
  const s=fresh();s.inventory.medkit=1;s.hp=70;
  startCombat(s,'SCAVENGER');
  const prevRandom=Math.random;
  Math.random=()=>0; // enemy damage 8, reduced to 3
  try{
    assert.equal(resolveCombatAction(s,'defend').ok,true);
    assert.equal(s.hp,67);
    assert.equal(resolveCombatAction(s,'medkit').ok,true);
    assert.equal(s.inventory.medkit,0);
    assert.equal(s.hp,89); // 67 + 30 - 8
  }finally {Math.random=prevRandom;}
});

test('combat locks out map event triggering', () => {
  const s=fresh(); s.turns=10;
  startCombat(s,'SCAVENGER');
  assert.deepEqual(eligibleEvents(s),[]);
});

test('side mission progression and one-time reward', () => {
  const s=fresh();
  const prevRandom=Math.random;
  Math.random=()=>0; // supply mission
  try { assignMission(s); } finally { Math.random=prevRandom; }
  assert.equal(s.sideMission.id,'supply_chain');
  assert.equal(updateMissionProgress(s).completed,false);
  s.inventory.water=2;
  assert.equal(updateMissionProgress(s).completed,true);
  const before=s.baseResources;
  assert.equal(claimMissionReward(s).ok,true);
  assert.equal(s.baseResources,before+2);
  assert.equal(claimMissionReward(s).ok,false);
});

test('extraction-only side mission is completed after extraction and can be rewarded once', () => {
  const s = fresh();
  const prevRandom = Math.random;
  Math.random = () => 0.4; // field_medic
  try { assignMission(s); } finally { Math.random = prevRandom; }
  assert.equal(s.sideMission.id, 'field_medic');
  s.inventory.medkit = 1;
  assert.equal(updateMissionProgress(s).completed, false);
  s.status = 'extracted';
  assert.equal(updateMissionProgress(s).completed, true);
  const before = s.baseResources;
  assert.equal(claimMissionReward(s).ok, true);
  assert.equal(s.baseResources, before + 2);
  assert.equal(claimMissionReward(s).ok, false);
});
