"""Small transparent local TF-IDF retrieval with optional grounded Groq NPC dialogue."""
from __future__ import annotations
import json
import math
import os
import re
from pathlib import Path
from collections import Counter
from quest_agent import groq_json
CORPUS=json.loads((Path(__file__).resolve().parent.parent/'knowledge'/'world.json').read_text(encoding='utf-8'))
NPCS={'守衛':'守衛阿嶽','研究員':'研究員林博士','基地管理員':'基地管理員陳姐'}

def terms(text):
    text=text.lower()
    chars=re.findall(r'[\u4e00-\u9fff]+|[a-z0-9]+',text)
    tokens=[]
    for c in chars:
        if re.match(r'[\u4e00-\u9fff]',c):tokens += [c[i:i+2] for i in range(max(0,len(c)-1))] + ([c] if len(c)==1 else [])
        else:tokens.append(c)
    return tokens

def retrieve(query,limit=3):
    q=Counter(terms(query));docs=[Counter(terms(row['title']+' '+row['text'])) for row in CORPUS]
    if not q:return []
    scored=[]
    for doc,row in zip(docs,CORPUS):
        score=0
        for t,qt in q.items():
            if t in doc:
                df=sum(t in d for d in docs)
                score+=math.log((len(docs)+1)/(df+.5)+1)*min(doc[t],3)*min(qt,3)
        if score:scored.append((score,row))
    scored.sort(key=lambda x:-x[0]);return [dict(r,score=round(s,2)) for s,r in scored[:limit]]

def npc_answer(question,role='研究員',state=None):
    if not isinstance(question,str) or not 1<=len(question.strip())<=240:raise ValueError('question length invalid')
    if role not in NPCS:raise ValueError('unknown NPC')
    docs=retrieve(question)
    if not docs: return {'npc':NPCS[role],'answer':'目前沒有查到與問題相符的設施檔案。我不能確認這件事，建議先調查附近區域。','source':'retrieval-only','citations':[],'tool_trace':['RAG 檢索：0 筆可用資料']}
    context='\n'.join(f"[{d['id']}] {d['title']}：{d['text']}" for d in docs)
    if os.environ.get('GROQ_API_KEY'):
        try:
            raw=groq_json([
                {'role':'system','content':f'你扮演{NPCS[role]}，回答使用者的遊戲世界觀問題。只能根據資料引用內容回答，不得宣稱未知事實，繁體中文 120 字內。輸出 JSON {{"answer":"..."}}，不得自行修改角色狀態。'},
                {'role':'user','content':f'遊戲資料：\n{context}\n\n問題：{question}'},
            ],300)
            answer=raw.get('answer')
            if not isinstance(answer,str) or not 1<=len(answer)<=240:raise ValueError('invalid answer')
            return {'npc':NPCS[role],'answer':answer,'source':'groq-rag','citations':[{'id':d['id'],'title':d['title'],'text':d['text']} for d in docs],'tool_trace':['檢索到 '+str(len(docs))+' 筆本地世界觀資料','使用檢索內容呼叫 LLM 生成 NPC 回答']}
        except Exception as exc:
            pass
    relevant=docs[0]
    return {'npc':NPCS[role],'answer':f"依設施檔案《{relevant['title']}》：{relevant['text']}", 'source':'retrieval-only','citations':[{'id':d['id'],'title':d['title'],'text':d['text']} for d in docs],'tool_trace':['本地 TF-IDF 檢索 '+str(len(docs))+' 筆','無 API 或失敗：直接引用資料，不假裝模型已生成']}
