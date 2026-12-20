# OpenDive launch posts — copy-paste drafts

Ready-to-post announcements for OpenDive's launch. Each platform gets its own
angle — don't post the identical text everywhere (moderators and readers spot
that instantly).

**Posting order (recommended):**
1. **r/androidapps** — your main audience; users post/showcase apps here.
2. **Show HN** — technical crowd; be honest and specific.
3. **r/androiddev** — dev angle, architecture story.
4. **r/LocalLLaMA** (or r/ollama) — local-model angle.
5. **r/opensource** — FOSS angle.
6. **Product Hunt** — needs a launch day; schedule Tue–Thu.
7. **X / Discord / Telegram** — short versions below.

**Tips that matter more than the text:**
- Attach a real screen recording/GIF of a command working (15 seconds beats any paragraph). The hero illustration in `assets/hero.png` works as a fallback image.
- Reply to every comment in the first 2 hours — early engagement decides whether a post gets buried.
- Best times: Tue–Thu, ~8–11am US Eastern for Reddit/HN (early evening IST).
- Disclose it's your project (you are the author) — communities reward that, penalize stealth marketing.
- Check each subreddit's self-promotion rules/flair before posting.

Links used below:
- Live simulator: https://hiteshkumarnehra800-stack.github.io/opendive/demo/
- Repo: https://github.com/hiteshkumarnehra800-stack/opendive
- APK (v1.0.0): https://github.com/hiteshkumarnehra800-stack/opendive/releases/tag/v1.0.0

---

## 1. r/androidapps — main launch post

**Title:** I built OpenDive: a free, open-source Skydive-style agent that does things on your phone from a spoken goal — no account, no cloud

**Body:**

Hi all — I'm the author, so please take this as a show-and-tell, not an ad.

**OpenDive** is a free, open-source (MIT) Android app inspired by OpenAI's Skydive: you say (or type) something like *"Open Clock and tap Timer"*, *"Search ramen near me"* or *"Turn on Wi-Fi"*, and it reads the controls on screen, then taps, types and scrolls for you. A little floating pearl shows where it's heading while it works, and you can stop it instantly.

Why I built it: Skydive is desktop-only so far, and the Android ports I've seen need a paid ChatGPT subscription and send your screen to the cloud. OpenDive is the phone-first, no-account version:

- **Works fully offline** — a built-in rule engine handles everyday commands (`open Clock`, `tap Timer`, `search …`, `go back`, questions answered from visible text) with zero latency and no model at all.
- **Bring your own model (optional)** — any OpenAI-compatible API, a local Ollama/llama.cpp server (even on the phone via Termux), or the Arena.ai API. Qwen2.5 1.5B–3B works well locally.
- **Private by design** — it reads the accessibility tree (labels + coordinates), not screenshots shipped to a server. Nothing leaves your devices unless you point it at a cloud endpoint yourself.
- **Safe** — it refuses to tap payment controls (`Pay`, `Buy now`, `Subscribe`, `Transfer`…), caps its steps, detects stuck loops, and the red pearl stop always wins.
- **New in v1.0:** tap the pearl anywhere to open a floating command panel, pause/resume mid-task, a queue for follow-up commands, an answer card for finished tasks, and a Quick Settings tile.

Want to try it without installing anything? There's a live simulator in your browser: https://hiteshkumarnehra800-stack.github.io/opendive/demo/

Download the APK (Android 8+, API 26+) or star the repo: https://github.com/hiteshkumarnehra800-stack/opendive

Honest limitations: the offline rules only cover common commands — anything unusual needs a model connected. It needs the Accessibility permission to see/tap (that's how all apps like this work; you can revoke it any time). It's a sideloaded APK, not on the Play Store yet.

I'd genuinely love feedback: what would you ask your phone to do first?

---

## 2. r/androiddev — developer angle

**Title:** Showoff: OpenDive — an open-source on-device Android agent (AccessibilityService eyes/hands + index-grounded LLM plans, no screenshots by default)

**Body:**

Sharing a side project I've been building: **OpenDive**, a free/open-source Skydive-style phone agent for Android. It's MIT-licensed and I'd welcome technical feedback.

**How it works:**
- **Eyes/hands:** an `AccessibilityService` snapshots the visible UI tree (labels, bounds, clickability) and performs taps/swipes/text input via gesture dispatch + clipboard paste for reliability.
- **Planner protocol (v0.5+):** instead of one action per model round-trip, the model returns a *plan* — `think` → up to 6 `actions` → `expect` (a label that must appear). The engine executes, then verifies the expectation; if the screen didn't change as expected it backs out (max 2) instead of wandering off. Actions can reference controls **by snapshot index**, which turned out to matter a lot for reliability vs. fuzzy label matching.
- **Text-first snapshots:** screens can have 200+ nodes; the prompt budget is 60. Since v0.7 the snapshot prioritizes editable/clickable/labelled nodes but displays them in original index order (indices stay exact), marks the focused field, and drops decorative nodes. Screenshots are an optional extra (API 30+ `takeScreenshot`, downscaled) for vision models.
- **Offline-first:** a rule planner handles common commands (`open Clock`, `tap Timer`, `search …`, recipes like "start a 5-minute timer") with zero network. The model is only called when rules don't know the step — big latency win.
- **UX details:** floating pearl cursor with eased, distance-scaled motion that pulses on arrival (the executor waits on a real arrival latch, not sleeps); mid-command voice barge-in redirect; FIFO queue for follow-ups; pause/resume checkpoints in the engine loop; Quick Settings tile.
- **Provider layer:** OpenAI-compatible + native Anthropic + Gemini's OpenAI-compat endpoint + keyless local presets (Ollama/LM Studio/llama.cpp), API keys encrypted with AES/GCM in Keystore. Streaming with early-action: it starts executing a plan as soon as the JSON is complete enough.

**Testing:** Kotlin/JUnit unit tests for the planner/engine/snapshot logic, plus a JS mirror of the planner + a browser simulator (same logic, fake phone) that I've used for end-to-end jsdom tests. CI builds the APK on GitHub Actions.

**A bug I'm still proud of catching:** adding an `isPaused` parameter *after* `isCancelled` in the engine's `run()` silently hijacked every trailing-lambda call site — `run(goal, maxSteps) { true }` now meant "paused forever" instead of "cancelled", and the test suite spun forever (no-op sleeps). Param order + trailing lambdas = footgun; the fix keeps `isCancelled` last, and CI now has step timeouts so hangs fail fast with diagnostics.

Try the simulator (no install): https://hiteshkumarnehra800-stack.github.io/opendive/demo/
Repo + APK: https://github.com/hiteshkumarnehra800-stack/opendive

Questions for fellow devs: how are you handling apps that render controls with empty labels? And anyone using `takeScreenshot` callbacks in production — how's the callback reliability across OEMs?

---

## 3. r/LocalLLaMA / r/ollama — local-model angle

**Title:** OpenDive: I made a Skydive-style phone agent that runs on your own local model (Ollama/llama.cpp) — or fully offline with no model at all

**Body:**

Sharing something I built for the local-first crowd: **OpenDive**, a free/open-source Android app that does things on your phone from a spoken goal — *"Open Clock and tap Timer"*, *"Search ramen near me"* — by reading the screen's accessibility tree and tapping/typing/scrolling for you.

The local angle:
- **No model required** — a built-in rule engine does everyday commands fully offline (open/tap/search/settings/go back, plus a few recipes like timers). Zero latency, zero network.
- **Or bring your local model** — point it at Ollama, LM Studio, llama.cpp server, or even llama.cpp running *on the same phone* via Termux. Qwen2.5 1.5B–3B instruct (Q4) is the sweet spot I've tested; the agent sends a prioritized text snapshot of the screen (≤60 controls, indices preserved for grounding) and the model replies with a small plan (`think` → actions → `expect`), which the engine verifies on screen.
- **Privacy:** text-first — no screenshots leave the device (vision attach is opt-in, off by default). Cloud APIs (Arena.ai/OpenAI/etc.) are supported via presets if you want them, keys stored Keystore-encrypted.

It's MIT-licensed, Android 8+, no account. There's a browser simulator to feel the flow without installing: https://hiteshkumarnehra800-stack.github.io/opendive/demo/

Repo/APK: https://github.com/hiteshkumarnehra800-stack/opendive

Curious what small models others are running for tool/agent loops on-device — 1.5B vs 3B made a real difference here for plan JSON reliability.

---

## 4. r/opensource — FOSS angle

**Title:** OpenDive — a free, MIT-licensed Skydive-style phone agent for Android that works offline (no account, no cloud, no subscription)

**Body:**

I built **OpenDive** because the AI phone-agent space is gated behind paid subscriptions and cloud inference. It's a free, open-source (MIT) Android app: speak or type a goal and it reads the controls on screen and taps/types/scrolls for you.

- Works **100% offline** with a built-in rule engine for everyday commands; optionally connects to *your own* model (local Ollama/llama.cpp, or any OpenAI-compatible API).
- **Private by design:** reads the accessibility tree, not screenshots shipped to a server.
- **Safe:** refuses payment controls, caps steps, one-tap stop via a floating pearl.
- No account, no telemetry, no ads. Android 8+, sideloaded APK (Play Store listing is a someday-maybe).

Live simulator (no install): https://hiteshkumarnehra800-stack.github.io/opendive/demo/
Source: https://github.com/hiteshkumarnehra800-stack/opendive

Feedback, issues and PRs welcome — especially reports of apps whose screens confuse the agent.

---

## 5. r/Android — user angle (check the sub's promo rules/flair first; consider the weekly app thread)

**Title:** There's now a free, open-source way to tell your Android phone what to do and have it actually do it — OpenDive

**Body:**

This is my own project, posting for feedback.

OpenDive is a free Android app inspired by OpenAI's Skydive: hold on to your current app, say *"open Clock and tap Timer"* or *"search ramen near me"* (or type it in the floating panel), and it taps, types and scrolls for you — with a little floating pearl showing where it's working, and a stop button that's always there.

Two things that make it different from the paid AI agents: it works **completely offline** for everyday commands (no account, no subscription, nothing sent to the cloud), and the source is open (MIT) if you want a model of your own involved — your own local AI server works too.

You can try the flow in your browser first, no install: https://hiteshkumarnehra800-stack.github.io/opendive/demo/
APK + source: https://github.com/hiteshkumarnehra800-stack/opendive

It does need Android's Accessibility permission to see and tap (revocable anytime), and unusual requests work best with a model connected — the offline mode covers the common stuff.

What would be the first thing you'd ask your phone to do?

---

## 6. Hacker News — Show HN

**Title:** Show HN: OpenDive – a free, open-source Skydive-style phone agent for Android

**Body:**

Hi HN — I built OpenDive, a free, MIT-licensed Android app that acts on spoken instructions ("open Clock and tap Timer", "search ramen near me") by reading the screen's accessibility tree and tapping/typing/scrolling, Skydive-style but phone-first.

Motivation: Skydive is desktop-only so far, and Android ports tend to require a paid ChatGPT account with cloud inference. OpenDive has no account and works fully offline out of the box: a rule engine handles common commands with zero latency. Optionally you can point it at your own model — Ollama/llama.cpp locally (Qwen2.5 1.5B–3B works well), any OpenAI-compatible API, or the Arena.ai API.

A few technical pieces that mattered:
- The model returns plans (`think` → ≤6 actions → `expect` label) and can reference controls by snapshot index; the engine executes, verifies the expected label appeared, and backs out if the plan clearly missed.
- Snapshots are text-first and prioritized (editable/clickable controls win the prompt budget, indices preserved) — no screenshots leave the device unless you opt into vision.
- Safety: hard refusal on payment controls, step caps, stuck detection, and a floating stop/pause pearl.

Known limitations are honest ones: offline rules cover common commands only, and it needs the Accessibility permission (sideloaded APK, Android 8+).

No-install simulator: https://hiteshkumarnehra800-stack.github.io/opendive/demo/
Repo: https://github.com/hiteshkumarnehra800-stack/opendive

Happy to answer questions about the snapshot prioritization, the plan/verify loop, or running small models for on-phone agent loops.

---

## 7. Product Hunt

**Tagline (60 chars):** Tell your Android phone what to do — it taps, types, scrolls

**Description:**
OpenDive is a free, open-source Skydive-style phone agent for Android. Speak or type a goal — “Open Clock and tap Timer”, “Search ramen near me” — and it reads the controls on screen and does the tapping, typing and scrolling for you, with a floating pearl showing its work. It runs 100% offline for everyday commands (no account, no cloud, no subscription), or connect your own model — a local Ollama/llama.cpp server, any OpenAI-compatible API, or Arena.ai. Private by design: it reads the accessibility tree, not screenshots sent to a server, and it refuses to tap payment controls. Tap the pearl anywhere for a command panel, queue follow-ups, pause mid-task, and answer cards when it's done.

**First maker comment:**
Hi PH! 👋 I'm the author. I built OpenDive because phone agents were either desktop-only or locked behind paid subscriptions + cloud. This one is free, MIT-licensed, and works offline. Try the no-install simulator here: https://hiteshkumarnehra800-stack.github.io/opendive/demo/ — and tell me what you'd ask your phone to do first. Feedback (and stars 😄) very welcome.

---

## 8. X / Twitter thread

**1/** I built OpenDive 📱✨ — a free, open-source Skydive-style agent for Android. Tell your phone “open Clock and tap Timer” and it actually does it: reads the screen, taps, types, scrolls. No account. No cloud. No subscription.

**2/** It works 100% offline for everyday commands with a built-in rule engine. Want a brain? Bring your own: local Ollama/llama.cpp, any OpenAI-compatible API, or Arena.ai. Your screen text never leaves your devices unless you choose cloud.

**3/** Privacy + safety by design: accessibility-tree text instead of screenshots, hard refusal on payment buttons, step caps, and a floating pearl with stop/pause that always wins.

**4/** Try the live simulator (no install): https://hiteshkumarnehra800-stack.github.io/opendive/demo/
Repo + APK: https://github.com/hiteshkumarnehra800-stack/opendive
v1.0 just shipped: floating command panel, pause/resume, task queue, answer cards, Quick Settings tile 🚀

---

## 9. Short announcement (Discord / Telegram / forums)

👋 Sharing my side project: **OpenDive** — a free, open-source Skydive-style agent for Android. Say “open Clock and tap Timer” and it does it (taps/types/scrolls), fully offline for everyday commands, or with your own local model (Ollama/llama.cpp) / API. No account, no cloud. MIT-licensed.
Try the simulator: https://hiteshkumarnehra800-stack.github.io/opendive/demo/
Repo/APK: https://github.com/hiteshkumarnehra800-stack/opendive — feedback welcome!

---

## 10. Awesome-list submission text (e.g. awesome-android)

`[OpenDive](https://github.com/hiteshkumarnehra800-stack/opendive) - Free, open-source Skydive-style phone agent for Android: speak or type a goal and it taps, types and scrolls via AccessibilityService, offline rule engine or your own LLM (Ollama/OpenAI-compatible/Arena.ai). MIT.`

(Include a screenshot GIF in the PR — awesome lists almost always require one.)
