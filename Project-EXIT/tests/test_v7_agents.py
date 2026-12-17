import os
import sys
import unittest
from pathlib import Path
from unittest.mock import patch
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'backend'))
from validator import safe_game_state
from quest_agent import safe_candidates, reflection, propose_quest
from npc_agent import retrieve, npc_answer, terms

class V7AgentsTest(unittest.TestCase):
    def setUp(self):
        self.state=safe_game_state({'inventory':{'intel':0,'water':0,'medkit':0},'location':{'x':2,'y':12}})
        self.candidates=[{'id':'VISIT_WATER','x':2,'y':2},{'id':'COLLECT_WATER','x':2,'y':2},{'id':'VISIT_EXIT','x':18,'y':11}]

    def test_candidate_whitelist_and_coords(self):
        self.assertEqual(safe_candidates(self.candidates),['VISIT_WATER','COLLECT_WATER','VISIT_EXIT'])
        with self.assertRaises(ValueError):safe_candidates([{'id':'INFINITE_HP','x':2,'y':2}])
        with self.assertRaises(ValueError):safe_candidates([{'id':'VISIT_WATER','x':300,'y':2}])
        with self.assertRaises(ValueError):safe_candidates([{'id':'VISIT_WATER','x':2,'y':2}]*2)

    def test_reflection_rejects_unreachable_duplicate_and_reversed(self):
        valid={'title':'資料勤務','story':'先前往水源再回收', 'steps':['VISIT_WATER','COLLECT_WATER','VISIT_EXIT'],'reward':2}
        self.assertEqual(reflection(valid,safe_candidates(self.candidates)),[])
        self.assertTrue(reflection(dict(valid,steps=['VISIT_WATER','VISIT_WATER']),safe_candidates(self.candidates)))
        self.assertTrue(reflection(dict(valid,steps=['COLLECT_WATER','VISIT_WATER']),safe_candidates(self.candidates)))
        self.assertTrue(reflection(dict(valid,reward=999),safe_candidates(self.candidates)))

    def test_fallback_source_never_claims_llm(self):
        with patch.dict(os.environ,{'GROQ_API_KEY':''}):
            out=propose_quest(self.state,self.candidates)
        self.assertEqual(out['source'],'procedural-fallback')
        self.assertEqual(reflection(out,safe_candidates(self.candidates)),[])
        self.assertTrue(out['reflection'])

    def test_llm_bad_proposal_retries_then_safe_fallback(self):
        with patch.dict(os.environ,{'GROQ_API_KEY':'fake'}),patch('quest_agent.groq_json',side_effect=[
            {'title':'假的好任務','story':'任務有不存在的事件', 'steps':['GO_MOON','VISIT_EXIT'], 'reward':99},
            {'title':'仍然錯誤','story':'錯誤獎勵太大', 'steps':['VISIT_WATER','COLLECT_WATER'], 'reward':1000}
        ]) as mocked:
            out=propose_quest(self.state,self.candidates)
        self.assertEqual(out['source'],'procedural-fallback')
        self.assertEqual(mocked.call_count,2)

    def test_npc_retrieval_and_grounded_offline_reply(self):
        self.assertTrue(terms('研究晶片'))
        got=retrieve('研究晶片 撤離點')
        self.assertTrue(got)
        with patch.dict(os.environ,{'GROQ_API_KEY':''}):
            response=npc_answer('研究晶片要去哪裡撤離？','研究員',self.state)
        self.assertEqual(response['source'],'retrieval-only')
        self.assertTrue(response['citations'])
        self.assertIn(response['citations'][0]['title'],response['answer'])
        with self.assertRaises(ValueError):npc_answer('Z'*241,'研究員',self.state)
        with self.assertRaises(ValueError):npc_answer('你好','不存在的 NPC',self.state)

if __name__=='__main__':unittest.main()
