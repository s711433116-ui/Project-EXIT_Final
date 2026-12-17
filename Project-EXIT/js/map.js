/** Map cells: # wall, . floor, P start, E extraction, C intel, W water, M medkit, ! hazard. */
export const MAP_ROWS = [
  '######################',
  '#....#..........#....#',
  '#.W..#..C.......#....#',
  '#....#..........#....#',
  '#....#...###.........#',
  '#....#...#......#....#',
  '#........#......#....#',
  '#...!....#...........#',
  '#........#...##......#',
  '#.###................#',
  '#......M......#......#',
  '#.............#...E..#',
  '#.P....!.............#',
  '######################',
];
export const MAP_WIDTH = MAP_ROWS[0].length;
export const MAP_HEIGHT = MAP_ROWS.length;
export const TILE_SIZE = 36;

export function createWorld() {
  if (!MAP_ROWS.every((row) => row.length === MAP_WIDTH)) throw new Error('Map rows have unequal lengths');
  let start = null;
  let extraction = null;
  const tiles = MAP_ROWS.map((row, y) => [...row].map((tile, x) => {
    if (tile === 'P') { start = { x, y }; return '.'; }
    if (tile === 'E') extraction = { x, y };
    return tile;
  }));
  if (!start || !extraction) throw new Error('Map requires player and extraction point');
  return { tiles, start, extraction, width: MAP_WIDTH, height: MAP_HEIGHT };
}

export function tileAt(state, x, y) {
  if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || y < 0 || x >= MAP_WIDTH || y >= MAP_HEIGHT) return '#';
  return state.tiles[y][x];
}

export function paintMap(ctx, state, tick = 0) {
  const n = TILE_SIZE;
  ctx.fillStyle = '#03120e';
  ctx.fillRect(0, 0, MAP_WIDTH * n, MAP_HEIGHT * n);
  for (let y = 0; y < MAP_HEIGHT; y++) {
    for (let x = 0; x < MAP_WIDTH; x++) {
      const px = x * n, py = y * n, tile = state.tiles[y][x];
      if (tile === '#') {
        ctx.fillStyle = (x + 2*y) % 4 === 0 ? '#174535' : '#103629';
        ctx.fillRect(px + 1, py + 1, n - 2, n - 2);
        ctx.strokeStyle = '#2f6951'; ctx.lineWidth = 1; ctx.strokeRect(px + 3, py + 3, n - 6, n - 6);
      } else {
        ctx.fillStyle = (x + y) % 2 ? '#081f19' : '#0b261f';
        ctx.fillRect(px, py, n, n);
        ctx.strokeStyle = '#174031'; ctx.lineWidth = .65; ctx.strokeRect(px + 1, py + 1, n - 2, n - 2);
        if ((x * 5 + y * 7) % 11 === 0) { ctx.fillStyle = '#245543'; ctx.fillRect(px + 6, py + 8, 3, 2); }
      }
      const cx = px + n/2, cy = py + n/2;
      if (tile === 'W' || tile === 'M') {
        ctx.fillStyle = '#6c4b29'; ctx.fillRect(px + 8, py + 8, n-16, n-16);
        ctx.strokeStyle = '#e2bc79'; ctx.lineWidth = 2; ctx.strokeRect(px + 9, py + 9, n-18, n-18);
        ctx.fillStyle = '#e8d1a6'; ctx.font = 'bold 15px sans-serif'; ctx.textAlign='center'; ctx.textBaseline='middle'; ctx.fillText(tile === 'W' ? 'W' : '+', cx, cy+1);
      } else if (tile === 'C') {
        ctx.fillStyle = '#b88ae7'; ctx.shadowColor='#a779e8';ctx.shadowBlur=8;
        ctx.beginPath(); ctx.moveTo(cx,py+7);ctx.lineTo(px+n-8,cy);ctx.lineTo(cx,py+n-7);ctx.lineTo(px+8,cy);ctx.closePath();ctx.fill();ctx.shadowBlur=0;
        ctx.fillStyle = '#34234e';ctx.fillRect(cx-3,cy-3,6,6);
      } else if (tile === '!') {
        ctx.fillStyle = '#9e3d34';ctx.fillRect(px+7,py+7,n-14,n-14);
        ctx.fillStyle = '#ffc0ac';ctx.textAlign='center';ctx.textBaseline='middle';ctx.font='bold 21px sans-serif';ctx.fillText('!',cx,cy+2);
      } else if (tile === 'E') {
        ctx.fillStyle = `rgba(95,231,160,${.15 + .06 * Math.sin(tick/12)})`;ctx.fillRect(px+2,py+2,n-4,n-4);
        ctx.strokeStyle='#72ffc0';ctx.lineWidth=3;ctx.strokeRect(px+5,py+5,n-10,n-10);
        ctx.fillStyle='#9dffce';ctx.font='bold 12px sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText('EX',cx,cy);
      }
    }
  }
  const cx = (state.player.x+.5)*n, cy=(state.player.y+.5)*n;
  ctx.shadowColor='#6ee8f0';ctx.shadowBlur=14;
  ctx.fillStyle='#95f1fc';ctx.beginPath();ctx.arc(cx,cy,11,0,Math.PI*2);ctx.fill();ctx.shadowBlur=0;
  ctx.fillStyle='#053a3f';ctx.beginPath();ctx.arc(cx,cy,6,0,Math.PI*2);ctx.fill();
  ctx.fillStyle='#e7fdff';ctx.beginPath();ctx.moveTo(cx,cy-6);ctx.lineTo(cx-4,cy+4);ctx.lineTo(cx+4,cy+4);ctx.closePath();ctx.fill();
}
