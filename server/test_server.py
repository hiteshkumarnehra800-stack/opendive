"""Tests for opendive_server using a fake OpenAI-compatible backend.

Run:  python3 -m unittest server/test_server.py -v   (from repo root)
  or: python3 server/test_server.py
"""
import json
import sys
import threading
import unittest
import urllib.error
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import opendive_server as od  # noqa: E402


class FakeBackend(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def do_GET(self):
        if self.path.endswith("/v1/models"):
            self._send({"object": "list", "data": [{"id": "qwen2.5:3b", "object": "model"}]})
        else:
            self._send({"error": "nope"}, 404)

    def do_POST(self):
        length = int(self.headers.get("Content-Length") or 0)
        req = json.loads(self.rfile.read(length) or b"{}")
        if req.get("stream"):
            self.send_response(200)
            self.send_header("Content-Type", "text/event-stream")
            self.end_headers()
            self.wfile.write(b'data: {"choices":[{"delta":{"content":"{\\"action\\":"}}]}\n\n')
            self.wfile.write(b"data: [DONE]\n\n")
            return
        content = '{"action":"tap","target":"Timer"}'
        self._send({
            "id": "chatcmpl-fake", "object": "chat.completion", "model": req.get("model", ""),
            "choices": [{"index": 0, "message": {"role": "assistant", "content": content},
                         "finish_reason": "stop"}],
            "usage": {"prompt_tokens": 10, "completion_tokens": 5, "total_tokens": 15},
        })

    def _send(self, payload, code=200):
        body = json.dumps(payload).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)


def _free_port():
    import socket
    s = socket.socket()
    s.bind(("127.0.0.1", 0))
    port = s.getsockname()[1]
    s.close()
    return port


class ServerTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.backend = ThreadingHTTPServer(("127.0.0.1", 0), FakeBackend)
        cls.backend_port = cls.backend.server_address[1]
        threading.Thread(target=cls.backend.serve_forever, daemon=True).start()
        cls.backend_url = f"http://127.0.0.1:{cls.backend_port}"

        cls.server = od.OpenDiveServer(
            ("127.0.0.1", 0), explicit_backend=cls.backend_url)
        cls.port = cls.server.server_address[1]
        threading.Thread(target=cls.server.serve_forever, daemon=True).start()
        cls.base = f"http://127.0.0.1:{cls.port}"

        # Server with a dead backend, for the 503 path.
        cls.dead = od.OpenDiveServer(
            ("127.0.0.1", 0), explicit_backend=f"http://127.0.0.1:{_free_port()}")
        cls.dead_port = cls.dead.server_address[1]
        threading.Thread(target=cls.dead.serve_forever, daemon=True).start()
        cls.dead_base = f"http://127.0.0.1:{cls.dead_port}"

    @classmethod
    def tearDownClass(cls):
        for srv in (cls.server, cls.dead, cls.backend):
            srv.shutdown()
            srv.server_close()

    def get(self, url):
        with urllib.request.urlopen(url, timeout=5) as r:
            return r.status, json.loads(r.read().decode())

    def post(self, base, payload):
        req = urllib.request.Request(
            base + "/v1/chat/completions",
            data=json.dumps(payload).encode(),
            headers={"Content-Type": "application/json"}, method="POST")
        try:
            with urllib.request.urlopen(req, timeout=5) as r:
                return r.status, r.read().decode()
        except urllib.error.HTTPError as e:
            return e.code, e.read().decode()

    def test_health_reports_backend(self):
        _, data = self.get(self.base + "/health")
        self.assertTrue(data["ok"])
        self.assertEqual(data["backend"], self.backend_url)

    def test_models_proxied_from_backend(self):
        _, data = self.get(self.base + "/v1/models")
        self.assertEqual(data["data"][0]["id"], "qwen2.5:3b")

    def test_chat_completion_proxied(self):
        status, body = self.post(self.base, {
            "model": "qwen2.5:3b", "temperature": 0,
            "messages": [{"role": "user", "content": "tap Timer"}]})
        self.assertEqual(status, 200)
        content = json.loads(body)["choices"][0]["message"]["content"]
        self.assertEqual(json.loads(content), {"action": "tap", "target": "Timer"})

    def test_chat_streaming_passthrough(self):
        status, body = self.post(self.base, {
            "model": "qwen2.5:3b", "stream": True, "messages": []})
        self.assertEqual(status, 200)
        self.assertIn("data: [DONE]", body)

    def test_no_backend_gives_helpful_503_and_presets(self):
        status, body = self.post(self.dead_base, {"model": "x", "messages": []})
        self.assertIn(status, (502, 503))  # dead explicit backend -> proxy error path
        err = json.loads(body)["error"]
        self.assertIn(err["type"], ("backend_unavailable",))
        status2, data = self.get(self.dead_base + "/v1/models")
        self.assertEqual(status2, 200)
        ids = [m["id"] for m in data["data"]]
        self.assertIn("qwen2.5:3b", ids)  # preset fallback

    def test_presets_are_small_models(self):
        for p in od.PRESETS:
            self.assertLessEqual(p["size_gb"], 3.0, p["id"])
            self.assertTrue(p["url"].startswith("https://huggingface.co"))

    def test_proxy_headers_forward_client_auth_first(self):
        h = od.build_proxy_headers("Bearer phone-key", "https://api.arena.ai", "env-key")
        self.assertEqual(h["Authorization"], "Bearer phone-key")

    def test_proxy_headers_arena_env_fallback(self):
        h = od.build_proxy_headers(None, "https://api.arena.ai", "env-key")
        self.assertEqual(h["Authorization"], "Bearer env-key")
        # Non-Arena backends never get the Arena key injected.
        h2 = od.build_proxy_headers(None, "http://127.0.0.1:11434", "env-key")
        self.assertNotIn("Authorization", h2)

    def test_arena_backend_selected_without_probe(self):
        srv = od.OpenDiveServer(("127.0.0.1", 0), backend_name="arena")
        try:
            self.assertEqual(srv.backend_url(), "https://api.arena.ai")
        finally:
            srv.server_close()

    def test_health_advertises_arena(self):
        _, data = self.get(self.base + "/health")
        self.assertEqual(data["arena"]["base_url"], "https://api.arena.ai/v1")
        self.assertEqual(data["arena"]["model"], "arena-auto")

    def test_unknown_route_404(self):
        with self.assertRaises(urllib.error.HTTPError) as ctx:
            self.get(self.base + "/nope")
        self.assertEqual(ctx.exception.code, 404)


if __name__ == "__main__":
    unittest.main(verbosity=2)
