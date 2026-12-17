"""Local-only static server + Project E.X.I.T. V6 optional event API (stdlib only).

Run from project root: python backend/server.py
Open: http://127.0.0.1:8000
"""
from __future__ import annotations

import json
import os
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from ai_director import propose_event
from validator import safe_game_state
from quest_agent import propose_quest
from npc_agent import npc_answer

ROOT = Path(__file__).resolve().parent.parent
HOST = "127.0.0.1"
PORT = int(os.environ.get("PORT", "8000"))


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def send_json(self, status: int, data: dict) -> None:
        body = json.dumps(data, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_POST(self) -> None:  # noqa: N802
        if self.path not in ("/api/event", "/api/quest", "/api/npc"):
            self.send_json(404, {"error": "endpoint not found"})
            return
        try:
            n = int(self.headers.get("Content-Length", "0"))
            if not 0 < n <= 65536:
                self.send_json(413, {"error": "request size invalid"})
                return
            request = json.loads(self.rfile.read(n))
            if not isinstance(request, dict):
                raise ValueError("body must be a JSON object")
            state = safe_game_state(request.get("state"))
            if self.path == "/api/event":
                event = propose_event(state)
            elif self.path == "/api/quest":
                event = propose_quest(state,request.get("candidates",[]))
            else:
                event = npc_answer(request.get("question"),request.get("role","研究員"),state)
        except (ValueError, TypeError, UnicodeDecodeError, json.JSONDecodeError):
            self.send_json(400, {"error": "invalid JSON/game state"})
            return
        except Exception as exc:
            print(f"[Server] internal error: {type(exc).__name__}")
            self.send_json(500, {"error": "internal event error"})
            return
        self.send_json(200, event)


if __name__ == "__main__":
    with ThreadingHTTPServer((HOST, PORT), Handler) as server:
        print(f"PROJECT E.X.I.T. V7.0 → http://{HOST}:{PORT}")
        print("No GROQ_API_KEY? Optional offline AI assistance is enabled; gameplay never requires AI analysis.")
        print("Ctrl+C to stop. Local teaching server only; do not expose publicly.")
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            print("\nServer stopped.")
