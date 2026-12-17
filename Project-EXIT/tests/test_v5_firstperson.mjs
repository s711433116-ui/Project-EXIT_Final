import test from 'node:test';
import assert from 'node:assert/strict';
import {castRay,projectWorldPoint} from '../js/firstperson.js';
import {createInitialState} from '../js/state.js';
import {maybeEncounterPatrol,settlePatrol} from '../js/patrols.js';
import {resolveCombatAction} from '../js/combat.js';
import {movePlayer} from '../js/player.js';

const state=()=>createInitialState();

test('V5 ray casting measures near wall, far wall, and returns occluder cell',()=>{
  const s=state();
  const east=castRay(s.tiles,2.5,12.5,0);
  const west=castRay(s.tiles,2.5,12.5,Math.PI);
  assert.ok(east.distance>5 && east.distance<25,'start row points along a corridor');
  assert.ok(west.distance>0 && west.distance<2);
  assert.equal(s.tiles[east.cellY][east.cellX],'#');
  assert.equal(s.tiles[west.cellY][west.cellX],'#');
});

test('V5 world projection places target ahead within screen and rejects targets behind camera',()=>{
  const camera={x:2.5,y:12.5,angle:-Math.PI/2};
  const ahead=projectWorldPoint(camera,2.5,10.5,960,540);
  const behind=projectWorldPoint(camera,2.5,13.5,960,540);
  assert.ok(ahead&&ahead.forward>1);
  assert.ok(Math.abs(ahead.sx-480)<1e-6);
  assert.equal(behind,null);
});

test('V5 patrol is visible in state, proximity triggers real combat, victory removes patrol',()=>{
  const s=state();
  assert.equal(s.patrols.length,2);
  assert.equal(maybeEncounterPatrol(s),false);
  movePlayer(s,0,-1);
  assert.equal(maybeEncounterPatrol(s),false);
  movePlayer(s,0,-1);
  assert.equal(maybeEncounterPatrol(s),true);
  assert.equal(s.combat.patrolId,'p1');
  let lastResult;
  for(let i=0;i<6&&s.combat.active;i++){
    const before={...s.combat};
    lastResult=resolveCombatAction(s,'attack');
    settlePatrol(s,before,lastResult);
  }
  assert.equal(s.patrols[0].defeated,true);
  assert.equal(s.enemiesDefeated,1);
  assert.equal(maybeEncounterPatrol(s),false);
});

test('V5 retreat causes cooldown rather than immediate retrigger',()=>{
  const s=state();
  movePlayer(s,0,-1);movePlayer(s,0,-1);
  assert.equal(maybeEncounterPatrol(s),true);
  const oldRandom=Math.random;Math.random=()=>0.01;
  try{
    const previous={...s.combat};
    const result=resolveCombatAction(s,'flee');
    assert.equal(result.finished,true);
    settlePatrol(s,previous,result);
    assert.ok(s.patrols[0].avoidUntil>s.turns);
    assert.equal(maybeEncounterPatrol(s),false);
  }finally{Math.random=oldRandom;}
});

test('V5 complete canvas render succeeds for exploration, encounter, damage and defeat',async()=>{
  const {FirstPersonView}=await import('../js/firstperson.js');
  const s=state();
  const gradient={addColorStop(){}};
  const canvasContext=new Proxy({
    createLinearGradient(){return gradient;},createRadialGradient(){return gradient;}
  },{get(obj,prop){return prop in obj?obj[prop]:(()=>{});}});
  const canvas={width:0,height:0,getBoundingClientRect(){return {width:960,height:540};},getContext(){return canvasContext;},addEventListener(){}};
  const oldWindow=globalThis.window;
  globalThis.window={devicePixelRatio:1};
  try{
    const view=new FirstPersonView(canvas,()=>s);
    view.reset(s);
    view.draw(s,1000);
    const {startCombat}=await import('../js/combat.js');
    startCombat(s,'SCAVENGER','unit test');
    view.draw(s,1100);
    view.attack(18,false);
    view.takeHit();
    view.draw(s,1200);
    s.combat.enemyHp=0;s.combat.active=false;
    view.attack(18,true);
    view.draw(s,1300);
    assert.ok(canvas.width>=360&&canvas.height>=240);
  }finally{globalThis.window=oldWindow;}
});
