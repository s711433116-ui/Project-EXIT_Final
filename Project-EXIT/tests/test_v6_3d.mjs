import test from 'node:test';
import assert from 'node:assert/strict';
import {createInitialState} from '../js/state.js';
import {projectionMatrix,viewMatrix,makeWorldMesh,CELL} from '../js/scene3d.js';
import {movePlayer} from '../js/player.js';

const eps = (a,b) => Math.abs(a-b)<1e-5;

test('WebGL perspective uses actual 3D projection and depth coordinates',()=>{
  const p=projectionMatrix(Math.PI/2, 16/9);
  assert.equal(p.length,16);assert.ok(p[0]>0&&p[5]>0);
  assert.equal(p[11],-1);assert.ok(p[14]<0);
  const view=viewMatrix([0,1.6,0],[0,1.6,-1]);
  assert.ok(eps(view[0],1));assert.ok(eps(view[5],1));
  assert.ok(eps(view[10],1));assert.ok(eps(view[13],-1.6));
});

test('world is real 3D triangles with floor, ceiling, walls and placed props',()=>{
  const s=createInitialState();
  const m=makeWorldMesh(s);
  assert.ok(m.vertexCount>5000);
  assert.equal(m.vertexCount%3,0);
  assert.equal(m.data.length,m.vertexCount*10);
  const ys=[],glow=[];
  for(let i=0;i<m.data.length;i+=10){ys.push(m.data[i+1]);glow.push(m.data[i+9]);}
  assert.ok(Math.min(...ys)<.05);
  assert.ok(Math.max(...ys)>3.4);
  assert.ok(glow.some(v=>v>.95));
  assert.ok(CELL>2);
});

test('world mesh changes after collectible is taken: game state owns loot',()=>{
  const s=createInitialState();
  const original=makeWorldMesh(s);
  s.player={x:8,y:2};s.tiles[2][8]='.';s.inventory.intel++;
  const changed=makeWorldMesh(s);
  assert.notEqual(original.vertexCount,changed.vertexCount);
});

test('optional AI event cannot gate core controls or countdown by design', async()=>{
  const {readFile}=await import('node:fs/promises');
  const source=await readFile(new URL('../js/game.js',import.meta.url),'utf8');
  assert.ok(!source.includes('autoTrigger();'));
  const step=source.match(/function doStep\([\s\S]*?\n}\nfunction move\(/)?.[0]||'';
  assert.ok(!step.includes('pendingEvent')&&!step.includes('eventBusy'));
  const move=source.match(/function moveRelative\([\s\S]*?\n}\nfunction controlTick/)?.[0]||'';
  assert.ok(!move.includes('pendingEvent')&&!move.includes('eventBusy'));
  const timer=source.match(/setInterval\(\(\)=>\{\n  if\((?:inBase\|\|)?state.status[\s\S]*?\n},1000\)/)?.[0]||'';
  assert.ok(timer.length>0 && !timer.includes('pendingEvent')&&!timer.includes('eventBusy'));
});
