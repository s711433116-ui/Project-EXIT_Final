import { MAP_WIDTH, MAP_HEIGHT, tileAt, TILE_SIZE } from './map.js';

const directions = [[1,0],[-1,0],[0,1],[0,-1]];
const key = (p) => `${p.x},${p.y}`;

/** Shortest walkable route, prioritizing paths that avoid damaged hazard cells. */
export function findPath(state, destination, avoidHazards = true) {
  if (!destination || !Number.isInteger(destination.x) || !Number.isInteger(destination.y)) return [];
  if (tileAt(state, destination.x, destination.y) === '#') return [];
  const origin = { ...state.player };
  if (origin.x === destination.x && origin.y === destination.y) return [];
  function bfs(avoid) {
    const queue = [origin], parent = new Map([[key(origin), null]]);
    for (let i = 0; i < queue.length; i++) {
      const u = queue[i];
      if (u.x === destination.x && u.y === destination.y) break;
      for (const [dx,dy] of directions) {
        const v={x:u.x+dx,y:u.y+dy},k=key(v),tile=tileAt(state,v.x,v.y);
        if (parent.has(k) || tile === '#' || (avoid && tile === '!')) continue;
        parent.set(k,u); queue.push(v);
      }
    }
    const target=key(destination);
    if (!parent.has(target)) return [];
    const route=[];let at=destination;
    while (at && !(at.x === origin.x && at.y === origin.y)) { route.push(at); at=parent.get(key(at)); }
    return route.reverse();
  }
  const safe = bfs(avoidHazards);
  return safe.length ? safe : (avoidHazards ? bfs(false) : []);
}

export function reachableTargets(state) {
  const found=[];
  for (let y=0;y<MAP_HEIGHT;y++) for (let x=0;x<MAP_WIDTH;x++) {
    const tile=tileAt(state,x,y);
    if (['W','M','C','E'].includes(tile)) {
      const p={x,y},path=findPath(state,p);
      found.push({ ...p,tile,distance:path.length,reachable:path.length>0 || (x===state.player.x && y===state.player.y) });
    }
  }
  return found.filter(t=>t.reachable).sort((a,b)=>a.distance-b.distance);
}

/** Draw an actual navigation route over the playable min-map; no teleportation. */
export function paintNavigation(ctx, route) {
  if (!route?.length) return;
  ctx.save();ctx.lineWidth=3;ctx.strokeStyle='rgba(255,176,72,.9)';ctx.fillStyle='rgba(255,205,101,.7)';
  ctx.beginPath();
  for (let i=0;i<route.length;i++) {
    const x=(route[i].x+.5)*TILE_SIZE,y=(route[i].y+.5)*TILE_SIZE;
    if (!i) ctx.moveTo(x,y); else ctx.lineTo(x,y);
  }
  ctx.stroke();
  for (const p of route) {ctx.beginPath();ctx.arc((p.x+.5)*TILE_SIZE,(p.y+.5)*TILE_SIZE,3,0,Math.PI*2);ctx.fill();}
  ctx.restore();
}
