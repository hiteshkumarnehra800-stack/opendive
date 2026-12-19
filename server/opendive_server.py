#!/usr/bin/env python3
"""OpenDive local API server — free, stdlib-only, OpenAI-compatible.

Your phone's OpenDive app talks to ONE address:
    http://<this-machine>:8765/v1

This server forwards /v1/chat/completions to whichever small-model
backend you actually run — Ollama, llama.cpp or LM Studio — and lists
recommended free models when no backend is reachable yet. Streaming
(sse) passes through untouched.

Run it:
    python3 server/opendive_server.py                 # auto-detect backend
    python3 server/opendive_server.py --port 8765 --backend ollama
    python3 server/opendive_server.py --backend-url http://192.168.1.9:8080

No pip installs. Python 3.9+ only.
"""

import argparse
import http.client
import json
import sys
import urllib.parse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

# --------------------------------------------------------------------------
# Recommended small open-source models for phone control.
# Q4_K_M GGUF quantisations of 1.5B-3B instruct models are the sweet spot:
# they answer a strict-JSON action reliably and run happily on a phone
# (Termux + llama.cpp) or any laptop. Downloads are from the model
# authors' official Hugging Face repos — this server never downloads
# anything itself; the links are for you / `ollama pull`.
# --------------------------------------------------------------------------
PRESETS = [
    {
        "id": "qwen2.5:3b",
        "params": "3B",
        "size_gb": 1.9,
        "ram_gb": 4,
        "backend": "ollama",
        "pull": "ollama pull qwen2.5:3b",
        "url": "https://huggingface.co/Qwen/Qwen2.5-3B-Instruct-GGUF",
        "note": "Best default for phone control: reliable JSON actions, fast on laptop or phone.",
    },
    {
        "id": "qwen2.5-1.5b-instruct",
        "params": "1.5B",
        "size_gb": 1.0,
        "ram_gb": 3,
        "backend": "llama.cpp",
        "pull": "llama-server -m qwen2.5-1.5b-instruct-q4_k_m.gguf --port 8080",
        "url": "https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct-GGUF",
        "note": "Smallest good option; comfortable on mid-range phones via Termux.",
    },
    {
        "id": "smollm2:1.7b",
        "params": "1.7B",
        "size_gb": 1.1,
        "ram_gb": 3,
        "backend": "ollama",
        "pull": "ollama pull smollm2:1.7b",
        "url": "https://huggingface.co/HuggingFaceTB/SmolLM2-1.7B-Instruct-GGUF",
        "note": "Fast and tiny; fine when the rule planner does most of the work.",
    },
    {
        "id": "phi4-mini",
        "params": "3.8B",
        "size_gb": 2.5,
        "ram_gb": 6,
        "backend": "ollama",
        "pull": "ollama pull phi4-mini",
        "url": "https://huggingface.co/microsoft/phi-4-mini-instruct-gguf",
        "note": "Noticeably smarter screen reading; needs a stronger phone/PC.",
    },
    {
        "id": "qwen2.5vl:3b",
        "params": "3B (vision)",
        "size_gb": 2.1,
        "ram_gb": 5,
        "backend": "ollama",
        "pull": "ollama pull qwen2.5vl:3b",
        "url": "https://huggingface.co/Qwen/Qwen2.5-VL-3B-Instruct-GGUF",
        "note": "Vision model for screens with few text labels (games, photos).",
    },
]

BACKEND_CANDIDATES = {
    "ollama": "http://127.0.0.1:11434",
    "llamacpp": "http://127.0.0.1:8080",
    "lmstudio": "http://127.0.0.1:1234",
    # Arena.ai cloud gateway (OpenAI-compatible). Needs an API key:
    # either the phone sends its own Bearer token (forwarded below) or
    # set ARENA_API_KEY in this server's environment.
    "arena": "https://api.arena.ai",
}

ARENA_HOST = "api.arena.ai"


def _split_backend(url):
    """Return (host, port, base_path) for a backend base URL."""
    parts = urllib.parse.urlparse(url)
    scheme = parts.scheme or "http"
    host = parts.hostname or "127.0.0.1"
    port = parts.port or (443 if scheme == "https" else 80)
    base = parts.path.rstrip("/")
    return scheme, host, port, base


def _conn(scheme, host, port, timeout):
    cls = http.client.HTTPSConnection if scheme == "https" else http.client.HTTPConnection
    return cls(host, port, timeout=timeout)


def build_proxy_headers(client_auth, backend_url, arena_key=None):
    """Headers for the backend chat request.

    Forwards the client's Authorization when present. When proxying to
    Arena without one, falls back to the ARENA_API_KEY environment
    value (passed in as `arena_key`) so the phone need not hold the key.
    """
    headers = {"Content-Type": "application/json"}
    if client_auth:
        headers["Authorization"] = client_auth
    elif arena_key and ARENA_HOST in backend_url:
        headers["Authorization"] = "Bearer " + arena_key
    return headers


def probe_backend(url, timeout=1.2):
    """True if an OpenAI-compatible /v1/models answers at `url`."""
    try:
        scheme, host, port, base = _split_backend(url)
        conn = _conn(scheme, host, port, timeout)
        conn.request("GET", base + "/v1/models")
        resp = conn.getresponse()
        resp.read()
        conn.close()
        return resp.status == 200
    except Exception:
        return False


def detect_backend(explicit=None, candidates=None):
    """First reachable backend URL, or None."""
    if explicit:
        return explicit.rstrip("/")
    for url in (candidates or BACKEND_CANDIDATES.values()):
        if probe_backend(url):
            return url.rstrip("/")
    return None


def models_payload(backend_models=None):
    if backend_models:
        return {"object": "list", "data": backend_models}
    return {
        "object": "list",
        "data": [
            {
                "id": p["id"], "object": "model", "owned_by": "opendive-preset",
                "opendive": p,
            }
            for p in PRESETS
        ],
    }


def fetch_backend_models(backend_url, auth_header=None):
    try:
        scheme, host, port, base = _split_backend(backend_url)
        conn = _conn(scheme, host, port, 3)
        hdrs = {"Authorization": auth_header} if auth_header else {}
        conn.request("GET", base + "/v1/models", headers=hdrs)
        resp = conn.getresponse()
        data = json.loads(resp.read().decode("utf-8", "replace") or "{}")
        conn.close()
        return data.get("data") or []
    except Exception:
        return []


class Handler(BaseHTTPRequestHandler):
    server_version = "OpenDive/0.1.0"
    protocol_version = "HTTP/1.1"

    # -- plumbing ----------------------------------------------------------
    def log_message(self, fmt, *args):  # keep console tidy but useful
        sys.stderr.write("[opendive] %s - %s\n" % (self.address_string(), fmt % args))

    def _cors(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, Authorization")

    def _json(self, code, payload):
        body = json.dumps(payload).encode()
        self.send_response(code)
        self._cors()
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_OPTIONS(self):
        self.send_response(204)
        self._cors()
        self.send_header("Content-Length", "0")
        self.end_headers()

    # -- routes ------------------------------------------------------------
    def do_GET(self):
        path = urllib.parse.urlparse(self.path).path.rstrip("/") or "/"
        if path == "/":
            self._home()
        elif path == "/health":
            import os
            backend = self.server.backend_url()
            self._json(200, {
                "ok": backend is not None,
                "backend": backend,
                "arena": {
                    "base_url": "https://api.arena.ai/v1",
                    "model": "arena-auto",
                    "env_key_configured": bool(os.environ.get("ARENA_API_KEY")),
                    "hint": "Use --backend arena (key from ARENA_API_KEY env or the client's Bearer token).",
                },
                "presets": PRESETS,
                "hint": None if backend else
                        "No Ollama/llama.cpp/LM Studio found. Start one, e.g. "
                        "`ollama serve`, then retry — presets above show what to pull.",
            })
        elif path == "/v1/models":
            import os
            backend = self.server.backend_url()
            auth = build_proxy_headers(
                self.headers.get("Authorization"), backend or "",
                os.environ.get("ARENA_API_KEY")).get("Authorization")
            remote = fetch_backend_models(backend, auth) if backend else None
            self._json(200, models_payload(remote))
        else:
            self._json(404, {"error": {"message": f"not found: {path}",
                                        "type": "invalid_request_error"}})

    def do_POST(self):
        path = urllib.parse.urlparse(self.path).path.rstrip("/")
        if path != "/v1/chat/completions":
            self._json(404, {"error": {"message": f"not found: {path}",
                                        "type": "invalid_request_error"}})
            return
        length = int(self.headers.get("Content-Length") or 0)
        raw = self.rfile.read(length) if length else b"{}"
        try:
            payload = json.loads(raw.decode("utf-8", "replace") or "{}")
        except Exception:
            payload = {}
        backend = self.server.backend_url()
        if not backend:
            self._json(503, {"error": {
                "message": ("No local model backend is running. Start Ollama "
                            "(`ollama serve` after `ollama pull qwen2.5:3b`) or "
                            "llama.cpp (`llama-server -m <model.gguf> --port 8080`), "
                            "or use Arena: restart with `--backend arena` and set "
                            "ARENA_API_KEY (or send your Arena key as the Bearer token "
                            "from the app)."),
                "type": "backend_unavailable",
                "presets": [p["id"] for p in PRESETS],
            }})
            return
        self._proxy_chat(backend, raw, bool(payload.get("stream")))

    def _proxy_chat(self, backend, raw, stream):
        import os
        scheme, host, port, base = _split_backend(backend)
        headers = build_proxy_headers(
            self.headers.get("Authorization"), backend,
            os.environ.get("ARENA_API_KEY"))
        try:
            conn = _conn(scheme, host, port, 180)
            conn.request("POST", base + "/v1/chat/completions", body=raw, headers=headers)
            resp = conn.getresponse()
        except Exception as exc:  # backend died between probe and request
            self._json(502, {"error": {"message": f"backend unreachable: {exc}",
                                        "type": "backend_unavailable"}})
            return
        if stream:
            self.send_response(resp.status or 200)
            self._cors()
            self.send_header("Content-Type", "text/event-stream")
            self.send_header("Cache-Control", "no-cache")
            self.end_headers()
            try:
                while True:
                    line = resp.readline()
                    if not line:
                        break
                    self.wfile.write(line)
                    self.wfile.flush()
            except (BrokenPipeError, ConnectionResetError):
                pass
            finally:
                conn.close()
            return
        body = resp.read()
        conn.close()
        self.send_response(resp.status or 200)
        self._cors()
        self.send_header("Content-Type", resp.getheader("Content-Type") or "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _home(self):
        rows = "".join(
            f"<tr><td><code>{p['id']}</code></td><td>{p['params']}</td>"
            f"<td>{p['size_gb']} GB</td><td>{p['backend']}</td>"
            f"<td><code>{p['pull']}</code></td></tr>"
            for p in PRESETS
        )
        backend = self.server.backend_url()
        html = f"""<!doctype html><title>OpenDive local API</title>
<body style="font-family:system-ui;max-width:880px;margin:40px auto;padding:0 16px">
<h1>OpenDive local API</h1>
<p>Backend: <b>{backend or 'not detected yet — start Ollama or llama.cpp'}</b></p>
<p>Point the OpenDive Android app (or any OpenAI-compatible client) at
<code>http://&lt;this-machine-ip&gt;:8765/v1</code>. Endpoints:
<code>GET /health</code>, <code>GET /v1/models</code>,
<code>POST /v1/chat/completions</code> (streaming supported).</p>
<h2>Recommended free models</h2>
<table border="1" cellspacing="0" cellpadding="6">{rows}</table>
</body>"""
        body = html.encode()
        self.send_response(200)
        self._cors()
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)


class OpenDiveServer(ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = True

    def __init__(self, addr, explicit_backend=None, backend_name=None):
        super().__init__(addr, Handler)
        self._explicit = explicit_backend.rstrip("/") if explicit_backend else None
        self._backend_name = backend_name
        self._cached = None
        self._cached_at = 0.0

    def backend_url(self):
        """Explicit URL wins; otherwise (re)detect with a 10s cache."""
        import time
        if self._explicit:
            return self._explicit
        if self._backend_name == "arena":
            # Arena needs a key to answer /v1/models, so probing would
            # always "fail". The backend is usable as soon as a key is
            # supplied (env or per-request Authorization header).
            return BACKEND_CANDIDATES["arena"]
        now = time.time()
        if self._cached is None and now - self._cached_at > 10:
            candidates = None
            if self._backend_name and self._backend_name in BACKEND_CANDIDATES:
                candidates = [BACKEND_CANDIDATES[self._backend_name]]
            self._cached = detect_backend(None, candidates)
            self._cached_at = now
        return self._cached


def main(argv=None):
    ap = argparse.ArgumentParser(description="OpenDive local OpenAI-compatible API server")
    ap.add_argument("--host", default="0.0.0.0")
    ap.add_argument("--port", type=int, default=8765)
    ap.add_argument("--backend", choices=["auto", *BACKEND_CANDIDATES], default="auto")
    ap.add_argument("--backend-url", default=None,
                    help="e.g. http://192.168.1.9:8080 (overrides auto-detection)")
    args = ap.parse_args(argv)
    server = OpenDiveServer(
        (args.host, args.port),
        explicit_backend=args.backend_url,
        backend_name=None if args.backend == "auto" else args.backend,
    )
    backend = server.backend_url()
    print(f"OpenDive API on http://{args.host}:{args.port}/v1")
    print(f"Backend: {backend or 'none detected (presets mode)'}")
    if not backend:
        print("Start a model, e.g.:  ollama pull qwen2.5:3b && ollama serve")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nbye")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
