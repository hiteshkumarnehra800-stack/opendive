# Running small open-source models for OpenDive (free)

OpenDive's app talks to **any OpenAI-compatible API**. You have three free ways to serve a model — pick by hardware:

| Option | Where the model runs | App Base URL | Best for |
|---|---|---|---|
| Ollama on your PC | Computer, phone connects over Wi-Fi | `http://YOUR-PC-IP:11434/v1` | Easiest setup, fastest |
| llama.cpp on the phone itself | On-device, via Termux | `http://127.0.0.1:8080/v1` | No PC needed, fully offline |
| LM Studio on your PC | Computer GUI + local server | `http://YOUR-PC-IP:1234/v1` | Clicky GUI people |
| OpenDive server (`server/`) | PC proxy in front of the above | `http://YOUR-PC-IP:8765/v1` | One address, model list + presets |
| **Arena.ai API** ☁️ | Arena's cloud gateway (many models, one key) | `https://api.arena.ai/v1` | No local serving; smart router model `arena-auto`. **Full binding guide: [`ARENA_API.md`](ARENA_API.md)** |

You need **no model at all** for everyday commands — the built-in rule engine handles `open Clock`,
`tap Timer`, `search ramen near me`, `turn on Wi-Fi`, `go back`, scrolling, typing, and questions answered
from visible screen text. Untick **“Use model planner”** in the app for pure offline mode.

---

## Which model?

Phone-control needs a model that follows a strict “reply with one JSON object” instruction.
1.5B–3B instruct models at Q4 quantisation are the sweet spot: reliable, fast, phone-friendly.

Since v0.5 the app asks for a **plan reply** — `{"think":"…","expect":"…","actions":[…]}` with
1–4 predictable actions (tap-by-index preferred), executed from one round-trip and verified
against the `expect` label afterwards. Models that only manage the older single-action reply
(`{"action":"tap",…}`) still work — it is treated as a one-action plan. Bigger cloud models
(Arena router, GPT-4o-mini, Claude Haiku, Gemini Flash…) handle plans best; small local models
can start with single actions and grow into plans as you tune the prompt/provider.
The snapshot OpenDive sends is **text-first** (like Skydive): numbered nodes with
interactive controls prioritised within the token budget, so text-only models
never need a screenshot; vision models additionally get the optional JPEG.

| Model id | Size (Q4) | RAM needed | Get it |
|---|---|---|---|
| `qwen2.5:3b` ⭐ default | ~1.9 GB | ~4 GB | `ollama pull qwen2.5:3b` · [HF](https://huggingface.co/Qwen/Qwen2.5-3B-Instruct-GGUF) |
| `qwen2.5-1.5b-instruct` | ~1.0 GB | ~3 GB | [HF GGUF](https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct-GGUF) |
| `smollm2:1.7b` | ~1.1 GB | ~3 GB | `ollama pull smollm2:1.7b` · [HF](https://huggingface.co/HuggingFaceTB/SmolLM2-1.7B-Instruct-GGUF) |
| `phi4-mini` | ~2.5 GB | ~6 GB | `ollama pull phi4-mini` · [HF](https://huggingface.co/microsoft/phi-4-mini-instruct-gguf) |
| `qwen2.5vl:3b` (vision) | ~2.1 GB | ~5 GB | `ollama pull qwen2.5vl:3b` · [HF](https://huggingface.co/Qwen/Qwen2.5-VL-3B-Instruct-GGUF) |

Rule of thumb: **phone with ≥6 GB RAM → `qwen2.5:3b`; 3–4 GB RAM phone → the 1.5B/1.7B options.**
All are permissive open-weight releases; check each model card for its licence.

Keep `temperature` low — the app already sends `temperature: 0`. Phone control wants the same action
for the same screen every time, not creativity.

---

## Option A — Ollama on a PC (recommended first run)

```bash
# Install Ollama from https://ollama.com, then:
ollama pull qwen2.5:3b
ollama serve            # usually auto-starts today; this prints the address
```

Ollama ≥ 0.3 serves OpenAI compatibility at `/v1` out of the box. Notes for phone access:

- The phone must be on the **same Wi-Fi** as the PC. Find the PC’s LAN IP
  (`ipconfig` on Windows, `ip addr` on Linux,  menu → Wi-Fi details on macOS).
- Ollama binds `127.0.0.1` by default on some installs. To expose it on your LAN:
  `OLLAMA_HOST=0.0.0.0 ollama serve` (Windows: set the env var, then restart Ollama).
- In OpenDive set Base URL `http://YOUR-PC-IP:11434/v1`, Model `qwen2.5:3b`, tap **Test API connection**.

## Option B — llama.cpp running *on the phone* (Termux, no PC)

This gives you the true on-device Skydive experience: nothing leaves the phone.

1. Install **Termux** (from [F-Droid](https://f-droid.org/packages/com.termux/) — the Play Store build is stale).
2. In Termux:
   ```bash
   pkg update && pkg install -y llama-cpp
   # download a small GGUF (pick RAM-appropriate size), e.g.:
   curl -L -o qwen2.5-1.5b-instruct-q4_k_m.gguf \
     https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct-GGUF/resolve/main/qwen2.5-1.5b-instruct-q4_k_m.gguf
   llama-server -m qwen2.5-1.5b-instruct-q4_k_m.gguf --port 8080 --host 127.0.0.1 -c 4096
   ```
   (`llama-server` ships with the Termux `llama-cpp` package; on newer builds it may be named `llama-server` still —
   run `which llama-server` to confirm. Leave this Termux session running.)
3. In OpenDive set Base URL `http://127.0.0.1:8080/v1`, Model `qwen2.5-1.5b-instruct`, tap **Test API connection**.

Tips: keep the phone plugged in (inference drains battery), prefer the 1.5B model on ≤6 GB RAM phones,
raise `--threads` to your core count minus one if generation is slow, and keep context ≥2048.

## Option C — LM Studio

Install [LM Studio](https://lmstudio.ai), download a small instruct GGUF (Qwen2.5 3B Q4 is a fine pick),
start its **local server** (Developer tab → port 1234). In OpenDive: `http://YOUR-PC-IP:1234/v1`,
model = whatever id LM Studio shows in its model list (its `/v1/models` endpoint tells you — use **Test API**).

## Option D — OpenDive's own server (this repo)

```bash
python3 server/opendive_server.py            # auto-detects Ollama / llama.cpp / LM Studio
# or: python3 server/opendive_server.py --backend ollama
# or: python3 server/opendive_server.py --backend-url http://192.168.1.9:8080
```

Point the app at `http://YOUR-PC-IP:8765/v1`. You get `/health`, `/v1/models` (real models if a backend is up,
otherwise the recommended-presets list above), and streaming `/v1/chat/completions`. Stdlib-only Python, nothing to install.

## Any other OpenAI-compatible endpoint

The app only needs `POST /v1/chat/completions` + `GET /v1/models`. Free-tier cloud endpoints work too —
paste their base URL, model id and your key. The app sends the key as a Bearer token and stores it only on-device.

## Troubleshooting

- **“Model: no response”** → server not running, wrong IP/port, or PC firewall. Run the app’s **Test API** button first.
- **Actions come back as prose, not JSON** → model too small / wrong chat template. Try `qwen2.5:3b` and confirm
  the server is using the model’s *instruct* variant. The rule engine still covers deterministic taps meanwhile.
- **Very slow on phone** → smaller quant (Q4), fewer threads contention, or move serving to the PC (Option A).
- **“screen is not changing” stops** → the app tapped something that had no effect; that’s the loop guard working.
  Rephrase the goal or scroll first. (The agent also tries backing out twice before giving up.)
- **Pearl panel keyboard doesn't appear** → some OEMs restrict focusable overlays;
  command from the app screen or open OpenDive via the Quick Settings tile instead.
- **Pause seems ignored for a few seconds** → pause applies between steps; a model
  request already in flight finishes first, then the agent waits for Resume.
