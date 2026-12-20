# OpenDive — a free, open-source Skydive alternative for phones

[![Latest release](https://img.shields.io/github/v/release/hiteshkumarnehra800-stack/opendive)](https://github.com/hiteshkumarnehra800-stack/opendive/releases)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![Android API 26+](https://img.shields.io/badge/Android-API%2026%2B-3DDC84?logo=android&logoColor=white)](https://developer.android.com/studio/releases/platforms)
[![Try the live simulator](https://img.shields.io/badge/▶%20Try%20the%20live%20simulator-demo-7c5cff)](https://hiteshkumarnehra800-stack.github.io/opendive/demo/)

<p align="center"><img src="assets/hero.png" alt="Illustration: a phone screen with a highlighted control and OpenDive's teal pearl cursor arcing toward it" width="720"></p>

**Tell your phone what to do. It does it.**

Speak or type a goal — *“Open Clock and tap Timer”*, *“Search ramen near me”*,
*“What's the cheapest ramen on this menu?”* — and OpenDive reads the controls on
screen, taps/types/scrolls for you, shows a floating pearl while it works, and
stops instantly when you tap the red square (or say **stop**).

OpenAI's Skydive (voice + screen control) is desktop-only so far, and the
unofficial Android ports need a paid ChatGPT account and cloud inference.
OpenDive is the free, open-source, phone-first version:

- **No account. No cloud. No cost.** Runs 100% on-device or against *your own* local model server.
- **Works with no model at all** — a built-in offline rule engine handles everyday commands (`open Clock`, `tap Timer`, `search …`, `turn on Wi-Fi`, `go back`, questions answered from visible text) with zero latency.
- **Bring your own model** — any OpenAI-compatible API: Ollama, llama.cpp (even *on the phone* via Termux), LM Studio, this repo's proxy server, a free-tier cloud key, or the **[Arena.ai API](https://platform.arena.ai)** (one-tap preset, `arena-auto` router model, in-app model discovery, Keystore-encrypted key storage — see [`docs/ARENA_API.md`](docs/ARENA_API.md)). For local models, recommended: Qwen2.5 1.5B–3B instruct (Q4). See [`docs/MODELS.md`](docs/MODELS.md).
- **Private by design** — the agent reads the accessibility tree (labels + coordinates), not screenshots shipped to a server. Nothing leaves your devices unless you point it at a cloud endpoint yourself.
- **Safe** — it refuses to tap payment controls (`Pay`, `Buy now`, `Subscribe`, `Transfer`…), caps steps, detects stuck loops, and the red pearl stop always wins.

### What's new in v1.0 — inspired by Freedive (open-source Skydive alternative)

v1.0 borrows the best ideas from [**Freedive**](https://github.com/LarryWg/freedive) (MIT) — its floating "Pip" buddy UX — reimplemented in OpenDive's own code:

- **Tap the pearl anywhere → command panel** — a floating panel over any app with Go / Queue / Pause / Stop, so you can command OpenDive without opening it (previously the pearl tap only toggled the status text).
- **⏸ Pause / ▶ Resume** — freeze the agent between steps from the pearl panel while you check the screen; resume re-reads the current screen before continuing.
- **Answer card** — finished tasks surface their answer on a green card over any app (tap to dismiss, auto-hides after 12s); the whole overlay is draggable by the pearl.
- **Keep listening 🎧** — optional hands-free session: after each task the mic reopens for the next spoken goal; ■ Stop ends it. Off by default.
- **Quick Settings tile** — add the OpenDive tile to your shade for one-tap access; it glows while a task runs.

### What's new in v0.9 — pearl queue chip

- **See your task line-up at a glance** — a chip under the floating pearl shows queued follow-ups (`+2 queued · next: take a selfie`) and updates live on enqueue/dequeue/clear, even while OpenDive works inside other apps.
- **Tap the chip** to expand the full numbered queue; **long-press** it to clear the queue (expansion state persists as tasks drain).

### What's new in v0.8 — queued follow-ups

- **Line up tasks while one runs** — tap **＋ Queue** (or speak a command starting with *then / and then / also / next*) and the goal is queued FIFO instead of interrupting: when the current task finishes, the queued follow-up starts automatically from wherever it ended, with a memory note about the completed task. Queue as many as you like; ■ Stop clears the queue too.
- Urgent **↪ Redirect** (v0.7) still interrupts instantly when you *don't* prefix with "then" — you choose: queue for later, or redirect right now.

### What's new in v0.7 — text-first like Skydive + mid-command start

- **No images needed** — Skydive runs on the screen's text/UI tree, and so does OpenDive (screenshots remain an optional extra for vision models, off by default). The text snapshot is now **prioritised**: when a screen has more controls than fit the prompt budget, editable/clickable controls win the slots (indices stay exact for index-grounding), decorative nodes are dropped, and the focused field is marked.
- **Mid-command start ⚡** — speak and OpenDive begins as soon as your speech pauses with a command formed (~800ms debounce on live partial transcripts), or immediately on the final transcript — no tapping Go while Skydive is already moving. Toggleable in the app.
- **Barge-in redirect** — while a task is running, just speak/type a new goal and tap Go (the button becomes **↪ Redirect**): the current task stops at its next checkpoint and the new goal continues from the *current* screen, with a memory note about the interrupted task so the model doesn't undo your progress. ■ Stop also clears any queued redirect.

### What's new in v0.6 — smoother & faster

- **Buttery pearl cursor** — the glide now uses ease-in-out cubic motion with distance-scaled duration (85–230ms: short hops are instant, long glides stay graceful) plus a small arrival pulse, replacing the fixed-duration linear slide.
- **Tap-on-arrival sync** — the executor waits for the pearl's *actual* arrival signal instead of a fixed 110ms sleep, so taps land exactly as the cursor settles: visually in sync, and faster on short hops.
- **Faster screen settle** — check-first adaptive polling (the screen often changed already by the time the tap returns), stability window 150→110ms, no-change exit 300→220ms. A typical screen-changing tap now costs ~120–190ms of waiting instead of 200ms+.
- **No more fixed search sleep** — type-and-search polls for the Search button (~50ms typical) instead of always sleeping 350ms; swipes follow a gentle arc in 240ms.

### What's new in v0.5 — plan protocol (better than Skydive)

- **Plan replies, not single taps** — the model returns one plan object (`think` → up to 4 predictable `actions` → `expect`) executed back-to-back from a single round-trip, so a typical "tap Timer → type 05:00 → tap Start" costs **one** model call instead of three. Fewer calls = less waiting, and old single-action replies still work.
- **Self-verification** — after each plan the engine checks the model's stated `expect` label is really on screen. Misses are logged, written into screen memory, and fed back to the model so it doesn't repeat them.
- **Smart back-out (undo)** — if a plan missed *and* the screen didn't change, or the screen stagnates, OpenDive presses BACK (max twice per run) and replans from the previous screen instead of giving up.
- **Index grounding** — nodes in the snapshot are numbered; the model can reply `{"action":"tap","index":N}` for an unambiguous target instead of guessing labels.
- **`wait_for` + `long_press`** actions, streaming early-return now understands plan objects, and a **screen memory** summary (apps visited, failures, back-outs) in every prompt.

### What's new in v0.4 — bring your own API key

- **Provider manager in the app** — tap a provider to load its saved Base URL / Model / API key; each provider keeps its own, so you can switch between e.g. Arena, OpenAI, Claude and your PC's Ollama without retyping keys. Keys are stored Keystore-encrypted on-device only.
- **15 built-in presets**: Arena.ai, OpenAI, **Anthropic (Claude)** (native Messages API — `x-api-key` auth, `/v1/messages`), Google Gemini (OpenAI-compat endpoint), OpenRouter, Groq, Together, Mistral, DeepSeek, xAI, plus keyless local Ollama / LM Studio / llama.cpp / the bundled OpenDive server.
- **Save / remove custom endpoints** — type any OpenAI-compatible base URL once and keep it as a named provider alongside the presets.
- **Find models** works per provider (`GET /v1/models`), and legacy single-key settings migrate automatically into the matching provider slot. Full guide: [`docs/PROVIDERS.md`](docs/PROVIDERS.md).

### What's new in v0.3 — zero-wait speed

- **No fixed sleeps:** after each action the agent polls the screen every 50 ms and moves on the moment the screen has *changed and stabilised* (~150–200 ms typical, vs. a fixed 650 ms before). Slow screens (app launches, search) get a longer adaptive window — never a blind timer.
- **Streaming model replies:** chat requests now stream (`stream: true`) and the agent acts **as soon as a complete JSON action has arrived**, without waiting for `[DONE]` or connection close. Servers that ignore streaming still work (plain-JSON fallback).
- **Live voice:** 🎤 uses partial speech results — your words appear in the goal box *as you speak*, with the system recognizer as fallback.
- **Snappier pearl cursor:** glide time cut to ~200 ms with the tap landing right behind it.

Honest bound: rules-only steps are now frame-fast; model steps are bounded by first-token latency of your provider (local small models and Arena both stream). Nothing artificial is added on top.

### What's new in v0.2

- **👀 Vision eyes** — optionally attach a downscaled JPEG screenshot to model requests (Accessibility `takeScreenshot`, Android 11+) for vision-capable models: an Arena vision model or local `qwen2.5vl`. Toggle: *Attach screenshot for vision models*.
- **✨ Pearl cursor** — the floating pearl now glides to each tap target before the tap lands, Skydive-style, so you can see what it's about to press.
- **🧪 Task recipes (no model needed)** — *“take a selfie”* (open Camera → shutter), *“set a timer for 5 minutes”* (Clock → Timer → duration → Start), *“turn on the flashlight”* (Quick Settings tile), on top of the generic open/tap/search/type rules.

## Try it right now (web simulator)

The repo includes a runnable simulator of the phone + agent (same planner logic as the app):

```bash
python3 -m http.server 8000
# open http://localhost:8000/demo/
```

Pick a goal chip, hit **▶ Go**, and watch the pearl tap through fake screens.
You can also point the simulator's model settings at your own Ollama/llama.cpp.

## Get the Android app

1. **Easiest:** open the repo's **Actions** tab → latest *Build OpenDive APK* run → download `opendive-debug-apk` artifact → install on the phone (allow “install from this source”). GitHub Actions builds it free on every push.
2. **From source:** open `android/` in Android Studio (no dependencies to fetch beyond the SDK — the app uses only the Android framework) and Run. Or headless:
   ```bash
   cd android && gradle wrapper --gradle-version 8.7   # once, if wrapper missing
   ./gradlew assembleDebug                              # APK: app/build/outputs/apk/debug/app-debug.apk
   ./gradlew testDebugUnitTest                          # planner/agent unit tests
   ```
   Needs JDK 17 + Android SDK 34. (CI config: [`.github/workflows/build-apk.yml`](.github/workflows/build-apk.yml).)

### One-time setup in the app

1. **Enable Accessibility** — OpenDive's “Setup 1” button opens Android Accessibility settings; turn on **OpenDive Control**. This is what lets it see labels and tap/type (same mechanism every phone agent uses).
2. **Allow the overlay** — “Setup 2” grants the floating pearl (status dot + red stop square).
3. **(Optional) connect a model** — pick a preset in the app (**Arena.ai API** / OpenAI / Anthropic (Claude) / Google Gemini / OpenRouter / Groq / Together / Mistral / DeepSeek / xAI / Ollama on PC / llama.cpp on this phone / LM Studio / your own custom endpoint), paste an API key if needed, tap **Test API** and **Find models**, or untick *Use model* for rules-only. Arena binding details: [`docs/ARENA_API.md`](docs/ARENA_API.md).
4. Type or 🎤 dictate a goal, tap **▶ Go**, then go Home and watch it work.
   While it runs: **■ Stop** halts instantly, **⏸** (pearl panel) pauses between
   steps, **＋ Queue** / *“then …”* lines up follow-ups, a plain new goal +
   **↪ Redirect** takes over mid-task, and **🎧 Keep listening** (optional)
   reopens the mic after each task. Add the **OpenDive Quick Settings tile**
   to your shade for one-tap access from anywhere.

Requires Android 8.0+ (API 26). ARM64 recommended for best results with on-phone models.

## Commands that work with no model

| Say | What happens |
|---|---|
| `open Clock` | Launches the app (matched by name) |
| `open Clock and tap Timer` | Compound goals run step-by-step |
| `tap Timer` / `click Settings` | Taps the matching visible control |
| `search ramen near me` | Types into the search box and submits, or taps a visible result |
| `type hello world` | Types into the focused/first editable box |
| `turn on Wi-Fi` | Taps the Wi-Fi toggle (opens Settings first if needed) |
| `where is the timer?` | Answers from visible screen text |
| `scroll down` · `go back` · `go home` · `wait` | Navigation primitives |
| `stop` | Cancels the run immediately |

When rules don't know a step, OpenDive asks your model: it sends a compact,
**text-first** snapshot of the screen (`2: "Timer" [TextView] tap @(540,400)` —
numbered nodes, interactive controls prioritised, no screenshot needed) plus the
goal and screen memory, and the model replies with a **plan** —
`{"think":"…","expect":"…","actions":[…]}` — a short action sequence executed
back-to-back from one round-trip, then verified against the `expect` label
(legacy single-action replies still parse). The full contract is in
[`ModelPlanner.kt`](android/app/src/main/java/com/opendive/app/ModelPlanner.kt).

## Local API server (`server/`)

Don't want three different addresses? Run the included stdlib-only proxy:

```bash
python3 server/opendive_server.py     # auto-detects Ollama (11434) / llama.cpp (8080) / LM Studio (1234)
ARENA_API_KEY=<key> python3 server/opendive_server.py --backend arena   # or proxy to Arena.ai, key stays on PC
# → point the app at http://YOUR-PC-IP:8765/v1
python3 server/test_server.py         # its test suite (fake backend, no downloads)
```

Endpoints: `GET /health`, `GET /v1/models` (real backend models, else recommended free presets), `POST /v1/chat/completions` (with SSE streaming passthrough), all with CORS open for LAN use.

## How it works

```
You ──goal──▶ AgentEngine ──▶ RulePlanner (offline, instant) ──known?──▶ act
                    │                                 │ no
                    │                                 ▼
                    │                        ModelPlanner ──HTTP──▶ your Ollama/llama.cpp/LM Studio
                    │                                 ▲                    │
                    └──── plan {think,expect,actions} ─┴───────────────────┘
                                    │  verify expect · back-out on miss · pause between steps
        ScreenDriver (AccessibilityService): snapshot labels/coords/flags ⇄ tap/type/scroll/open-app
        Pearl overlay: status + queue chip + answer card + command panel (tap pearl, anywhere)
```

Most steps never touch a model: the accessibility tree is read directly and the
matching control tapped — that's how local Skydive-style agents stay fast.
Small 1.5B–3B models only handle the genuinely ambiguous steps, which is why
tiny free models are good enough. Full design notes: [`docs/MODELS.md`](docs/MODELS.md) (models) and the Kotlin sources under `android/app/src/main/java/com/opendive/app/`.

## Project layout

```
android/   Kotlin Android app (zero runtime dependencies) + JUnit tests
server/    Python stdlib OpenAI-compatible proxy + tests
demo/      Web simulator (planner.js is a tested port of the Kotlin core)
docs/      MODELS.md (free models) · PROVIDERS.md (API keys per provider) · ARENA_API.md (Arena binding)
```

## Tests

```bash
node demo/test_planner.js        # planner logic — 24 checks (mirrors the Kotlin tests)
python3 server/test_server.py    # API proxy against a fake backend — 11 tests
cd android && ./gradlew testDebugUnitTest   # Kotlin core: RulePlanner, JSON parser, agent loop, safety
```

## Honest limitations

- It's an accessibility-driven agent: apps that hide their controls from the accessibility tree (some games/custom canvases) need the vision model path or manual help — the app says so instead of guessing.
- Small models occasionally emit invalid actions; the parser rejects them and the rule engine carries on where it can.
- The debug APK is signed with the debug key (fine for personal sideloading). Build a release key for distribution.
- Automation can tap the wrong look-alike control; the pearl **■** is always one tap away, and payment taps are blocked by design.
- The pearl **command panel** needs a focusable overlay window for its keyboard; a few OEMs limit this — if typing doesn't work there, command from the app or the Quick Settings tile instead.
- **Keep listening** holds the mic open between your spoken goals (session only, off by default); **Pause** takes effect between steps — a model request already in flight finishes first.

## Licence

MIT — see [`LICENSE`](LICENSE). Models referenced are by their respective authors (see each model card).
