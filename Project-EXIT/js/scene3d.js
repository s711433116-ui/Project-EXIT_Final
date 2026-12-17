/**
 * Project E.X.I.T. V6 — real GPU 3D scene (WebGL perspective, triangle meshes,
 * depth buffering and physically located enemies). No CDN, no external packages.
 * The existing discrete map remains the authority for collision, combat and loot.
 */
import { MAP_WIDTH, MAP_HEIGHT } from './map.js';

export const CELL = 3.1;
export const ROOM_H = 3.7;
const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
const ease = (from, to, dt, speed=12) => from + (to-from)*(1-Math.exp(-dt*speed));
const deltaAngle = n => Math.atan2(Math.sin(n),Math.cos(n));
const identity = () => new Float32Array([1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]);

export function projectionMatrix(fovy, aspect, near=.07, far=160){
  const f=1/Math.tan(fovy/2),nf=1/(near-far);
  return new Float32Array([f/aspect,0,0,0,0,f,0,0,0,0,(far+near)*nf,-1,0,0,2*far*near*nf,0]);
}
function dot(a,b){return a[0]*b[0]+a[1]*b[1]+a[2]*b[2];}
function cross(a,b){return [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];}
function normalize(a){const l=Math.hypot(...a)||1;return a.map(v=>v/l);}
export function viewMatrix(eye,target){
  const z=normalize(eye.map((v,i)=>v-target[i]));
  const x=normalize(cross([0,1,0],z));
  const y=cross(z,x);
  return new Float32Array([x[0],y[0],z[0],0,x[1],y[1],z[1],0,x[2],y[2],z[2],0,-dot(x,eye),-dot(y,eye),-dot(z,eye),1]);
}
// Column-major multiplication: out = a * b.
function mul(a,b){const o=new Float32Array(16);for(let c=0;c<4;c++)for(let r=0;r<4;r++){let v=0;for(let k=0;k<4;k++)v+=a[k*4+r]*b[c*4+k];o[c*4+r]=v;}return o;}
function transform(x,y,z,yaw=0,lean=0){
  const c=Math.cos(yaw),s=Math.sin(yaw),l=Math.cos(lean),q=Math.sin(lean);
  const translation=identity();translation[12]=x;translation[13]=y;translation[14]=z;
  const yawM=new Float32Array([c,0,-s,0,0,1,0,0,s,0,c,0,0,0,0,1]);
  const leanM=new Float32Array([l,q,0,0,-q,l,0,0,0,0,1,0,0,0,0,1]);
  return mul(mul(translation,yawM),leanM);
}

function newMesh(){return { data: [], vertexCount: 0};}
function tri(mesh,pts,n,color,glow=0){
  for(const p of pts){mesh.data.push(...p,...n,...color,glow);mesh.vertexCount++;}
}
function quad(mesh,a,b,c,d,n,color,glow=0){tri(mesh,[a,b,c],n,color,glow);tri(mesh,[a,c,d],n,color,glow);}
export function addBox(mesh,cx,cy,cz,sx,sy,sz,color,glow=0){
  const x=cx-sx/2,X=cx+sx/2,y=cy-sy/2,Y=cy+sy/2,z=cz-sz/2,Z=cz+sz/2;
  quad(mesh,[x,y,Z],[X,y,Z],[X,Y,Z],[x,Y,Z],[0,0,1],color,glow);
  quad(mesh,[X,y,z],[x,y,z],[x,Y,z],[X,Y,z],[0,0,-1],color,glow);
  quad(mesh,[X,y,Z],[X,y,z],[X,Y,z],[X,Y,Z],[1,0,0],color,glow);
  quad(mesh,[x,y,z],[x,y,Z],[x,Y,Z],[x,Y,z],[-1,0,0],color,glow);
  quad(mesh,[x,Y,Z],[X,Y,Z],[X,Y,z],[x,Y,z],[0,1,0],color,glow);
  quad(mesh,[x,y,z],[X,y,z],[X,y,Z],[x,y,Z],[0,-1,0],color,glow);
}
function box(mesh,x,z,sx,sy,sz,color,glow=0,base=0){addBox(mesh,x,base+sy/2,z,sx,sy,sz,color,glow);}
const floorColors=[[.17,.21,.23],[.15,.19,.21],[.18,.22,.23],[.13,.18,.20]];
const wallColors=[[.22,.29,.34],[.20,.27,.31],[.19,.25,.29],[.24,.27,.28]];
const hash=(x,z)=>Math.abs((x*73856093+z*19349663)%104729);
const isOpen=(tiles,x,z)=>z>=0&&x>=0&&z<tiles.length&&x<tiles[z].length&&tiles[z][x]!=='#';

export function makeWorldMesh(state){
  const mesh=newMesh(),tiles=state.tiles;
  for(let z=0;z<MAP_HEIGHT;z++)for(let x=0;x<MAP_WIDTH;x++){
    const v=tiles[z][x],wx=(x+.5)*CELL,wz=(z+.5)*CELL,n=hash(x,z),choice=n%4;
    if(v==='#'){
      // Only faces adjacent to a corridor are actually exposed; full solid geometry
      // gives real 3D occlusion and is simpler to maintain across map variants.
      addBox(mesh,wx,ROOM_H/2,wz,CELL,ROOM_H,CELL,wallColors[choice]);
      if(isOpen(tiles,x+1,z)||isOpen(tiles,x-1,z)||isOpen(tiles,x,z+1)||isOpen(tiles,x,z-1)){
        if(n%5===0){
          addBox(mesh,wx,ROOM_H*.77,wz,CELL*.94,.055,CELL*.94,[.39,.35,.30]);
          addBox(mesh,wx,ROOM_H*.15,wz,CELL*.94,.07,CELL*.94,[.08,.13,.17]);
        }
        // Physical access doors, lab glazing and wall fixtures on exposed sides.
        // They sit flush against solid wall cells and do not alter game collision.
        for(const [dx,dz] of [[1,0],[-1,0],[0,1],[0,-1]]){
          if(!isOpen(tiles,x+dx,z+dz))continue;
          const vertical=dx!==0,sideX=wx+dx*(CELL/2+.015),sideZ=wz+dz*(CELL/2+.015);
          const sx=vertical?.055:CELL*.72,sz=vertical?CELL*.72:.055;
          if(n%9===0){
            addBox(mesh,sideX,1.55,sideZ,sx,3.0,sz,[.13,.26,.32]);
            addBox(mesh,sideX,2.31,sideZ,vertical?.07:CELL*.43,.66,vertical?CELL*.43:.07,[.07,.33,.40],.1);
            addBox(mesh,sideX,2.40,sideZ,vertical?.084:CELL*.30,.06,vertical?CELL*.30:.084,[.17,.72,.83],.67);
            const off=.64;
            addBox(mesh,sideX+(vertical?dx*.06:off),1.15,sideZ+(vertical?off:dz*.06),vertical?.09:.09,.25,vertical?.09:.09,[.17,.93,.70],.9);
          }else if(n%7===0){
            addBox(mesh,sideX,2.09,sideZ,vertical?.07:CELL*.67,1.15,vertical?CELL*.67:.07,[.09,.27,.33]);
            addBox(mesh,sideX,2.67,sideZ,vertical?.13:CELL*.73,.11,vertical?CELL*.73:.13,[.34,.50,.54]);
            addBox(mesh,sideX,1.52,sideZ,vertical?.13:CELL*.73,.11,vertical?CELL*.73:.13,[.34,.50,.54]);
            addBox(mesh,sideX,2.10,sideZ,vertical?.13:.10,1.17,vertical?.10:.13,[.23,.42,.48]);
          }else if(n%11===0){
            addBox(mesh,sideX,2.22,sideZ,vertical?.075:.58,.40,vertical?.58:.075,[.68,.33,.16],.36);
          }
        }
      }
      continue;
    }
    const c=floorColors[choice];
    box(mesh,wx,wz,CELL-.04,.14,CELL-.04,c);
    // Seamed square floor tiles, visible in perspective.
    if(n%3===0){
      box(mesh,wx,wz,CELL*.85,.008,.022,[.32,.34,.33],0,.084);
      box(mesh,wx,wz,.022,.008,CELL*.85,[.28,.32,.33],0,.084);
    }
    box(mesh,wx,wz,CELL-.035,.19,CELL-.035,[.11,.19,.23],0,ROOM_H-.02);
    // Ceiling lighting: fluorescent light bars alternating with emergency red lights.
    if((x+2*z)%7===0){
      box(mesh,wx,wz,1.3,.06,.3,[.65,.86,.88],.98,ROOM_H-.24);
      box(mesh,wx,wz,1.48,.09,.43,[.10,.18,.22],0,ROOM_H-.17);
    }else if((x+z*3)%11===0){
      box(mesh,wx,wz,.55,.10,.55,[1,.19,.12],1.0,ROOM_H-.19);
    }
    // Wall pipe runners and floor guide paint at key thresholds.
    if((x+z)%9===0){
      box(mesh,wx,wz,.68,.014,.09,[.74,.49,.14],.10,.09);
    }
    // Sparse loose papers (3D physical quads) and subtle water sheen.
    if(n%13===0){
      const off=((n%5)-2)*.11;
      box(mesh,wx+off,wz+.27,.43,.006,.36,[.59,.56,.45],0,.085);
    }
    if(n%17===0){
      box(mesh,wx+.27,wz-.14,1.15,.007,.75,[.11,.23,.27],.05,.09);
    }
    // Decorative crates do not obstruct the center of traversable cells.
    if(n%31===0&&v==='.'){
      box(mesh,wx+.96,wz+.90,.54,.62,.58,[.31,.32,.25]);
      box(mesh,wx+.96,wz+.90,.6,.08,.65,[.61,.43,.23],0,.62);
    }
    // Architectural beams add visual depth to long corridors.
    if(n%19===0&&v==='.'){
      box(mesh,wx,wz,CELL-.07,.16,.25,[.24,.31,.35],0,ROOM_H-.18);
    }
    if(v==='E'){
      box(mesh,wx,wz,CELL*.82,.06,CELL*.82,[.16,.71,.49],.45,.12);
      box(mesh,wx,wz,CELL*.55,.10,.19,[.31,.98,.58],.9,.21);
    }
    if(v==='!'){
      box(mesh,wx,wz,CELL*.82,.014,.22,[.75,.17,.12],.35,.105);
      box(mesh,wx,wz,.22,.014,CELL*.82,[.75,.17,.12],.35,.105);
    }
    if(v==='W'){
      box(mesh,wx,wz,.88,.9,.74,[.34,.28,.17]);
      box(mesh,wx,wz,.94,.09,.81,[.63,.49,.27],0,.84);
      box(mesh,wx,wz,.45,.28,.48,[.29,.75,.86],.38,.93);
    }
    if(v==='M'){
      box(mesh,wx,wz,.85,.9,.73,[.42,.52,.43]);
      box(mesh,wx,wz,.60,.12,.77,[.92,.19,.17],.35,.66);
      box(mesh,wx,wz,.14,.48,.77,[.92,.19,.17],.35,.66);
    }
    if(v==='C'){
      box(mesh,wx,wz,1.65,1.08,.78,[.25,.31,.36]);
      box(mesh,wx,wz,1.25,.06,.8,[.45,.52,.56],0,1.09);
      box(mesh,wx,wz,.94,.72,.13,[.05,.23,.35],.45,1.14);
      box(mesh,wx,wz,.63,.34,.14,[.20,.93,1.00],1.00,1.40);
    }
  }
  return mesh;
}

function enemyMesh(kind='SCAVENGER'){
  const mesh=newMesh();
  const skin=kind==='HUNTER'?[.47,.54,.39]:kind==='BRUTE'?[.57,.32,.27]:[.47,.51,.48];
  const armor=kind==='HUNTER'?[.23,.29,.24]:[.19,.27,.30];
  if(kind==='HUNTER'){
    // Distinct quadruped silhouette — torso, shoulders, head and four paws.
    box(mesh,0,0,1.65,.80,.79,armor,0,.68);
    box(mesh,0,-.60,.65,.62,.62,skin,0,.94);
    for(const x of [-.57,.57])for(const z of [-.27,.30])box(mesh,x,z,.25,.57,.24,skin);
    box(mesh,-.20,-.94,.13,.09,.13,[1,.24,.17],.9,1.15);
    box(mesh,.20,-.94,.13,.09,.13,[1,.24,.17],.9,1.15);
    box(mesh,0,-.96,.32,.15,.12,[.52,.20,.17],0,.81);
  }else{
    box(mesh,0,0,.78,1.06,.39,armor,0,.86);
    box(mesh,0,-.07,.48,.52,.48,skin,0,1.68);
    box(mesh,0,-.36,.40,.20,.12,[.20,.27,.28],0,1.92);
    for(const x of [-.48,.48]){
      box(mesh,x,0,.25,.91,.27,skin,0,.88);
      box(mesh,x*.55,0,.28,.82,.32,armor,0,.02);
    }
    for(const x of [-.16,.16])box(mesh,x,-.315,.09,.09,.08,[1,.18,.14],.94,1.71);
    box(mesh,0,.22,.88,.17,.14,[.65,.25,.20],.38,.95);
  }
  return mesh;
}
function toArrayFloat(mesh){return new Float32Array(mesh.data);}
function shader(gl,type,source){const s=gl.createShader(type);gl.shaderSource(s,source);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));return s;}
function program(gl,vert,frag){const p=gl.createProgram();gl.attachShader(p,shader(gl,gl.VERTEX_SHADER,vert));gl.attachShader(p,shader(gl,gl.FRAGMENT_SHADER,frag));gl.linkProgram(p);if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p));return p;}
const VS=`precision mediump float;
attribute vec3 aPos;attribute vec3 aNormal;attribute vec3 aColor;attribute float aGlow;
uniform mat4 uView;uniform mat4 uProj;uniform mat4 uModel;
varying vec3 vNormal,vColor,vPos;varying float vGlow;
void main(){vec4 p=uModel*vec4(aPos,1.0);vPos=p.xyz;
vNormal=mat3(uModel)*aNormal;vColor=aColor;vGlow=aGlow;
gl_Position=uProj*uView*p;}`;
const FS=`precision mediump float;
varying vec3 vNormal,vColor,vPos;varying float vGlow;
uniform vec3 uCamera;uniform float uTime;uniform float uHit;
void main(){vec3 n=normalize(vNormal);float light=max(0.0,dot(n,normalize(vec3(-0.22,0.85,0.36))));
float ambient=0.32+0.41*light;
float nearLight=1.25*exp(-distance(vPos.xz,uCamera.xz)/15.0);
vec3 col=vColor*(ambient+nearLight*.52);
float flare=pow(max(0.0,sin(vPos.x*0.12+vPos.z*0.075+uTime*2.0)),6.0);
col+=vec3(0.28,0.02,0.018)*flare*.30;
col+=vColor*vGlow*(1.3+0.15*sin(uTime*4.0));
col=mix(col,vec3(1.0,0.12,0.10),uHit*.8);
float fog=clamp(distance(uCamera,vPos)/77.0,0.0,.75);
col=mix(col,vec3(.025,.045,.064),fog);
gl_FragColor=vec4(pow(max(col,vec3(0.0)),vec3(.83)),1.0);}`;

export class WebGL3DView{
  constructor(canvas,readState){
    this.canvas=canvas;this.readState=readState;
    const gl=canvas.getContext('webgl',{antialias:true,alpha:false,depth:true,powerPreference:'high-performance'});
    if(!gl)throw Error('瀏覽器不支援 WebGL。');
    this.gl=gl;this.program=program(gl,VS,FS);
    this.locations={};
    for(const k of ['aPos','aNormal','aColor','aGlow'])this.locations[k]=gl.getAttribLocation(this.program,k);
    for(const k of ['uView','uProj','uModel','uCamera','uTime','uHit'])this.locations[k]=gl.getUniformLocation(this.program,k);
    this.meshes={};this.worldVersion=null;this.worldSignature='';
    this.camera={x:2.5,y:12.5,angle:-Math.PI/2};this.target={...this.camera};
    this.lastFrame=0;this.walkPhase=0;this.hitAt=-100000;this.strikeAt=-100000;this.deathAt=-100000;this.damage=0;this.recentEnemy=null;
    this.enemyMeshes={};for(const k of ['SCAVENGER','HUNTER','BRUTE'])this.enemyMeshes[k]=this.createGPU(enemyMesh(k));
    gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);gl.enable(gl.CULL_FACE);gl.cullFace(gl.BACK);
    this.bindLook();this.resize();
    if(typeof ResizeObserver!=='undefined')new ResizeObserver(()=>this.resize()).observe(canvas);
    this.frame=this.frame.bind(this);
    if(typeof requestAnimationFrame !== 'undefined') this.raf=requestAnimationFrame(this.frame);
  }
  createGPU(mesh){const gl=this.gl,buf=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,buf);gl.bufferData(gl.ARRAY_BUFFER,toArrayFloat(mesh),gl.STATIC_DRAW);return {buf,count:mesh.vertexCount};}
  deleteGPU(mesh){if(mesh)this.gl.deleteBuffer(mesh.buf);}
  signature(state){return state.tiles.map(row=>row.join('')).join('|');}
  buildWorld(state){this.deleteGPU(this.meshes.world);this.meshes.world=this.createGPU(makeWorldMesh(state));this.worldVersion=state.tiles;this.worldSignature=this.signature(state);}
  bindLook(){
    let pointer=null,last=0;
    this.canvas.addEventListener('pointerdown',event=>{if(event.button!==0)return;pointer=event.pointerId;last=event.clientX;this.canvas.setPointerCapture?.(event.pointerId);});
    this.canvas.addEventListener('pointermove',event=>{if(pointer!==event.pointerId)return;const amount=event.clientX-last;last=event.clientX;this.rotate(amount*.005);});
    for(const key of ['pointercancel','pointerup'])this.canvas.addEventListener(key,()=>{pointer=null;});
  }
  resize(){const r=this.canvas.getBoundingClientRect(),dpr=Math.min(window.devicePixelRatio||1,1.5),w=Math.max(320,Math.round((r.width||960)*dpr)),h=Math.max(210,Math.round((r.height||540)*dpr));if(this.canvas.width!==w||this.canvas.height!==h){this.canvas.width=w;this.canvas.height=h;}}
  reset(state){this.camera={x:state.player.x+.5,y:state.player.y+.5,angle:-Math.PI/2};this.target={...this.camera};this.buildWorld(state);this.hitAt=-100000;this.strikeAt=-100000;this.deathAt=-100000;this.recentEnemy=null;}
  rotate(amount){this.target.angle+=amount;}
  turnToward(dx,dy){if(dx||dy)this.target.angle=Math.atan2(dy,dx);}
  sync(state,{turn=false}={}){const x=state.player.x+.5,y=state.player.y+.5,dx=x-this.target.x,dy=y-this.target.y;this.target.x=x;this.target.y=y;if(turn)this.turnToward(dx,dy);
    // Rebuild on loot pickup/hazard consumption so 3D props disappear immediately.
    if(this.signature(state)!==this.worldSignature)this.buildWorld(state);
  }
  attack(damage,defeated=false){this.hitAt=performance.now();this.damage=damage;if(defeated)this.deathAt=this.hitAt;this.showImpact(damage,defeated);}
  takeHit(){this.strikeAt=performance.now();}
  showImpact(damage,dead){const screen=this.canvas.closest('.scene-view');if(!screen)return;
    const old=screen.querySelector('.impact-number');if(old)old.remove();
    const mark=document.createElement('div');mark.className='impact-number';mark.textContent=dead?`-${damage} · 擊倒`:`-${damage}`;
    screen.append(mark);setTimeout(()=>mark.remove(),850);
    const blade=screen.querySelector('.weapon-swing');if(blade){blade.classList.remove('slash');void blade.offsetWidth;blade.classList.add('slash');setTimeout(()=>blade.classList.remove('slash'),380);}
  }
  bindAttributes(buffer){const gl=this.gl,loc=this.locations;gl.bindBuffer(gl.ARRAY_BUFFER,buffer);const stride=10*4;
    for(const [name,size,off] of [['aPos',3,0],['aNormal',3,12],['aColor',3,24],['aGlow',1,36]]){gl.enableVertexAttribArray(loc[name]);gl.vertexAttribPointer(loc[name],size,gl.FLOAT,false,stride,off);}
  }
  drawGPU(mesh,model=identity(),hit=0){const gl=this.gl,loc=this.locations;this.bindAttributes(mesh.buf);gl.uniformMatrix4fv(loc.uModel,false,model);gl.uniform1f(loc.uHit,hit);gl.drawArrays(gl.TRIANGLES,0,mesh.count);}
  drawEnemy(enemyId,x,z,yaw=0,hit=0,death=0,bob=0,front=false){const gl=this.gl;
    const model=transform(x,death>0?-death*.63:bob,z,yaw,death*Math.PI*.46);
    if(front){gl.disable(gl.DEPTH_TEST);gl.disable(gl.CULL_FACE);} 
    this.drawGPU(this.enemyMeshes[enemyId]||this.enemyMeshes.SCAVENGER,model,hit);
    if(front){gl.enable(gl.DEPTH_TEST);gl.enable(gl.CULL_FACE);}
  }
  frame(now){const dt=clamp((now-(this.lastFrame||now))/1000,.001,.07);this.lastFrame=now;
    const state=this.readState();if(state){this.camera.x=ease(this.camera.x,this.target.x,dt,12);this.camera.y=ease(this.camera.y,this.target.y,dt,12);this.camera.angle+=deltaAngle(this.target.angle-this.camera.angle)*Math.min(1,dt*9);this.walkPhase+=dt*10;
      this.draw(state,now);
    }
    this.raf=requestAnimationFrame(this.frame);
  }
  draw(state,time){
    const gl=this.gl,loc=this.locations,w=this.canvas.width,h=this.canvas.height;
    gl.viewport(0,0,w,h);gl.clearColor(.018,.030,.042,1);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);gl.useProgram(this.program);
    const camera=this.camera,fx=Math.cos(camera.angle),fz=Math.sin(camera.angle);
    const eye=[camera.x*CELL,1.65+Math.sin(this.walkPhase)*.008,camera.y*CELL];
    const goal=[eye[0]+fx,eye[1]-.035,eye[2]+fz];
    gl.uniformMatrix4fv(loc.uView,false,viewMatrix(eye,goal));gl.uniformMatrix4fv(loc.uProj,false,projectionMatrix(Math.PI*.435,w/h));
    gl.uniform3fv(loc.uCamera,new Float32Array(eye));gl.uniform1f(loc.uTime,time/1000);
    if(!this.meshes.world||this.worldVersion!==state.tiles)this.buildWorld(state);
    this.drawGPU(this.meshes.world);
    for(const patrol of state.patrols||[]){
      if(patrol.defeated||state.combat?.active)continue;
      const yaw=Math.atan2(eye[0]-(patrol.x+.5)*CELL,eye[2]-(patrol.y+.5)*CELL);
      this.drawEnemy(patrol.enemyId,(patrol.x+.5)*CELL,(patrol.y+.5)*CELL,yaw,0,0,Math.sin(time*.002+patrol.x)*.045);
    }
    const fighting=Boolean(state.combat?.active)&&state.status==='playing';
    if(fighting)this.recentEnemy={...state.combat};
    const hitElapsed=time-this.hitAt,deadElapsed=time-this.deathAt;
    if(fighting||(deadElapsed>=0&&deadElapsed<900&&this.recentEnemy)){
      const combat=fighting?state.combat:this.recentEnemy;
      // Battle target remains visible and reacts in 3D. The underlying HP is owned
      // exclusively by combat.js, never the renderer.
      const x=eye[0]+fx*4.0,z=eye[2]+fz*4.0;
      const hit=hitElapsed>=0&&hitElapsed<260?(1-hitElapsed/260):0;
      const death=!fighting&&deadElapsed>=0?clamp(deadElapsed/650,0,1):0;
      this.drawEnemy(combat.enemyId||'SCAVENGER',x,z,-camera.angle-Math.PI/2,hit,death,Math.sin(time*.006)*.035,true);
    }
  }
}
