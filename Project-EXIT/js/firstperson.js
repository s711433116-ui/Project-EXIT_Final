/** Project E.X.I.T. first-person ray-cast viewport.
 * Canvas 2D projection with genuine depth/occlusion, continuous camera tweening,
 * visible animated opponent and combat hit feedback. No external JS packages.
 * Underlying mission/combat rules remain owned by game.js/combat.js.
 */
import { tileAt, MAP_WIDTH, MAP_HEIGHT } from './map.js';

const FOV = Math.PI / 2.85;
const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
const shortestAngle = a => Math.atan2(Math.sin(a), Math.cos(a));
const distance2 = (a,b,c,d) => Math.hypot(a-c,b-d);

export function castRay(tiles, x, y, angle, maxDistance=25) {
  const dx=Math.cos(angle), dy=Math.sin(angle);
  let mapX=Math.floor(x), mapY=Math.floor(y);
  const deltaX=Math.abs(1/(Math.abs(dx)<1e-9?1e-9:dx));
  const deltaY=Math.abs(1/(Math.abs(dy)<1e-9?1e-9:dy));
  const stepX=dx<0?-1:1, stepY=dy<0?-1:1;
  let sideX=(dx<0?(x-mapX):(mapX+1-x))*deltaX;
  let sideY=(dy<0?(y-mapY):(mapY+1-y))*deltaY;
  let hitSide=0, travel=0;
  for(let i=0;i<65 && travel<maxDistance;i++){
    if(sideX<sideY){mapX+=stepX;travel=sideX;sideX+=deltaX;hitSide=0;}
    else{mapY+=stepY;travel=sideY;sideY+=deltaY;hitSide=1;}
    if(mapX<0||mapY<0||mapX>=MAP_WIDTH||mapY>=MAP_HEIGHT||tiles[mapY]?.[mapX]==='#'){
      const hitX=x+travel*dx,hitY=y+travel*dy;
      const uv=hitSide===0?hitY-Math.floor(hitY):hitX-Math.floor(hitX);
      return {distance:Math.max(.04,travel),side:hitSide,uv,cellX:mapX,cellY:mapY};
    }
  }
  return {distance:maxDistance,side:0,uv:0,cellX:mapX,cellY:mapY};
}

export function projectWorldPoint(camera, x,y, screenWidth,screenHeight) {
  const dx=x-camera.x,dy=y-camera.y;
  const forward=dx*Math.cos(camera.angle)+dy*Math.sin(camera.angle);
  const lateral=-dx*Math.sin(camera.angle)+dy*Math.cos(camera.angle);
  if(forward<=.15)return null;
  const focal=screenWidth/(2*Math.tan(FOV/2));
  const sx=screenWidth/2+(lateral/forward)*focal;
  const size=(screenHeight*.66)/forward;
  return {sx,size,forward,lateral};
}

export class FirstPersonView {
  constructor(canvas, readState) {
    this.canvas=canvas; this.ctx=canvas.getContext('2d',{alpha:false});
    this.readState=readState; this.camera={x:2.5,y:12.5,angle:-Math.PI/2};
    this.target={x:2.5,y:12.5,angle:-Math.PI/2};
    this.mouseTurn=0;this.lastFrame=0;this.walkPhase=0;this.lastX=2.5;this.lastY=12.5;
    this.hitAt=0;this.strikeAt=0;this.deathAt=0;this.damage=0;this.recentEnemy=null;this.combatWasActive=false;
    this.width=960;this.height=540;this.raf=null;
    this.resize();
    if (typeof ResizeObserver!=='undefined') new ResizeObserver(()=>this.resize()).observe(canvas);
    this.frame=this.frame.bind(this);
    if(typeof requestAnimationFrame!=='undefined')this.raf=requestAnimationFrame(this.frame);
    this.setupLook();
  }
  resize(){
    const rect=this.canvas.getBoundingClientRect();
    const dpr=Math.min(window.devicePixelRatio||1,1.5);
    const w=Math.max(360,Math.round((rect.width||960)*dpr));
    const h=Math.max(240,Math.round((rect.height||540)*dpr));
    if(this.canvas.width!==w||this.canvas.height!==h){this.canvas.width=w;this.canvas.height=h;}
    this.width=w;this.height=h;
  }
  setupLook(){
    let down=false,lastX=0;
    this.canvas.addEventListener('pointerdown',e=>{if(e.button!==0)return;down=true;lastX=e.clientX;this.canvas.setPointerCapture?.(e.pointerId);});
    this.canvas.addEventListener('pointermove',e=>{if(!down)return;const diff=e.clientX-lastX;lastX=e.clientX;this.rotate(diff*.005);});
    const stop=()=>{down=false;};this.canvas.addEventListener('pointerup',stop);this.canvas.addEventListener('pointercancel',stop);
  }
  reset(state){
    this.camera={x:state.player.x+.5,y:state.player.y+.5,angle:-Math.PI/2};
    this.target={...this.camera};
    this.hitAt=0;this.strikeAt=0;this.deathAt=0;this.recentEnemy=null;this.combatWasActive=false;
    this.lastX=this.camera.x;this.lastY=this.camera.y;
  }
  rotate(amount){this.target.angle+=amount;}
  turnToward(dx,dy){if(dx===0&&dy===0)return;this.target.angle=Math.atan2(dy,dx);}
  sync(state,{turn=false}={}){
    const newX=state.player.x+.5,newY=state.player.y+.5;
    const dx=newX-this.target.x,dy=newY-this.target.y;
    this.target.x=newX;this.target.y=newY;
    if(turn&&(dx!==0||dy!==0))this.turnToward(dx,dy);
  }
  attack(damage,defeated=false){
    this.hitAt=performance.now();this.damage=damage;
    if(defeated)this.deathAt=this.hitAt;
  }
  takeHit(){this.strikeAt=performance.now();}
  frame(time){
    const dt=clamp((time-(this.lastFrame||time))/1000,.001,.05);this.lastFrame=time;
    const state=this.readState();
    if(state){
      const approach=1-Math.exp(-dt*13);
      this.camera.x+=(this.target.x-this.camera.x)*approach;
      this.camera.y+=(this.target.y-this.camera.y)*approach;
      this.camera.angle+=shortestAngle(this.target.angle-this.camera.angle)*Math.min(1,dt*8);
      if(Math.hypot(this.camera.x-this.lastX,this.camera.y-this.lastY)>.0003)this.walkPhase+=dt*14;
      this.lastX=this.camera.x;this.lastY=this.camera.y;
      this.draw(state,time);
    }
    if(typeof requestAnimationFrame!=='undefined')this.raf=requestAnimationFrame(this.frame);
  }
  draw(state,time){
    const ctx=this.ctx,W=this.width,H=this.height,camera=this.camera;
    const combat=Boolean(state.combat?.active)&&state.status==='playing';
    if(combat){this.recentEnemy={...state.combat};}
    const visualEnemy=combat || (this.deathAt&&time-this.deathAt<880);
    const hitElapsed=time-this.hitAt, playerHitElapsed=time-this.strikeAt;
    const shake=playerHitElapsed>=0&&playerHitElapsed<350?Math.sin(time*.23)*8*(1-playerHitElapsed/350):0;
    const footstep=Math.hypot(this.target.x-camera.x,this.target.y-camera.y)>.03;
    const bob=footstep?Math.sin(this.walkPhase)*H*.008:0;
    const horizon=H*.52+bob+shake;
    const sky=ctx.createLinearGradient(0,0,0,H*.56);
    sky.addColorStop(0,'#060d14');sky.addColorStop(.68,'#172631');sky.addColorStop(1,'#3c2930');
    ctx.fillStyle=sky;ctx.fillRect(0,0,W,horizon);
    const floor=ctx.createLinearGradient(0,horizon,0,H);
    floor.addColorStop(0,'#1b2628');floor.addColorStop(.46,'#10191d');floor.addColorStop(1,'#060c11');
    ctx.fillStyle=floor;ctx.fillRect(0,horizon,W,H-horizon);

    // Perspective floor seam lines and ceiling cable guides reinforce forward motion.
    ctx.strokeStyle='rgba(91,124,136,.13)';ctx.lineWidth=1;
    for(let i=1;i<9;i++){
      const yy=horizon+(H-horizon)*i/(i+2);
      ctx.beginPath();ctx.moveTo(0,yy);ctx.lineTo(W,yy);ctx.stroke();
    }
    const zBuffer=[];
    const colWidth=Math.max(2,Math.ceil(W/380));
    const rayCount=Math.ceil(W/colWidth);
    for(let i=0;i<rayCount;i++){
      const screenX=i*colWidth;
      const relative=(screenX/W-.5);
      const rayAngle=camera.angle+Math.atan(relative*2*Math.tan(FOV/2));
      const hit=castRay(state.tiles,camera.x,camera.y,rayAngle);
      const dist=hit.distance*Math.cos(rayAngle-camera.angle);
      zBuffer[i]=dist;
      const wallH=Math.min(H*3,H*.87/Math.max(dist,.1));
      const start=horizon-wallH*.52;
      const fog=clamp(1-dist/15,.12,1);
      const verticalSeam=hit.uv<.035||hit.uv>.965;
      const rib=Math.floor(hit.uv*9)%9===0;
      const variant=(hit.cellX*11+hit.cellY*17)%4;
      const base=hit.side===0?[50,72,79]:[35,52,60];
      const floorTint=variant*3;
      const redGlow=Math.max(0,1-dist/7)*((hit.cellX+hit.cellY)%7===0?.34:0);
      const r=Math.round((base[0]+floorTint+redGlow*180)*fog);
      const g=Math.round((base[1]+floorTint)*fog);
      const b=Math.round((base[2]+floorTint)*fog);
      ctx.fillStyle=`rgb(${r},${g},${b})`;
      ctx.fillRect(screenX,Math.floor(start),colWidth+1,Math.ceil(wallH));
      ctx.fillStyle=`rgba(3,10,14,${verticalSeam?.53:rib?.19:.035})`;
      ctx.fillRect(screenX,Math.floor(start),colWidth+1,Math.ceil(wallH));
      const panelY=start+wallH*.29;
      if(panelY>=0&&panelY<H){ctx.fillStyle=`rgba(8,13,16,${.14*fog})`;ctx.fillRect(screenX,panelY,colWidth+1,Math.max(1,wallH*.008));}
      if(hit.uv>.82&&hit.uv<.89){ctx.fillStyle=`rgba(232,74,49,${fog*.33})`;ctx.fillRect(screenX,start+wallH*.35,colWidth+1,Math.max(2,wallH*.04));}
      const strip=Math.max(1,wallH*.018);
      if(wallH>36){ctx.fillStyle=`rgba(1,8,11,${fog*.6})`;ctx.fillRect(screenX,start+wallH*.89,colWidth+1,strip);}
    }
    this.drawWorldItems(state,camera,zBuffer,colWidth,time);
    if(visualEnemy)this.drawEnemy(state,time,horizon,combat);
    this.drawWeapon(time,W,H,footstep,bob);

    // Broken CRT, red emergency haze and camera damage feedback.
    const vignette=ctx.createRadialGradient(W*.5,H*.48,W*.08,W*.5,H*.5,W*.68);
    vignette.addColorStop(0,'rgba(0,0,0,0)');vignette.addColorStop(1,'rgba(0,0,0,.65)');
    ctx.fillStyle=vignette;ctx.fillRect(0,0,W,H);
    ctx.fillStyle='rgba(255,255,255,.019)';for(let y=2;y<H;y+=4)ctx.fillRect(0,y,W,1);
    if(playerHitElapsed>=0&&playerHitElapsed<500){ctx.fillStyle=`rgba(210,23,24,${.37*(1-playerHitElapsed/500)})`;ctx.fillRect(0,0,W,H);}
    if(hitElapsed>=0&&hitElapsed<220){ctx.fillStyle=`rgba(255,229,180,${.10*(1-hitElapsed/220)})`;ctx.fillRect(0,0,W,H);}
    ctx.lineWidth=2;ctx.strokeStyle= combat?'#ffaaa1':'#f4e7d8';
    const cx=W*.5,cy=H*.52;
    ctx.beginPath();ctx.moveTo(cx-15,cy);ctx.lineTo(cx-5,cy);ctx.moveTo(cx+5,cy);ctx.lineTo(cx+15,cy);
    ctx.moveTo(cx,cy-15);ctx.lineTo(cx,cy-5);ctx.moveTo(cx,cy+5);ctx.lineTo(cx,cy+15);ctx.stroke();
  }
  drawWorldItems(state,camera,zBuffer,colWidth,time){
    const ctx=this.ctx,W=this.width,H=this.height,items=[];
    for(let y=1;y<MAP_HEIGHT-1;y++)for(let x=1;x<MAP_WIDTH-1;x++){
      const tile=state.tiles[y][x];
      if(!'CWME!'.includes(tile))continue;
      const point=projectWorldPoint(camera,x+.5,y+.5,W,H);
      if(!point||point.forward>15||point.sx<-140||point.sx>W+140)continue;
      items.push({tile,point});
    }
    for(const patrol of state.patrols||[]){
      if(patrol.defeated || state.combat?.active)continue;
      const point=projectWorldPoint(camera,patrol.x+.5,patrol.y+.5,W,H);
      if(point && point.forward<12 && point.sx>-180 && point.sx<W+180){
        items.push({tile:'ENEMY',point});
      }
    }
    items.sort((a,b)=>b.point.forward-a.point.forward);
    for(const {tile,point} of items){
      const center=clamp(Math.floor(point.sx/colWidth),0,zBuffer.length-1);
      if(zBuffer[center]&&zBuffer[center]<point.forward-.2)continue;
      if(tile==='ENEMY'){
        const size=clamp(point.size*.70,30,H*.78);
        const y=H*.57+size*.35;
        ctx.save();ctx.translate(point.sx,y);
        ctx.shadowColor='#ff3c31';ctx.shadowBlur=14;
        ctx.fillStyle='#292e33';ctx.strokeStyle='#a24e44';ctx.lineWidth=Math.max(2,size*.032);
        ctx.beginPath();ctx.moveTo(-size*.22,-size*.58);ctx.lineTo(size*.22,-size*.58);ctx.lineTo(size*.14,-size*.06);ctx.lineTo(-size*.15,-size*.06);ctx.closePath();ctx.fill();ctx.stroke();
        ctx.fillStyle='#12191c';ctx.fillRect(-size*.17,-size*.07,size*.14,size*.2);ctx.fillRect(size*.07,-size*.07,size*.14,size*.2);
        ctx.strokeStyle='#533936';ctx.lineWidth=size*.11;
        ctx.beginPath();ctx.moveTo(-size*.20,-size*.54);ctx.lineTo(-size*.32,-size*.10);ctx.moveTo(size*.20,-size*.54);ctx.lineTo(size*.33,-size*.10);ctx.stroke();
        ctx.fillStyle='#787b73';ctx.beginPath();ctx.ellipse(0,-size*.71,size*.17,size*.19,0,0,Math.PI*2);ctx.fill();
        ctx.fillStyle='#ff5c4f';ctx.fillRect(-size*.11,-size*.75,size*.07,size*.029);ctx.fillRect(size*.04,-size*.75,size*.07,size*.029);
        ctx.restore();
        continue;
      }
      const size=clamp(point.size*.24,12,H*.22);
      const x=point.sx,y=H*.56+point.size*.14;
      const palette={C:'#e5a5ff',W:'#88d5fa',M:'#ff8b78',E:'#8cffb1','!':'#f2645b'};
      const label={C:'資料',W:'水',M:'+',E:'EX','!':'!'}[tile];
      const pulse=1+Math.sin(time*.003+point.forward)*.08;
      ctx.save();ctx.translate(x,y);ctx.scale(pulse,pulse);
      ctx.shadowBlur=18;ctx.shadowColor=palette[tile];ctx.strokeStyle=palette[tile];ctx.lineWidth=2;
      ctx.fillStyle='rgba(5,12,17,.82)';
      ctx.beginPath();ctx.moveTo(0,-size);ctx.lineTo(size*.72,0);ctx.lineTo(0,size);ctx.lineTo(-size*.72,0);ctx.closePath();ctx.fill();ctx.stroke();
      ctx.shadowBlur=0;ctx.fillStyle='#fff';ctx.textAlign='center';ctx.textBaseline='middle';ctx.font=`800 ${Math.max(11,size*.53)}px system-ui`;ctx.fillText(label,0,0);ctx.restore();
    }
  }
  drawEnemy(state,time,horizon,combat){
    const ctx=this.ctx,W=this.width,H=this.height;
    const damagedAge=time-this.hitAt;
    const hurting=damagedAge>=0&&damagedAge<410;
    const dying=!combat&&this.deathAt&&time-this.deathAt<880;
    const fade=dying?1-(time-this.deathAt)/880:1;
    const wobble=Math.sin(time*.003)*6;
    const recoil=hurting?Math.sin(damagedAge*.055)*23*(1-damagedAge/410):0;
    const scale=(combat?.enemyId==='BRUTE'||this.recentEnemy?.enemyId==='BRUTE')?1.26:1;
    const actorH=H*.56*scale, torso=actorH*.36;
    const x=W*.53+wobble+recoil,y=horizon+actorH*.14+(dying?(time-this.deathAt)*.15:0);
    ctx.save();ctx.globalAlpha=fade;ctx.translate(x,y);ctx.scale(scale,scale);
    // Contact shadow and ring ground the sprite in the corridor perspective.
    ctx.fillStyle='rgba(0,0,0,.58)';ctx.beginPath();ctx.ellipse(0,0,actorH*.33,actorH*.07,0,0,Math.PI*2);ctx.fill();
    ctx.lineCap='round';ctx.lineJoin='round';
    const bodyColor=hurting?'#c85854':'#454b51';
    const dark='#141d23';
    const legTilt=Math.sin(time*.006)*4;
    ctx.strokeStyle=dark;ctx.lineWidth=actorH*.10;
    ctx.beginPath();ctx.moveTo(-actorH*.10,-actorH*.41);ctx.lineTo(-actorH*.14+legTilt,-actorH*.03);
    ctx.moveTo(actorH*.10,-actorH*.41);ctx.lineTo(actorH*.14-legTilt,-actorH*.03);ctx.stroke();
    ctx.strokeStyle='#6a3c36';ctx.lineWidth=actorH*.09;
    ctx.beginPath();ctx.moveTo(-actorH*.19,-actorH*.76);ctx.lineTo(-actorH*.33,-actorH*.47+Math.sin(time*.006)*8);
    ctx.moveTo(actorH*.19,-actorH*.76);ctx.lineTo(actorH*.34,-actorH*.5-Math.sin(time*.006)*8);ctx.stroke();
    ctx.fillStyle=bodyColor;
    ctx.beginPath();ctx.moveTo(-torso*.6,-actorH*.82);ctx.lineTo(torso*.6,-actorH*.82);ctx.lineTo(torso*.38,-actorH*.40);ctx.lineTo(-torso*.34,-actorH*.4);ctx.closePath();ctx.fill();
    ctx.strokeStyle='#232f32';ctx.lineWidth=actorH*.015;ctx.stroke();
    for(let i=0;i<5;i++){ctx.strokeStyle=i%2?'#663936':'#132126';ctx.lineWidth=actorH*.009;ctx.beginPath();ctx.moveTo(-torso*.52+i*torso*.19,-actorH*.74);ctx.lineTo(-torso*.16+i*torso*.12,-actorH*.44);ctx.stroke();}
    ctx.fillStyle=hurting?'#ff9882':'#6f6f66';ctx.beginPath();ctx.ellipse(0,-actorH*.98,actorH*.16,actorH*.19,0,0,Math.PI*2);ctx.fill();
    ctx.fillStyle='#202425';ctx.beginPath();ctx.moveTo(-actorH*.15,-actorH*1.01);ctx.lineTo(-actorH*.15,-actorH*1.14);ctx.lineTo(actorH*.12,-actorH*1.12);ctx.lineTo(actorH*.15,-actorH*1.0);ctx.closePath();ctx.fill();
    ctx.shadowColor='#ff3332';ctx.shadowBlur=hurting?25:13;ctx.fillStyle='#ff473c';
    ctx.fillRect(-actorH*.095,-actorH*1.0,actorH*.058,actorH*.027);
    ctx.fillRect(actorH*.038,-actorH*1.0,actorH*.058,actorH*.027);ctx.shadowBlur=0;
    if(hurting){ctx.fillStyle='#fff1e8';ctx.font=`900 ${actorH*.12}px system-ui`;ctx.textAlign='center';ctx.fillText(`-${this.damage}`,0,-actorH*1.35);}
    ctx.restore();
  }
  drawWeapon(time,W,H,walking,bob){
    const ctx=this.ctx;
    const hit=time-this.hitAt;
    const swinging=hit>=0&&hit<380;
    const swing=Math.max(0,1-Math.abs(hit-160)/170);
    const bx=W*.69+(swing?Math.sin((hit/380)*Math.PI)*-W*.12:0);
    const by=H*.94+bob+Math.sin(this.walkPhase)*5*(walking?1:0)-(swing*H*.13);
    ctx.save();ctx.translate(bx,by);ctx.rotate((swing?-.75*Math.sin(hit/380*Math.PI):0)+.15);
    ctx.shadowColor='#050707';ctx.shadowBlur=18;
    ctx.fillStyle='#202b30';ctx.strokeStyle='#6c7776';ctx.lineWidth=3;
    ctx.beginPath();ctx.moveTo(-W*.055,H*.01);ctx.lineTo(-W*.025,-H*.19);ctx.lineTo(W*.035,-H*.21);ctx.lineTo(W*.072,H*.06);ctx.closePath();ctx.fill();ctx.stroke();
    ctx.fillStyle='#868b79';ctx.fillRect(-W*.015,-H*.25,W*.035,H*.16);
    ctx.fillStyle='#2f403e';ctx.fillRect(-W*.026,-H*.045,W*.085,H*.055);
    ctx.restore();
  }
}
