import test from 'node:test';
import assert from 'node:assert/strict';
import {createInitialState} from '../js/state.js';
import {usedCapacity,maxCapacity,grantItem,fits} from '../js/backpack.js';
import {collectAt} from '../js/inventory.js';
import {defaultProfile,normalizeProfile,beginExpedition,settleExpedition,setLoadout,buyUpgrade,saveProfile,loadProfile,moveInBase,nearFacility} from '../js/base.js';
import {searchCache,nearbyCache} from '../js/scavenge.js';
import {questCandidates,validateQuestProposal,updateQuest,claimQuest,offlineQuest} from '../js/quest.js';

test('V7 backpack restricts pickups and leaves item tile for later',()=>{
  const s=createInitialState();s.inventory.water=9;
  assert.equal(usedCapacity(s),9);assert.equal(fits(s,'water'),false);
  assert.equal(collectAt(s,2,2),false);assert.equal(s.tiles[2][2],'W');assert.equal(s.inventory.water,9);
  assert.equal(grantItem(s,'medkit'),false);
});
test('base loadout consumes stock; successful extraction credits stash and is idempotent',()=>{
  const p=defaultProfile(),s=createInitialState();
  const res=beginExpedition(p,s);
  assert.equal(res.ok,true);assert.equal(p.stash.water,1);assert.equal(p.stash.medkit,0);
  assert.equal(s.inventory.water,1);assert.equal(s.capacity,9);
  s.inventory.water=2;s.inventory.medkit=1;s.status='extracted';
  const saved=settleExpedition(p,s);assert.equal(saved.ok,true);assert.equal(saved.loot,3);
  assert.equal(p.stash.water,3);assert.equal(p.stash.medkit,1);assert.equal(settleExpedition(p,s).ok,false);
  assert.equal(p.history.length,1);assert.equal(p.history[0].result,'extracted');
});
test('failed expedition loses carried loot, preserves existing stash and permanent upgrades',()=>{
  const p=defaultProfile();p.upgrades.armor=1;
  const s=createInitialState();assert.equal(beginExpedition(p,s).ok,true);
  const remain={...p.stash};
  s.inventory.water=3;s.inventory.scrap=2;s.status='defeated';
  assert.equal(settleExpedition(p,s).ok,true);assert.deepEqual(p.stash,remain);
  assert.equal(p.upgrades.armor,1);assert.equal(p.history.at(-1).loot,0);
});
test('upgrades and loadout limited by credits/stash/capacity',()=>{
  const p=defaultProfile();assert.equal(setLoadout(p,'water',3),false);
  assert.equal(setLoadout(p,'medkit',1),true);
  assert.equal(buyUpgrade(p,'capacity').ok,true);assert.equal(p.credits,8);
  assert.equal(buyUpgrade(p,'armor').ok,true);assert.equal(p.credits,3);
  assert.equal(buyUpgrade(p,'medical').ok,false);
  const s=createInitialState();beginExpedition(p,s);assert.equal(maxCapacity(s),13);assert.equal(s.maxHp,120);
});
test('base can move one step; facilities require proximity',()=>{
  const b={x:2,y:2};assert.equal(nearFacility(b,'W'),true);assert.equal(nearFacility(b,'U'),false);
  assert.equal(moveInBase(b,1,0),true);assert.equal(nearFacility(b,'U'),false);assert.equal(moveInBase(b,1,0),true);assert.equal(nearFacility(b,'U'),true);
  assert.equal(moveInBase(b,0,-1),true);assert.equal(nearFacility(b,'U'),true);
  assert.equal(moveInBase(b,100,0),false);
});
test('persistent profile normalizes untrusted records and roundtrips',()=>{
  const memory=new Map();const store={getItem:k=>memory.get(k)||null,setItem:(k,v)=>memory.set(k,v)};
  const p=defaultProfile();p.credits=49;p.history.push({run:1,result:'extracted',kills:1,steps:14,loot:2,quest:true});
  assert.equal(saveProfile(p,store),true);const q=loadProfile(store);
  assert.equal(q.credits,49);assert.equal(q.history.length,1);
  assert.equal(normalizeProfile({version:1,credits:-50}).credits,0);
});
test('quest proposals require reachable unique steps, correct order, bounded reward',()=>{
  const s=createInitialState(),c=questCandidates(s);
  assert.ok(c.some(x=>x.id==='VISIT_INTEL'));
  assert.throws(()=>validateQuestProposal({title:'失效任務',story:'請到未知空間完成不可能步驟',steps:['GO_TO_MOON','VISIT_EXIT'],reward:2},s));
  assert.throws(()=>validateQuestProposal({title:'錯誤順序',story:'蒐集早於前往補給點',steps:['COLLECT_WATER','VISIT_WATER'],reward:2},s));
  assert.throws(()=>validateQuestProposal({title:'重複目標',story:'不可重複出現相同的任務步驟',steps:['VISIT_WATER','VISIT_WATER'],reward:2},s));
  const q=validateQuestProposal({title:'研究區補給任務',story:'先找到水箱再取回補給，最後靠近撤離點。',steps:['VISIT_WATER','COLLECT_WATER','VISIT_EXIT'],reward:2,source:'groq'},s);
  assert.equal(q.steps.length,3);assert.equal(q.source,'groq');
});
test('quest executes in order; one-time reward and offline transparency',()=>{
  const s=createInitialState();
  s.dynamicQuest=validateQuestProposal({title:'水資源行動',story:'前往安全補給區找到水，再抵達撤離點。',steps:['VISIT_WATER','COLLECT_WATER','VISIT_EXIT'],reward:2,source:'groq'},s);
  s.player={x:2,y:2};grantItem(s,'water');s.tiles[2][2]='.';
  updateQuest(s);assert.equal(s.dynamicQuest.progress,2);
  assert.equal(claimQuest(s).ok,false);
  s.player={...s.extraction};updateQuest(s);assert.equal(s.dynamicQuest.completed,true);
  const before=s.baseResources;assert.equal(claimQuest(s).ok,true);assert.equal(s.baseResources,before+2);
  assert.equal(claimQuest(s).ok,false);
  const fallback=offlineQuest(createInitialState());assert.equal(fallback.source,'procedural-fallback');
});

test('finite crates produce scrap/food/ammo; full backpack leaves rest for later',()=>{
  const s=createInitialState();s.player={x:3,y:12};
  assert.equal(nearbyCache(s).id,'cache_entry');
  assert.equal(searchCache(s).ok,true);
  assert.equal(s.inventory.food,1);assert.equal(s.inventory.scrap,1);
  assert.equal(searchCache(s).ok,false);
  s.player={x:12,y:9};const a=searchCache(s);assert.equal(a.ok,true);assert.equal(s.inventory.ammo,2);
  s.player={x:18,y:9};s.inventory.water=9;s.inventory.medkit=0;s.inventory.intel=0;
  assert.equal(searchCache(s).ok,false);assert.equal(nearbyCache(s).id,'cache_east');
  s.inventory.water=0;assert.equal(searchCache(s).ok,true);
});

test('shoot consumes ammo and visibly-relevant combat damage; food restores HP',async()=>{
  const {startCombat,resolveCombatAction}=await import('../js/combat.js');
  const {useFood}=await import('../js/inventory.js');
  const s=createInitialState();s.inventory.ammo=1;s.inventory.food=1;
  startCombat(s,'SCAVENGER');const prev=s.combat.enemyHp;
  const outcome=resolveCombatAction(s,'shoot');assert.equal(outcome.ok,true);assert.equal(s.inventory.ammo,0);
  assert.ok(s.combat.enemyHp<prev);assert.equal(resolveCombatAction(s,'shoot').ok,false);
  s.combat.active=false;s.hp=60;assert.equal(useFood(s),true);assert.equal(s.inventory.food,0);assert.equal(s.hp,75);
});
