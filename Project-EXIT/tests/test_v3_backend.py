import unittest
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent.parent / 'backend'))
from event_catalog import eligible_event_ids, format_event, EVENTS
from validator import safe_game_state


def sample():
    return {
        'player_hp': 100,
        'inventory': {'intel': 0, 'water': 0, 'medkit': 0},
        'location': {'x': 2, 'y': 12},
        'mission_progress': 'searching_intel',
        'remaining_time': 300,
        'base_resources': 12,
        'turns': 3,
        'used_events': [],
        'hazard_shield': 0,
        'in_combat': False,
        'status': 'playing'
    }

class V3CombatBackendTests(unittest.TestCase):
    def test_hostile_after_exploration(self):
        state=safe_game_state(sample())
        self.assertIn('HOSTILE_CONTACT', eligible_event_ids(state))
        e=format_event('HOSTILE_CONTACT','offline-rules')
        self.assertEqual(len(e['options']),2)
        self.assertEqual(e['options'][0]['id'],'ENGAGE')

    def test_hostile_not_during_battle(self):
        d=sample();d['in_combat']=True
        self.assertNotIn('HOSTILE_CONTACT', eligible_event_ids(safe_game_state(d)))

    def test_event_used_once(self):
        d=sample();d['used_events']=['HOSTILE_CONTACT']
        self.assertNotIn('HOSTILE_CONTACT',eligible_event_ids(safe_game_state(d)))

    def test_reject_non_boolean_in_combat(self):
        d=sample(); d['in_combat']='true'
        with self.assertRaises(ValueError): safe_game_state(d)
