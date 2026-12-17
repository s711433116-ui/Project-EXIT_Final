/** Run from project root: node --test tests/test_game.mjs */
import assert from 'node:assert/strict';
import test from 'node:test';
import { createWorld, MAP_ROWS } from '../js/map.js';
import { createInitialState } from '../js/state.js';
import { movePlayer, tryExtract } from '../js/player.js';
import { useMedkit } from '../js/inventory.js';

function shortestPath(tiles, start, goal, avoidHazard = true) {
  const key = ({ x, y }) => `${x},${y}`;
  const q = [start], previous = new Map([[key(start), null]]);
  for (let i = 0; i < q.length; i++) {
    const cur = q[i];
    if (cur.x === goal.x && cur.y === goal.y) break;
    for (const [dx, dy] of [[1,0],[-1,0],[0,1],[0,-1]]) {
      const next = { x: cur.x+dx, y: cur.y+dy };
      const tile = tiles[next.y]?.[next.x] ?? '#';
      if (tile === '#' || (avoidHazard && tile === '!') || previous.has(key(next))) continue;
      previous.set(key(next), cur); q.push(next);
    }
  }
  if (!previous.has(key(goal))) return null;
  const path = [];
  let node = goal;
  while (previous.get(key(node)) !== null) {
    path.push(node); node = previous.get(key(node));
  }
  return path.reverse();
}
function walk(state, path) {
  for (const next of path) {
    const result = movePlayer(state, next.x-state.player.x, next.y-state.player.y);
    assert.equal(result.moved, true);
  }
}

test('map dimensions, start, exit, objectives and reachable safe path', () => {
  const world = createWorld();
  assert.ok(MAP_ROWS.every(row => row.length === world.width));
  const chip = world.tiles.flatMap((row, y) => row.map((tile, x) => tile === 'C' ? { x,y } : null)).find(Boolean);
  assert.ok(chip);
  assert.ok(shortestPath(world.tiles, world.start, chip));
  assert.ok(shortestPath(world.tiles, chip, world.extraction));
});

test('movement blocked by walls', () => {
  const state = createInitialState();
  const before = { ...state.player };
  assert.equal(movePlayer(state, -10, 0).moved, false);
  assert.deepEqual(state.player, before);
  assert.equal(state.turns, 0);
});

test('extraction requires both objective chip and exact extraction tile', () => {
  const state = createInitialState();
  assert.equal(tryExtract(state).ok, false);
  walk(state, shortestPath(state.tiles,state.player,state.extraction));
  assert.equal(tryExtract(state).ok, false);
  const chip = state.tiles.flatMap((row,y)=>row.map((c,x)=>c==='C'?{x,y}:null)).find(Boolean);
  walk(state,shortestPath(state.tiles,state.player,chip));
  assert.equal(state.inventory.intel,1);
  assert.equal(tryExtract(state).ok,false);
  walk(state,shortestPath(state.tiles,state.player,state.extraction));
  assert.equal(tryExtract(state).ok,true);
  assert.equal(state.status,'extracted');
});

test('hazard removes 25 HP once, medkit heals 40 and can be consumed', () => {
  const state = createInitialState();
  const hazard = state.tiles.flatMap((row,y)=>row.map((c,x)=>c==='!'?{x,y}:null)).find(Boolean);
  const medkit = state.tiles.flatMap((row,y)=>row.map((c,x)=>c==='M'?{x,y}:null)).find(Boolean);
  walk(state,shortestPath(state.tiles,state.player,hazard,false));
  assert.equal(state.hp,75);
  assert.equal(state.tiles[hazard.y][hazard.x],'.');
  walk(state,shortestPath(state.tiles,state.player,medkit,false));
  assert.equal(state.inventory.medkit,1);
  assert.equal(useMedkit(state),true);
  assert.equal(state.hp,100);
  assert.equal(state.inventory.medkit,0);
});
