"""Server-owned event catalog: the model selects an ID, never game-state effects."""
from __future__ import annotations

EVENTS = {
    "MEDICAL_CACHE": {
        "title": "封存醫療櫃",
        "message": "附近維修區有一個封存的補給櫃。搜尋可能取得醫療包，但會消耗撤離時間。",
        "options": [
            {"id": "SEARCH_LOCKER", "label": "搜尋醫療櫃", "effect": "耗時 12 秒，取得醫療包 ×1"},
            {"id": "SKIP", "label": "放棄搜尋", "effect": "不改變遊戲資源"},
        ],
    },
    "SUPPLY_STASH": {
        "title": "走廊補給箱",
        "message": "廢棄走廊留下少量飲用水。取得補給需要額外停留。",
        "options": [
            {"id": "COLLECT_WATER", "label": "取得飲用水", "effect": "耗時 8 秒，飲用水 +1"},
            {"id": "SKIP", "label": "繼續探索", "effect": "不改變遊戲資源"},
        ],
    },
    "RADIO_RELAY": {
        "title": "緊急通訊中繼站",
        "message": "回收資料晶片後，設施中繼台可向撤離單位傳送延時訊號；啟動會消耗基地資源。",
        "options": [
            {"id": "ACTIVATE_RELAY", "label": "啟動延時訊號", "effect": "基地資源 -1，撤離時間 +25 秒"},
            {"id": "SKIP", "label": "不啟動", "effect": "不改變遊戲資源"},
        ],
    },
    "ROUTE_RECON": {
        "title": "防護路線情報",
        "message": "設施留下短暫可用的路線警示記錄，分析後能降低下一次危險區域受到的傷害。",
        "options": [
            {"id": "SCOUT_ROUTE", "label": "分析路線", "effect": "耗時 10 秒，下次危險傷害降低至 10"},
            {"id": "SKIP", "label": "維持原路線", "effect": "不改變遊戲資源"},
        ],
    },
    "HOSTILE_CONTACT": {
        "title": "敵對目標逼近",
        "message": "感測器偵測到附近有移動中的敵對個體。你可以主動迎擊，或立刻迴避。",
        "options": [
            {"id": "ENGAGE", "label": "主動迎擊", "effect": "立即進入戰鬥；勝利可取得戰利品"},
            {"id": "SKIP", "label": "避免接觸", "effect": "維持目前資源，不進入戰鬥"},
        ],
    },
}

EVENT_ORDER = ("MEDICAL_CACHE", "RADIO_RELAY", "SUPPLY_STASH", "ROUTE_RECON", "HOSTILE_CONTACT")


def eligible_event_ids(state: dict) -> list[str]:
    """Permitted events for this state, excluding those already resolved."""
    if state.get("status") != "playing" or state["player_hp"] <= 0 or state["remaining_time"] <= 20:
        return []
    inv = state["inventory"]
    used = set(state.get("used_events", []))
    eligibility = {
        "MEDICAL_CACHE": state["player_hp"] <= 65 and inv["medkit"] < 2,
        "SUPPLY_STASH": inv["water"] < 2,
        "RADIO_RELAY": inv["intel"] >= 1 and state["base_resources"] >= 1,
        "ROUTE_RECON": state["hazard_shield"] == 0,
        "HOSTILE_CONTACT": state["turns"] >= 3 and not state.get("in_combat", False),
    }
    return [event_id for event_id in EVENT_ORDER if eligibility[event_id] and event_id not in used]


def format_event(event_id: str, source: str, flavor: str = "", scene_title: str = "",scene_message: str = "") -> dict:
    if event_id == "NONE":
        return {
            "event_id": "NONE", "title": "沒有新的動態事件",
            "message": "目前狀態沒有符合條件的未觸發事件，繼續探索即可。",
            "flavor_text": "", "options": [], "source": source,
        }
    event = EVENTS[event_id]
    return {
        "event_id": event_id, "title": event["title"], "message": event["message"],
        "flavor_text": flavor, "scene_title": scene_title,"scene_message": scene_message,"options": event["options"], "source": source,
    }
