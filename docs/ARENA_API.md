# Binding Arena.ai API to OpenDive

OpenDive can use **Arena's API** as its model brain — one API key for many models, OpenAI-compatible at `https://api.arena.ai/v1`. Because OpenDive already speaks “OpenAI-compatible” (that's also how Ollama/llama.cpp plug in), no special Arena protocol code is needed: it's a first-class preset plus model discovery and Arena-aware error messages.

> Official reference: <https://platform.arena.ai/docs/api> · errors: <https://platform.arena.ai/docs/errors>

## 1. Get your Arena API key

1. Sign in at <https://platform.arena.ai> and open the **API Keys** page: <https://platform.arena.ai/dashboard/keys>
2. Create a key and copy it **once** (the page won't show it again). Store it somewhere safe — and **never commit it to Git** or paste it into chat. You only ever paste it into the OpenDive app on your phone (step 3) or your server's environment (step 5).

## 2. What to configure in OpenDive

In the Android app (**Small open-source model** section):

1. Tap the **“Arena.ai API”** preset button — this fills in:
   - Base URL: `https://api.arena.ai/v1`
   - Model: `arena-auto`
2. Paste your key into the **API key** field. It's stored **encrypted with an Android-Keystore AES-GCM key** in the app's private storage (and backups are disabled), and sent only to `api.arena.ai` as `Authorization: Bearer <key>`.
3. Tap **Test API connection** — you should get `Connected ✓ models: …`.
4. (Optional, recommended) Tap **Find models** — OpenDive calls `GET /v1/models` with your key and shows every model your key can call. Tap one to set it as the Model. Direct models need paid/promotional “all models” funds; `arena-auto` works on the router funds most accounts start with.

That's it — the agent loop sends each undecided step to Arena in exactly Arena's documented format:

```http
POST https://api.arena.ai/v1/chat/completions
Authorization: Bearer <your-key>
Content-Type: application/json

{
  "model": "arena-auto",
  "temperature": 0,
  "max_tokens": 400,
  "messages": [
    {"role": "system", "content": "You are the brain of OpenDive… (one plan JSON object only)"},
    {"role": "user",   "content": "GOAL: …\nCURRENT SCREEN:\n<snapshot>"}
  ]
}
```

`max_tokens` is always set (400 since v0.5 plan replies): Arena rejects unbounded requests with `422 billing_unbounded_request`, and OpenDive's plan replies are small bounded JSON.

### Which model?

- **`arena-auto`** — Arena's router picks a model per request (responses report `"model": "arena-router"`). Easiest: works out of the box with router/promotional funds, and is a strong default for the plan-JSON replies OpenDive needs. Arena notes it's tuned for coding tools; for phone control that has proven fine in practice, and the in-app rule engine still handles deterministic taps regardless.
- **A direct model id** (from **Find models**) — calls that exact model. Needs paid or promotional (all-models) funds. Pick a fast/cheap one from the list if you want predictable latency/cost behaviour.

## 3. Costs & limits (Arena's rules, briefly)

- Each request is charged to your workspace balance at the serving model's price; watch spend on the Usage page (<https://platform.arena.ai/dashboard>).
- All keys in a workspace share one rate limit. `429` responses are **not charged** and include `Retry-After` — OpenDive surfaces it in the log (e.g. `HTTP 429 (rate_limit_exceeded): rate limit exceeded — retry after 3s`).
- Arena does **not** fall back to another model on failure. If you hit repeated provider errors, switch model with **Find models**.

## 4. When something fails — what the log means

OpenDive shows the provider's own `error.code` + `error.message` (plus Arena's `X-Arena-Trace-ID` when present — quote it to Arena support):

| You see | Meaning | Fix |
|---|---|---|
| `HTTP 401 (missing_or_invalid_bearer_token / invalid_or_inactive_api_key)` | Key missing/revoked | Re-paste the key (create a new one if revoked) |
| `HTTP 402 (out_of_credits …)` | No eligible funds | Add funds / use `arena-auto`; don't retry until funded |
| `HTTP 403 (organization_model_restricted)` | Model not enabled for your workspace | Pick a different model via **Find models** |
| `HTTP 422 (…not allowed for this API key)` | Key policy blocks that model | Choose another model id |
| `HTTP 429 (rate_limit_exceeded) … retry after Ns` | Rate limited (not charged) | Wait the shown seconds |
| `HTTP 5xx (upstream_error) [trace req_…]` | Provider hiccup | Retry, or switch model |

Rules-only mode is unaffected by any of this: untick **Use model planner** and everyday commands keep working offline.

### Vision models (screenshots)

Tick **“Attach screenshot for vision models”** in the app and pick a vision-capable model (from **Find models**, or a local `qwen2.5vl:*` via Ollama). OpenDive then attaches a downscaled JPEG of the current screen (`image_url` data URI, OpenAI vision format) alongside the text snapshot — useful for screens with few accessibility labels (games, photo apps, custom canvases). Leave the toggle **off** for text-only models: they may reject image parts. Screenshots are captured on-device via the Accessibility API (Android 11+) and sent only to your configured API endpoint.

## 5. Alternative: keep the key on your PC (`server/` proxy)

If you'd rather not put the key on the phone, run the included proxy with the key in its environment and point the phone at the proxy **without** a key:

```bash
ARENA_API_KEY=<your-key> python3 server/opendive_server.py --backend arena
# Phone app: Base URL http://YOUR-PC-IP:8765/v1 · Model arena-auto · API key empty
```

The proxy forwards chat requests to `https://api.arena.ai/v1`, injecting your env key when the client sends none (a key sent by the client always wins). `GET /health` reports `arena.env_key_configured: true/false` without ever printing the key.

## 6. Web simulator note

`demo/index.html` has an **Arena.ai preset** + **Find models** too, but hosted-page browsers may block the cross-origin call (CORS/mixed content). The Android app (and the `server/` proxy) are the reliable paths.

## Security checklist

- ✅ Key stored Keystore-encrypted on-device; app backups disabled.
- ✅ Sent only to `api.arena.ai` (or your own proxy) over HTTPS as a Bearer token.
- ❌ Never commit the key, screenshot it into issues, or share it — rotate it on the Keys page if it might have leaked.
- The app displays `error.code`/`message`/trace-id from Arena in its log — safe to share when asking for help; it never prints your key.
