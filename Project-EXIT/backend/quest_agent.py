"""Bounded generative Quest Agent + deterministic Reflection and one revision attempt."""
from __future__ import annotations
import json
import os
import re
import urllib.request
from ai_director import MODEL, API_URL

STEP_IDS={'VISIT_WATER','COLLECT_WATER','VISIT_MEDKIT','COLLECT_MEDKIT','VISIT_INTEL','COLLECT_INTEL','DEFEAT_ENEMY','VISIT_EXIT'}
FALLBACKS=[
 ['VISIT_WATER','COLLECT_WATER','VISIT_EXIT'],
 ['VISIT_MEDKIT','COLLECT_MEDKIT','VISIT_EXIT'],
 ['VISIT_INTEL','COLLECT_INTEL','VISIT_EXIT'],
 ['DEFEAT_ENEMY','VISIT_EXIT'],
]

def safe_candidates(raw):
    if not isinstance(raw,list) or len(raw)>16:raise ValueError('candidates must be a bounded list')
    ids=[]
    for obj in raw:
        if not isinstance(obj,dict):raise ValueError('bad candidate')
        ident=obj.get('id')
        if ident not in STEP_IDS or ident in ids:raise ValueError('candidate unknown or duplicate')
        if ident!='DEFEAT_ENEMY':
            x,y=obj.get('x'),obj.get('y')
            if type(x) is not int or type(y) is not int or x<0 or y<0 or x>=22 or y>=14:
                raise ValueError('invalid coordinates')
        ids.append(ident)
    return ids

def reflection(proposal,available):
    errors=[]
    if not isinstance(proposal,dict):return ['提案不是 JSON 物件']
    if not isinstance(proposal.get('title'),str) or not (2<=len(proposal['title'])<=45):errors.append('標題長度不合法')
    if not isinstance(proposal.get('story'),str) or not (5<=len(proposal['story'])<=240):errors.append('劇情描述不合法')
    steps=proposal.get('steps')
    if not isinstance(steps,list) or not 2<=len(steps)<=4:errors.append('步驟數不是 2 至 4')
    else:
        ids=[s if isinstance(s,str) else s.get('id') if isinstance(s,dict) else None for s in steps]
        if any(i not in available for i in ids):errors.append('包含不可達或未經允許的目標')
        if len(set(ids))!=len(ids):errors.append('步驟重複')
        if not any(i.startswith('COLLECT_') or i=='DEFEAT_ENEMY' for i in ids if isinstance(i,str)):
            errors.append('任務缺乏可操作的搜刮／戰鬥步驟')
        for i in ids:
            if isinstance(i,str) and i.startswith('COLLECT_'):
                visit=i.replace('COLLECT_','VISIT_')
                if visit in ids and ids.index(visit)>ids.index(i):errors.append('搜刮發生在到達區域之前')
    reward=proposal.get('reward',2)
    if type(reward) is not int or not 1<=reward<=3:errors.append('獎勵超出可允許範圍')
    return errors

def groq_json(messages,max_tokens=750):
    payload={'model':MODEL,'temperature':.55,'max_completion_tokens':max_tokens,'response_format':{'type':'json_object'},'messages':messages}
    if MODEL.startswith('openai/gpt-oss'):
        payload.update({'reasoning_format':'hidden','reasoning_effort':'low'})
    req=urllib.request.Request(API_URL,data=json.dumps(payload,ensure_ascii=False).encode(),headers={'Authorization':'Bearer '+os.environ['GROQ_API_KEY'],'Content-Type':'application/json'},method='POST')
    with urllib.request.urlopen(req,timeout=8) as resp:data=json.loads(resp.read(131072))
    choice=data['choices'][0]
    if choice.get('finish_reason')!='stop':raise ValueError('incomplete model output')
    return json.loads(choice['message']['content'])

def offline_quest(available,state,reason='未設定 API Key，程序式備援'):
    valid=[steps for steps in FALLBACKS if set(steps).issubset(available)]
    if not valid:raise ValueError('no safe multi-step quest available')
    # Varies by player state, not random unvalidated generated text.
    seed=(state['turns']+state['location']['x']+state['location']['y']+state.get('player_hp',100))%len(valid)
    steps=valid[seed]
    text={"VISIT_WATER":"進入補給區","COLLECT_WATER":"回收飲水","VISIT_MEDKIT":"前往醫療櫃","COLLECT_MEDKIT":"取回藥品","VISIT_INTEL":"前往資料室","COLLECT_INTEL":"取得晶片","DEFEAT_ENEMY":"排除威脅","VISIT_EXIT":"抵達撤離點"}
    return {'title':'勤務：'+'／'.join(text[i] for i in steps[:2]),'story':'依照目前可通行的地圖目標執行勤務；使用者可不接受，不影響主線。','steps':steps,'reward':2,'source':'procedural-fallback','reflection':['離線備援：'+reason,'候選均為可用目標','規則檢查：'+ '；'.join(reflection({'title':'程序任務','story':'依照目前的地圖執行支線任務。','steps':steps,'reward':2},available) or ['PASS'])]}

def propose_quest(state,raw_candidates):
    available=safe_candidates(raw_candidates)
    if not available:raise ValueError('no possible objectives')
    if not os.getenv('GROQ_API_KEY'):return offline_quest(available,state)
    system=('你是 Project E.X.I.T. 的 Quest Agent。根據狀態和 valid_step_ids，創作一個有趣且合理的多階段任務。'
        '僅能使用 valid_step_ids 中的目標 ID，不能自創道具、位置或對遊戲數值的修改。'
        '輸出 JSON {title:string,story:string,steps:[string ID,...],reward:integer 1..3}。'
        '必須有2至4個不同的步驟，至少一個 COLLECT_* 或 DEFEAT_ENEMY；COLLECT 不能排在對應 VISIT 之前。'
        '任務一旦確立，會由遊戲自行執行步驟與獎勵。')
    user=json.dumps({'state':state,'valid_step_ids':available,'history':state.get('history_summary',{})},ensure_ascii=False)
    trace=[]
    try:
        raw=groq_json([{'role':'system','content':system},{'role':'user','content':user}])
        errs=reflection(raw,available)
        trace.append('第一次 Reflection：'+('PASS' if not errs else 'FAIL '+ '／'.join(errs)))
        if errs:
            raw=groq_json([{'role':'system','content':system},{'role':'user','content':user},{'role':'assistant','content':json.dumps(raw,ensure_ascii=False)},{'role':'user','content':'上份提案有問題：'+ '；'.join(errs)+'。請修正並重新給完整 JSON。'}])
            errs=reflection(raw,available)
            trace.append('修正後 Reflection：'+('PASS' if not errs else 'FAIL '+ '／'.join(errs)))
        if errs:raise ValueError('Reflection failed')
        return {'title':raw['title'],'story':raw['story'],'steps':[s if isinstance(s,str) else s['id'] for s in raw['steps']],'reward':raw.get('reward',2),'source':'groq','reflection':trace+['交給瀏覽器，以目前 Game State 再驗證一次']}
    except (ValueError,KeyError,TypeError,IndexError,TimeoutError,Exception) as exc:
        return offline_quest(available,state,'模型輸出或連線無效 ('+type(exc).__name__+')')
