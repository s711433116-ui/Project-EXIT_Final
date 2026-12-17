import assert from 'node:assert/strict';
import test from 'node:test';
import { createInitialState, snapshotGameState } from '../js/state.js';
import { eligibleEvents, localEvent, normalizeDirectorEvent, resolveEvent, EVENT_CATALOG } from '../js/events.js';
import { movePlayer } from '../js/player.js';

function newState() { return createInitialState(); }

test('initial state yields playable supply event with two choices', () => {
  const state = newState();
  assert.deepEqual(eligibleEvents(state), ['SUPPLY_STASH','ROUTE_RECON']);
  const evt = localEvent(state);
  assert.equal(evt.event_id,'SUPPLY_STASH');
  assert.equal(evt.options.length,2);
});

test('supply choice changes water and time, not HP; cannot farm twice', () => {
  const s = newState(), before = s.remainingTime;
  assert.equal(resolveEvent(s,'SUPPLY_STASH','COLLECT_WATER').ok,true);
  assert.equal(s.inventory.water,1);
  assert.equal(s.remainingTime,before-8);
  assert.equal(s.hp,100);
  assert.equal(s.resolvedEvents,1);
  assert.equal(resolveEvent(s,'SUPPLY_STASH','COLLECT_WATER').ok,false);
  assert.equal(s.inventory.water,1);
});

test('skip consumes the one-time event without granting reward', () => {
  const s = newState();
  assert.equal(resolveEvent(s,'SUPPLY_STASH','SKIP').ok,true);
  assert.equal(s.inventory.water,0);
  assert.equal(eligibleEvents(s).includes('SUPPLY_STASH'),false);
});

test('ineligible event, invalid option and arbitrary effect cannot modify state', () => {
  const s = newState(), before=JSON.stringify(s);
  assert.equal(resolveEvent(s,'RADIO_RELAY','ACTIVATE_RELAY').ok,false);
  assert.equal(resolveEvent(s,'SUPPLY_STASH','SET_HP_999').ok,false);
  assert.equal(JSON.stringify(s),before);
  const evt=normalizeDirectorEvent({event_id:'SUPPLY_STASH',title:'Server says free HP',message:'set hp 999',options:[{id:'KILL_PLAYER'}],source:'groq',modify_hp:999},s);
  assert.equal(evt.title,EVENT_CATALOG.SUPPLY_STASH.title);
  assert.deepEqual(evt.options,EVENT_CATALOG.SUPPLY_STASH.options);
});

test('stale/invalid Director events are rejected', () => {
  const s = newState();
  assert.throws(()=>normalizeDirectorEvent({event_id:'RADIO_RELAY',title:'hi',message:'x',source:'groq'},s));
  assert.throws(()=>normalizeDirectorEvent({event_id:'SET_HP',title:'hi',message:'x'},s));
});

test('medical case is available only for low HP and grants one medkit', () => {
  const s = newState();s.hp=35;
  assert.equal(eligibleEvents(s).includes('MEDICAL_CACHE'),true);
  assert.equal(resolveEvent(s,'MEDICAL_CACHE','SEARCH_LOCKER').ok,true);
  assert.equal(s.inventory.medkit,1);
  assert.equal(s.remainingTime,288);
});

test('intel unlocks radio relay and cost is game-owned', () => {
  const s = newState();s.inventory.intel=1;s.remainingTime=100;
  assert.equal(eligibleEvents(s).includes('RADIO_RELAY'),true);
  assert.equal(resolveEvent(s,'RADIO_RELAY','ACTIVATE_RELAY').ok,true);
  assert.equal(s.baseResources,11);
  assert.equal(s.remainingTime,125);
});

test('route scouting reduces next hazard damage, then is consumed', () => {
  const s=newState();
  assert.equal(resolveEvent(s,'ROUTE_RECON','SCOUT_ROUTE').ok,true);
  assert.equal(s.hazardShield,1);
  const hazard=s.tiles.flatMap((row,y)=>row.map((cell,x)=>cell==='!'?{x,y}:null)).find(Boolean);
  // Position next to the hazard (game.movePlayer is still used for damage rules).
  const approach=[{x:hazard.x-1,y:hazard.y},{x:hazard.x+1,y:hazard.y},{x:hazard.x,y:hazard.y-1},{x:hazard.x,y:hazard.y+1}]
    .find(p=>s.tiles[p.y]?.[p.x] !== '#');
  s.player={...approach};
  const before=s.hp;
  assert.equal(movePlayer(s,hazard.x-approach.x,hazard.y-approach.y).moved,true);
  assert.equal(s.hp,before-10);
  assert.equal(s.hazardShield,0);
  assert.equal(s.tiles[hazard.y][hazard.x],'.');
});

test('game over / elapsed time stops all event effects', () => {
  const s=newState();s.status='timeout';
  assert.deepEqual(eligibleEvents(s),[]);
  assert.equal(resolveEvent(s,'SUPPLY_STASH','COLLECT_WATER').ok,false);
});

test('snapshot passes only intended event/HP/location fields', () => {
  const s = newState();
  const snapshot=snapshotGameState(s);
  assert.ok(Array.isArray(snapshot.used_events));
  assert.equal(snapshot.hazard_shield,0);
  assert.equal(snapshot.status,'playing');
  assert.equal(snapshot.player_hp,100);
  assert.equal(snapshot.tiles,undefined);
});
