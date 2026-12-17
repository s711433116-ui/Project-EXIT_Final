"""Whitelisted Game State and strict model-event proposal checks."""
from __future__ import annotations

import re
import math
from typing import Any

EVENT_IDS = {"MEDICAL_CACHE", "SUPPLY_STASH", "RADIO_RELAY", "ROUTE_RECON", "HOSTILE_CONTACT"}


def safe_game_state(raw: Any) -> dict:
    if not isinstance(raw, dict):
        raise ValueError("state must be an object")

    def number(value: Any, low: int, high: int) -> int:
        if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value):
            raise ValueError("numeric state field expected")
        return max(low, min(high, int(value)))

    inv = raw.get("inventory", {})
    loc = raw.get("location", {})
    if not isinstance(inv, dict) or not isinstance(loc, dict):
        raise ValueError("inventory/location must be objects")
    mission = raw.get("mission_progress", "searching_intel")
    if mission not in {"intel_collected", "searching_intel"}:
        raise ValueError("invalid mission_progress")
    used = raw.get("used_events", [])
    if not isinstance(used, list) or len(used) > len(EVENT_IDS) or any(not isinstance(x, str) or x not in EVENT_IDS for x in used) or len(set(used)) != len(used):
        raise ValueError("invalid used_events")
    status = raw.get("status", "playing")
    if status not in {"playing", "extracted", "timeout", "defeated"}:
        raise ValueError("invalid status")
    in_combat = raw.get("in_combat", False)
    if not isinstance(in_combat, bool):
        raise ValueError("in_combat must be a boolean")
    return {
        "in_combat": in_combat,
        "capacity": number(raw.get("capacity",9),4,32),
        "history_summary": {"runs": number(raw.get("history_summary",{}).get("runs",0),0,10000),"successes": number(raw.get("history_summary",{}).get("successes",0),0,10000),"failures": number(raw.get("history_summary",{}).get("failures",0),0,10000),"avg_kills": number(raw.get("history_summary",{}).get("avg_kills",0),0,999),"avg_loot": number(raw.get("history_summary",{}).get("avg_loot",0),0,999)} if isinstance(raw.get("history_summary",{}),dict) else {"runs":0,"successes":0,"failures":0,"avg_kills":0,"avg_loot":0},
        "player_hp": number(raw.get("player_hp", 100), 0, 140),
        "inventory": {k: number(inv.get(k, 0), 0, 99) for k in ("intel", "water", "medkit", "food", "ammo", "scrap")},
        "location": {k: number(loc.get(k, 0), 0, 100) for k in ("x", "y")},
        "mission_progress": mission,
        "remaining_time": number(raw.get("remaining_time", 300), 0, 3600),
        "base_resources": number(raw.get("base_resources", 12), 0, 999),
        "turns": number(raw.get("turns", 0), 0, 9999),
        "used_events": used,
        "hazard_shield": number(raw.get("hazard_shield", 0), 0, 1),
        "status": status,
    }


def validate_event_proposal(raw: Any, eligible: list[str]) -> dict:
    """Only an event ID + short non-authoritative atmosphere may come from an LLM."""
    if not isinstance(raw, dict):
        raise ValueError("proposal must be a JSON object")
    event_id = raw.get("event_id")
    if not isinstance(event_id, str) or event_id not in eligible:
        raise ValueError("event is not eligible for current state")
    flavor = raw.get("flavor_text", "")
    if not isinstance(flavor, str):
        raise ValueError("invalid flavor_text")
    flavor = re.sub(r"[\x00-\x1f]", " ", flavor).strip()
    if len(flavor) > 100:
        raise ValueError("flavor_text exceeds 100 chars")
    # Additional keys are ignored; game effects are hard-coded by event ID.
    # Extra LLM story text is display-only. The trusted local Catalog keeps all effects.
    scene_title=raw.get('scene_title','')
    scene_message=raw.get('scene_message','')
    if not isinstance(scene_title,str) or not isinstance(scene_message,str):
        raise ValueError('scene text invalid')
    scene_title=re.sub(r"[\x00-\x1f]"," ",scene_title).strip()[:55]
    scene_message=re.sub(r"[\x00-\x1f]"," ",scene_message).strip()[:210]
    return {"event_id": event_id, "flavor_text": flavor,"scene_title":scene_title,"scene_message":scene_message}
