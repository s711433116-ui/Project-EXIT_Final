/** V7 UI is an overlay terminal; it does not replace or restyle V6's WebGL scene. */
import { STASH_ITEMS, UPGRADE_COSTS, BASE_MAP, BASE_FACILITIES, setLoadout, buyUpgrade, moveInBase, nearFacility, saveProfile } from './base.js';
import { questCandidates, validateQuestProposal, offlineQuest, claimQuest } from './quest.js';
import { snapshotGameState, addLog } from './state.js';
import { usedCapacity, maxCapacity, ITEM_NAMES } from './backpack.js';
const $=id=>document.getElementById(id);
function safeText(v){return String(v??'');}
function button(text,cmd,options={}){const b=document.createElement('button');b.type='button';b.className=`v7-button${options.secondary?' secondary':''}`;b.textContent=text;b.dataset.v7=cmd;if(options.item)b.dataset.item=options.item;if(options.disabled)b.disabled=true;return b;}
function block(text,className='v7-log'){const node=document.createElement('div');node.className=className;node.textContent=text;return node;}
function heading(text,tag='h3'){const node=document.createElement(tag);node.textContent=text;return node;}
function el(tag,className='',text=''){const n=document.createElement(tag);if(className)n.className=className;if(text)n.textContent=text;return n;}
function parseResp(resp){if(!resp.ok)throw Error(`後端 HTTP ${resp.status}`);return resp.json();}
async function post(path,payload,ms=12500){const ctrl=new AbortController();const id=setTimeout(()=>ctrl.abort(),ms);try{return await fetch(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload),signal:ctrl.signal}).then(parseResp);}finally{clearTimeout(id);}}
export function setupV7Terminal(api){
  const backdrop=$('v7Drawer'),root=$('v7TerminalBody'),notice=$('v7Notice');
  let tab='base',busyQuest=false,busyNPC=false,basePosition={x:2,y:2},npcResult=null,lastQuestion='',lastRole='研究員',requestCounter=0;
  const getState=api.getState,getProfile=api.getProfile;
  function notify(text){notice.textContent=text;}
  function open(next=tab){tab=next;backdrop.hidden=false;refresh();}
  function close(){if(api.inBase()){notify('請先從基地出發，再返回遊戲探索。');return;}backdrop.hidden=true;}
  function setTab(next){tab=next;refresh();}
  function refresh(){if(backdrop.hidden)return;
    for(const b of backdrop.querySelectorAll('[data-v7-tab]'))b.classList.toggle('active',b.dataset.v7Tab===tab);
    root.replaceChildren();
    if(tab==='base')renderBase();
    else if(tab==='quest')renderQuest();
    else if(tab==='npc')renderNPC();
    else renderHistory();
  }
  function renderBase(){
    const p=getProfile(),s=getState(),isBase=api.inBase();
    root.append(heading('基地勤務中心 · 倉庫 / 升級 / 裝備配置','h2'));
    root.append(block(isBase?'基地安全區：WASD / 方向鍵移動人物（◆）；靠近設施後可使用相應功能。':'正在執行撤離任務。返回基地需要完成撤離或結束本局。'));
    const grid=el('div','v7-grid'),left=el('section','v7-card'),right=el('section','v7-card');
    left.append(heading('基地小地圖'));
    const map=el('div','v7-base-map');
    BASE_MAP.forEach((line,y)=>[...line].forEach((symbol,x)=>{
      const player=basePosition.x===x&&basePosition.y===y;
      const tile=el('button',`v7-tile${player?' you':BASE_FACILITIES[symbol]?' facility':''}`,player?'◆':BASE_FACILITIES[symbol]?`${symbol} ${BASE_FACILITIES[symbol]}`:'·');
      tile.type='button';tile.dataset.v7='mapStep';tile.dataset.x=String(x);tile.dataset.y=String(y);tile.title=BASE_FACILITIES[symbol]||'基地通道';tile.disabled=!isBase;
      map.append(tile);
    }));left.append(map);
    const controls=el('div','v7-control-row');for(const [name,dir] of [['←',[-1,0]],['↑',[0,-1]],['↓',[0,1]],['→',[1,0]]]){const b=button(name,'baseMove',{secondary:true,disabled:!isBase});b.dataset.dx=String(dir[0]);b.dataset.dy=String(dir[1]);controls.append(b);}left.append(controls);
    left.append(block('W = 倉庫、U = 升級台、Q = 任務終端、N = NPC 通訊站。必須靠近設備才能使用基地功能。'));
    right.append(heading(`基地資源：${p.credits}　永久升級：容量 Lv.${p.upgrades.capacity} ／ 防護 Lv.${p.upgrades.armor} ／ 治療 Lv.${p.upgrades.medical}`));
    right.append(heading('倉庫與本局裝備'));
    const tbl=el('table','v7-loadout');const head=el('thead');const tr=el('tr');['物品','庫存','攜帶量'].forEach(x=>tr.append(el('th','',x)));head.append(tr);tbl.append(head);
    const body=el('tbody');for(const k of STASH_ITEMS){const row=el('tr');row.append(el('td','',ITEM_NAMES[k]),el('td','',String(p.stash[k])));const td=el('td');const input=el('input');input.type='number';input.min='0';input.max=String(p.stash[k]);input.step='1';input.dataset.loadout=k;input.value=String(p.loadout[k]);input.disabled=!isBase||!nearFacility(basePosition,'W');td.append(input);row.append(td);body.append(row);}tbl.append(body);right.append(tbl);
    right.append(button('保存攜帶配置','loadout',{disabled:!isBase||!nearFacility(basePosition,'W')}));
    right.append(block(`背包容量：${9+p.upgrades.capacity*4} 格（保留 2 格給任務晶片）。升級費用只從基地資源扣除。`));
    for(const [type,name] of [['capacity','背包容量 +4'],['armor','護甲 +20 HP'],['medical','醫療效果 +10']]){
      const i=p.upgrades[type],cost=UPGRADE_COSTS[type][i],b=button(cost?`升級 ${name} · ${cost} 點`:`${name} · 已滿級`,'upgrade',{disabled:!isBase||!nearFacility(basePosition,'U')||!cost||p.credits<cost});b.dataset.type=type;right.append(b,el('span','','　'));
    }
    const run=button('▶ 配置完成，進入撤離區','launch',{disabled:!isBase});const launchRow=el('div','v7-control-row');launchRow.append(run);right.append(launchRow);
    right.append(block('本局失敗會失去出發時攜帶及本局搜刮的物資；基地既有物資與升級保留。'));
    grid.append(left,right);root.append(grid);
  }
  function renderQuest(){
    const s=getState(),q=s.dynamicQuest;root.append(heading('AI Quest Agent · 多階段任務','h2'));
    root.append(block('任務來自可執行動作（前往、蒐集、擊敗）組合。模型只能提案，Python Reflection 與瀏覽器即時狀態都要通過檢查，才會寫入遊戲。每局最多一個 AI 任務。'));
    if(!q){
      const available=questCandidates(s);root.append(block(`目前可用任務步驟：${available.map(x=>x.label).join('、')||'無'}。`));
      root.append(button(busyQuest?'正在生成與檢查任務…':'✦ 請 AI 產生本局多階段任務','generateQuest',{disabled:api.inBase()||busyQuest||s.status!=='playing'||available.length<2}));
      if(api.inBase())root.append(block('請先從基地出發。任務生成不是探索的前置條件。'));
      return;
    }
    root.append(heading(q.title),block(q.story),block(`來源：${q.source==='groq'?'Groq LLM 生成':'程序式備援（非 LLM）'} · 進度 ${q.progress} / ${q.steps.length} · 獎勵基地資源 +${q.reward}`));
    for(let i=0;i<q.steps.length;i++){const step=q.steps[i];root.append(block(`${step.done?'✓':'○'} 步驟 ${i+1}：${step.label}${step.target.x!=null?` (${step.target.x},${step.target.y})`:''}`,`v7-step${step.done?' done':''}`));}
    root.append(button(q.claimed?'✓ 已領取':q.completed?'領取任務獎勵':'未完成，尚不能領獎','claimQuest',{disabled:!q.completed||q.claimed||s.status!=='playing'}));
    root.append(heading('Reflection 與工具執行軌跡'));
    for(const line of q.reflection)root.append(block(line));
  }
  function renderNPC(){
    root.append(heading('NPC Agent · 本地知識庫 RAG','h2'));
    root.append(block('NPC 先從 knowledge/world.json 進行 TF-IDF 檢索，再以檢索資料回答；有 GROQ_API_KEY 時使用 Groq 生成對話。答案會列出資料來源，不會直接修改 Game State。'));
    const select=el('select');select.id='v7NpcRole';for(const role of ['研究員','守衛','基地管理員']){const o=el('option','',role);o.value=role;select.append(o);}select.value=lastRole;root.append(select);
    const input=el('textarea');input.id='v7NpcQuestion';input.rows=3;input.maxLength=240;input.placeholder='例如：研究晶片在哪裡？失敗撤離會失去什麼？';input.value=lastQuestion;root.append(input);
    const actions=el('div','v7-control-row');actions.append(button(busyNPC?'檢索與回答中…':'向 NPC 詢問','askNPC',{disabled:busyNPC}));root.append(actions);
    if(npcResult){root.append(heading(npcResult.npc||'NPC'),block(npcResult.answer||'無回答'));root.append(heading('檢索來源 / 可信度'));for(const d of (npcResult.citations||[]))root.append(block(`[${d.id}] ${d.title}：${d.text}`));root.append(block((npcResult.tool_trace||[]).join('\n')+`\n來源：${npcResult.source}`));}
  }
  function renderHistory(){
    const p=getProfile();root.append(heading('跨局紀錄 · 持久化於本機瀏覽器','h2'));
    root.append(block(`已出發 ${p.runs} 局；成功撤離 ${p.history.filter(r=>r.result==='extracted').length} 局；基地資源 ${p.credits}。`));
    if(!p.history.length)root.append(block('尚無已結算紀錄。撤離或任務失敗時會自動記錄，關閉網頁後仍保留。'));
    for(const r of [...p.history].reverse())root.append(block(`第 ${r.run} 局｜${r.result==='extracted'?'✓ 成功撤離':'✕ 任務失敗'}｜擊敗 ${r.kills}｜移動 ${r.steps} 步｜帶回 ${r.loot} 件物資｜AI Quest ${r.quest?'已完成':'未完成'}`));
    root.append(block('注意：紀錄只存於目前瀏覽器的 localStorage。無跨裝置同步；清除網站資料會失去存檔。'));
  }
  async function generateQuest(){
    if(busyQuest||api.inBase())return;
    const s=getState();if(s.status!=='playing'||s.dynamicQuest)return;
    const candidates=questCandidates(s);if(candidates.length<2)return notify('可用目標不足');
    busyQuest=true;const token=++requestCounter;
    notify('Quest Agent 正在產生任務並做 Reflection；不會阻擋遊戲移動。');refresh();
    let proposal;
    try{proposal=await post('./api/quest',{state:snapshotGameState(s),candidates},17000);}
    catch(error){proposal=offlineQuest(s);proposal.reflection.push(`前端離線備援：${error.message}`);}
    busyQuest=false;
    const now=getState();if(token!==requestCounter||now.status!=='playing'||now.dynamicQuest)return;
    try{now.dynamicQuest=validateQuestProposal(proposal,now);}catch(error){
      try{now.dynamicQuest=offlineQuest(now);now.dynamicQuest.reflection.push('本地再次檢查時拒絕過時提案：'+error.message);}catch{return notify('可行目標已變動，請繼續探索或開始新一局。');}
    }
    addLog(now,`AI 多階段任務已建立：${now.dynamicQuest.title}`);
    notify(`已建立：${now.dynamicQuest.title}（${now.dynamicQuest.source==='groq'?'LLM 生成':'程序式備援'}）。`);
    api.onChange();refresh();
  }
  async function askNPC(){
    if(busyNPC)return;
    const role=$('v7NpcRole')?.value||'研究員',question=$('v7NpcQuestion')?.value.trim()||'';
    if(!question||question.length>240)return notify('請輸入 1～240 字的問題');
    lastRole=role;lastQuestion=question;busyNPC=true;notify('NPC 正在檢索世界觀檔案…');refresh();
    try{npcResult=await post('./api/npc',{role,question,state:snapshotGameState(getState())},16000);notify('檢索完成。回答已附上資料來源。');}
    catch(error){npcResult={npc:role,answer:`NPC 後端暫時無法使用：${error.message}。請以 python backend/server.py 啟動。`,citations:[],tool_trace:[],source:'error'};notify('NPC 呼叫失敗；不會影響遊戲。');}
    busyNPC=false;refresh();
  }
  function handleMove(dx,dy){if(!api.inBase())return;moveInBase(basePosition,dx,dy);notify(`基地位置：${basePosition.x},${basePosition.y}`);refresh();}
  async function onClick(ev){
    const target=ev.target.closest?.('[data-v7]');if(!target)return;
    const command=target.dataset.v7,p=getProfile(),s=getState();
    if(command==='baseMove')return handleMove(Number(target.dataset.dx),Number(target.dataset.dy));
    if(command==='mapStep'){
      if(!api.inBase())return;
      const x=Number(target.dataset.x),y=Number(target.dataset.y);if(Math.abs(x-basePosition.x)+Math.abs(y-basePosition.y)!==1)return notify('只能移動到相鄰地板格（不會瞬間傳送）。');
      handleMove(x-basePosition.x,y-basePosition.y);return;
    }
    if(command==='launch'){
      const res=api.deploy();notify(res.reason);if(res.ok){close();generateQuest();}return;
    }
    if(command==='loadout'){
      if(!api.inBase()||!nearFacility(basePosition,'W'))return notify('請先靠近倉庫 W');
      const draft={...p.loadout};
      for(const node of root.querySelectorAll('[data-loadout]')){
        const name=node.dataset.loadout,value=Number(node.value);
        if(!Number.isInteger(value)||value<0||value>p.stash[name])return notify(`物品 ${name} 不能超過倉庫庫存`);
        draft[name]=value;
      }
      const check={...p,loadout:{...p.loadout}};
      // Use the central invariant for each changing entry.
      for(const k of STASH_ITEMS){check.loadout={...check.loadout,[k]:0};}
      for(const k of STASH_ITEMS)if(!setLoadout(check,k,draft[k]))return notify('裝備容量不足，需預留晶片 2 格');
      p.loadout={...check.loadout};saveProfile(p);notify('裝備配置已儲存。');refresh();return;
    }
    if(command==='upgrade'){
      if(!api.inBase()||!nearFacility(basePosition,'U'))return notify('請先靠近升級台 U');
      const res=buyUpgrade(p,target.dataset.type);if(res.ok)saveProfile(p);notify(res.reason);refresh();return;
    }
    if(command==='generateQuest')return generateQuest();
    if(command==='claimQuest'){
      const res=claimQuest(s);notify(res.reason);api.onChange();refresh();return;
    }
    if(command==='askNPC')return askNPC();
  }
  root.addEventListener('click',onClick);
  for(const b of backdrop.querySelectorAll('[data-v7-tab]'))b.addEventListener('click',()=>setTab(b.dataset.v7Tab));
  $('v7CloseBtn').addEventListener('click',close);
  $('v7TerminalBtn').addEventListener('click',()=>open(api.inBase()?'base':tab));
  function handleKey(key){
    if(backdrop.hidden)return false;
    if(api.inBase()){
      const d={w:[0,-1],ArrowUp:[0,-1],s:[0,1],ArrowDown:[0,1],a:[-1,0],ArrowLeft:[-1,0],d:[1,0],ArrowRight:[1,0]}[key];
      if(d){handleMove(...d);return true;}
    }
    if(key==='Escape'){close();return true;}
    return true; // terminal active: do not move in the 3D world while editing it
  }
  return {open,close,refresh,notify,handleKey,isOpen:()=>!backdrop.hidden,refreshQuest:()=>{if(!backdrop.hidden&&tab==='quest')refresh();}};
}
