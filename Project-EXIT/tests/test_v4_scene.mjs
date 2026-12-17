import test from 'node:test';
import assert from 'node:assert/strict';
import { createInitialState } from '../js/state.js';
import { findPath, reachableTargets } from '../js/navigation.js';
import { currentSector, SECTORS, sceneTargets, sceneAdvice } from '../js/scene.js';
import { movePlayer, tryExtract } from '../js/player.js';

test('V4 routes are traversable and avoid hazards when safe route exists', () => {
  const state=createInitialState();
  const chip={x:8,y:2};
  const route=findPath(state,chip);
  assert.ok(route.length>0);
  assert.deepEqual(route.at(-1),chip);
  for(const p of route){assert.notEqual(state.tiles[p.y][p.x],'#');assert.notEqual(state.tiles[p.y][p.x],'!');}
});

test('click navigation does not teleport and obeys existing pickup rules', () => {
  const state=createInitialState();
  const route=findPath(state,{x:8,y:2});
  assert.equal(state.inventory.intel,0);
  for (const p of route) {
    const result=movePlayer(state,p.x-state.player.x,p.y-state.player.y);
    assert.equal(result.moved,true);
  }
  assert.equal(state.inventory.intel,1);
  assert.equal(state.tiles[2][8],'.');
  assert.equal(tryExtract(state).ok,false);
  const exitRoute=findPath(state,state.extraction);
  for(const p of exitRoute)assert.equal(movePlayer(state,p.x-state.player.x,p.y-state.player.y).moved,true);
  assert.equal(tryExtract(state).ok,true);
});

test('scene sector changes with real player coordinates', () => {
  assert.equal(currentSector({x:2,y:12}),'entrance');
  assert.equal(currentSector({x:8,y:2}),'research');
  assert.equal(currentSector({x:15,y:3}),'laboratory');
  assert.equal(currentSector({x:18,y:11}),'evacuation');
  assert.equal(Object.keys(SECTORS).length,4);
});

test('scene target badges point to real reachable map cells', () => {
  const state=createInitialState();
  const targets=sceneTargets(state);
  assert.ok(targets.length>=2);
  assert.equal(targets[0].tile,'C');
  for(const t of targets) {
    assert.equal(state.tiles[t.y][t.x],t.tile);
    assert.equal(findPath(state,{x:t.x,y:t.y}).length,t.distance);
  }
  assert.ok(reachableTargets(state).some(t=>t.tile==='E'));
});

test('AI HUD suggestions adapt to the actual state without claiming LLM inference', () => {
  const state=createInitialState();
  const before=sceneAdvice(state);
  assert.match(before.items[0],/研究紀錄|資料晶片/);
  state.inventory.intel=1;
  const after=sceneAdvice(state);
  assert.match(after.items[0],/EX 撤離點/);
  state.hp=20;
  assert.equal(sceneAdvice(state).risk,'高');
});
