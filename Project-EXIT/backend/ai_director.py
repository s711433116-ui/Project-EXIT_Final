"""Choose a bounded event from state; LLM cannot invent effects or state changes.

Groq is optional. Without GROQ_API_KEY (or when the API fails) the deterministic
rule selector returns a ready-to-play event. Python standard library only.
"""
from __future__ import annotations

import json
import os
import urllib.error
import urllib.request

from event_catalog import eligible_event_ids, format_event
from validator import validate_event_proposal

MODEL = os.getenv("GROQ_MODEL", "openai/gpt-oss-120b")
API_URL = "https://api.groq.com/openai/v1/chat/completions"


def rule_event(state: dict, source: str = "offline-rules") -> dict:
    eligible = eligible_event_ids(state)
    return format_event(eligible[0] if eligible else "NONE", source)


def groq_event(state: dict) -> dict:
    eligible = eligible_event_ids(state)
    if not eligible:
        return format_event("NONE", "groq-no-event")
    prompt = (
        "你是 Project E.X.I.T. 遊戲中的 AI Director。"
        "根據 JSON Game State 中的 HP、背包、位置、剩餘時間與過去歷史摘要，從 available_event_ids 選取一個符合當前局勢的事件 ID。"
        "只輸出 JSON object，欄位 event_id（必須在清單）、flavor_text（100 字內）、scene_title（55 字內）、scene_message（210 字內）。後兩者是依現有狀態重新創作的事件標題與現場描述。"
        "任何敘事都不得虛構不存在的物品、空間或已發生的狀態改變，也不可以產生新的遊戲數值效果。"
        "玩家 HP、時間、背包和事件效果全部由遊戲程式處理。"
    )
    payload = {
        "model": MODEL,
        "temperature": 0.1,
        "max_completion_tokens": 280,
        "response_format": {"type": "json_object"},
        "messages": [
            {"role": "system", "content": prompt},
            {"role": "user", "content": json.dumps({"game_state": state, "available_event_ids": eligible}, ensure_ascii=False)},
        ],
    }
    if MODEL.startswith("openai/gpt-oss"):
        payload["reasoning_format"] = "hidden"
        payload["reasoning_effort"] = "low"
    request = urllib.request.Request(
        API_URL,
        data=json.dumps(payload, ensure_ascii=False).encode("utf-8"),
        headers={"Authorization": f"Bearer {os.environ['GROQ_API_KEY']}", "Content-Type": "application/json"},
        method="POST",
    )
    with urllib.request.urlopen(request, timeout=5) as response:
        body = json.loads(response.read(131072))
    choice = body["choices"][0]
    if choice.get("finish_reason") != "stop":
        raise ValueError("model output incomplete")
    raw = json.loads(choice["message"]["content"])
    proposal = validate_event_proposal(raw, eligible)
    return format_event(proposal["event_id"], "groq", proposal["flavor_text"],proposal["scene_title"],proposal["scene_message"])


def propose_event(state: dict) -> dict:
    if os.environ.get("GROQ_API_KEY"):
        try:
            return groq_event(state)
        except (ValueError, KeyError, IndexError, TypeError, json.JSONDecodeError,
                urllib.error.URLError, TimeoutError) as exc:
            print(f"[AI Director] validated fallback ({type(exc).__name__})")
            return rule_event(state, source="rules-fallback")
    return rule_event(state)
