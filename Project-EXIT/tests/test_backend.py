"""Run from root: python -m unittest discover -s tests -v"""
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))
from validator import safe_game_state, validate_event_proposal
from event_catalog import eligible_event_ids, format_event, EVENTS, EVENT_ORDER
from ai_director import rule_event


class DirectorTests(unittest.TestCase):
    def setUp(self):
        self.raw = {
            "player_hp": 85,
            "inventory": {"intel": 0, "water": 0, "medkit": 0},
            "location": {"x": 3, "y": 4},
            "mission_progress": "searching_intel",
            "remaining_time": 250,
            "base_resources": 12,
            "turns": 7,
            "used_events": [],
            "hazard_shield": 0,
            "status": "playing",
        }

    def test_game_state_allowlist(self):
        state = safe_game_state(dict(self.raw, secret="must-not-leak"))
        self.assertNotIn("secret", state)
        self.assertEqual(state["location"], {"x": 3, "y": 4})
        self.assertEqual(state["used_events"], [])

    def test_invalid_types_rejected(self):
        for value in ["100", True, float("nan"), float("inf")]:
            with self.subTest(value=value), self.assertRaises(ValueError):
                safe_game_state(dict(self.raw, player_hp=value))

    def test_duplicate_or_unknown_events_rejected(self):
        for used in [["SUPPLY_STASH", "SUPPLY_STASH"], ["INVENT_NEW_ITEMS"]]:
            with self.subTest(used=used), self.assertRaises(ValueError):
                safe_game_state(dict(self.raw, used_events=used))

    def test_eligibility_initial(self):
        eligible = eligible_event_ids(safe_game_state(self.raw))
        self.assertIn("SUPPLY_STASH", eligible)
        self.assertIn("ROUTE_RECON", eligible)
        self.assertNotIn("MEDICAL_CACHE", eligible)
        self.assertNotIn("RADIO_RELAY", eligible)

    def test_low_hp_unlocks_medical(self):
        low = safe_game_state(dict(self.raw, player_hp=40))
        self.assertEqual(eligible_event_ids(low)[0], "MEDICAL_CACHE")
        self.assertEqual(rule_event(low)["event_id"], "MEDICAL_CACHE")

    def test_intel_unlocks_relay(self):
        state = safe_game_state(dict(self.raw, inventory={"intel":1,"water":0,"medkit":0}))
        self.assertIn("RADIO_RELAY", eligible_event_ids(state))

    def test_used_event_not_offered_twice(self):
        state = safe_game_state(dict(self.raw, used_events=["SUPPLY_STASH"]))
        self.assertNotIn("SUPPLY_STASH", eligible_event_ids(state))

    def test_valid_model_proposal_ignores_extra_effect_fields(self):
        proposal = validate_event_proposal({
            "event_id": "SUPPLY_STASH", "flavor_text": "走廊傳來水滴聲。",
            "modify_hp": 9999, "inventory": {"intel": 99}, "option": "cheat",
        }, ["SUPPLY_STASH"])
        self.assertEqual(set(proposal), {"event_id", "flavor_text", "scene_title", "scene_message"})

    def test_model_cannot_choose_ineligible_event(self):
        with self.assertRaises(ValueError):
            validate_event_proposal({"event_id": "RADIO_RELAY", "flavor_text": "..."}, ["SUPPLY_STASH"])

    def test_model_cannot_write_unbounded_flavor(self):
        with self.assertRaises(ValueError):
            validate_event_proposal({"event_id": "SUPPLY_STASH", "flavor_text": "A"*101}, ["SUPPLY_STASH"])

    def test_catalog_contains_only_two_fixed_options(self):
        for event_id in EVENT_ORDER:
            self.assertEqual(len(EVENTS[event_id]["options"]), 2)
            self.assertEqual(EVENTS[event_id]["options"][1]["id"], "SKIP")

    def test_offline_has_proper_options_and_source(self):
        event = rule_event(safe_game_state(self.raw))
        self.assertEqual(event["event_id"], "SUPPLY_STASH")
        self.assertEqual(event["source"], "offline-rules")
        self.assertEqual(len(event["options"]), 2)

    def test_no_events_if_game_over(self):
        state = safe_game_state(dict(self.raw, status="extracted"))
        self.assertEqual(eligible_event_ids(state), [])
        self.assertEqual(rule_event(state)["event_id"], "NONE")


if __name__ == "__main__":
    unittest.main()
