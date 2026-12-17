import test from 'node:test';
import assert from 'node:assert/strict';

class MockElement {
  constructor(id=''){this.id=id;this.textContent='';this.hidden=false;this.disabled=false;this.children=[];this.style={};this.listeners={};this.dataset={};this.className='';this.classList={toggle() {}};}
  append(...children){this.children.push(...children);}
  replaceChildren(...children){this.children=children;}
  addEventListener(name,handler){this.listeners[name]=handler;}
  querySelectorAll(){return [];}
  getContext(type){
    const constants={FLOAT:5126,TRIANGLES:4,STATIC_DRAW:35044,ARRAY_BUFFER:34962,DEPTH_TEST:2929,CULL_FACE:2884,LEQUAL:515,BACK:1029,VERTEX_SHADER:35633,FRAGMENT_SHADER:35632,COMPILE_STATUS:35713,LINK_STATUS:35714};
    return new Proxy(constants, {get(o,k){
      if(k in o)return o[k];
      if(k==='getShaderParameter'||k==='getProgramParameter')return ()=>true;
      if(k==='getAttribLocation')return ()=>0;
      if(k==='getShaderInfoLog'||k==='getProgramInfoLog')return ()=>'';
      if(k==='createShader'||k==='createProgram'||k==='createBuffer'||k==='getUniformLocation')return ()=>({});
      return ()=>{};
    }});
  }
  getBoundingClientRect(){return {left:0,top:0,width:792,height:504};}
}

test('V7 starts from base terminal and keeps the V6 3D + optional AI intact', async()=>{
  const ids=new Map();
  const docListeners={};
  globalThis.document={
    activeElement:null,
    getElementById(id){if(!ids.has(id))ids.set(id,new MockElement(id));return ids.get(id);},
    createElement:()=>new MockElement(),
    querySelectorAll:()=>[],
    addEventListener:(event,callback)=>{docListeners[event]=callback;},
  };
  globalThis.window={devicePixelRatio:1};
  const previousInterval=globalThis.setInterval;
  const previousFetch=globalThis.fetch;
  globalThis.fetch=async()=>({ok:true,json:async()=>({event_id:'SUPPLY_STASH',title:'補給',message:'補給路線',source:'offline-rules',flavor_text:''})});
  globalThis.setInterval=()=>1;
  try{
    await import('../js/game.js');
    assert.equal(ids.get('hpValue').textContent,'100 / 100');
    assert.equal(ids.get('overlay').hidden,true,'outcome overlay must be hidden on game startup');
    assert.ok(ids.get('sceneHotspots').children.length>=2,'target locations remain navigable via map data');
    assert.match(ids.get('aiAnalysis').textContent,/座標：/);
    assert.equal(ids.get('v7Drawer').hidden,false,'base terminal is shown before deployment');
    await ids.get('v7TerminalBody').listeners.click({target:{closest:()=>({dataset:{v7:'launch'}})}});
    assert.equal(ids.get('v7Drawer').hidden,true,'launch closes base terminal');
    assert.ok(ids.get('firstPersonCanvas').width>0,'WebGL canvas has resolution');
    docListeners.keydown({key:'d',preventDefault(){}});
    assert.match(ids.get('turnValue').textContent,/001/);
    assert.match(ids.get('coordDisplay').textContent,/03/);
    assert.equal(ids.get('overlay').hidden,true);
    // A generated AI suggestion is optional. While pending, gameplay input
    // must still work without clicking a choice in the AI panel.
    await ids.get('eventBtn').listeners.click();
    await new Promise(resolve=>setTimeout(resolve,190));
    assert.ok(ids.get('eventOptions').children.length>0,'AI advisory offers choices');
    const coordinateBefore=ids.get('coordDisplay').textContent;
    docListeners.keydown({key:'d',preventDefault(){}});
    assert.notEqual(ids.get('coordDisplay').textContent,coordinateBefore,'gameplay must continue while AI advice is pending');
    assert.equal(ids.get('overlay').hidden,true);
  }finally{
    globalThis.fetch=previousFetch;
    globalThis.setInterval=previousInterval;
  }
});
