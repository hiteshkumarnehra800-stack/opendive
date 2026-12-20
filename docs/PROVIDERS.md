# Bring your own API key — providers in OpenDive

OpenDive can drive its screen agent from **any** OpenAI-compatible API — or
from Anthropic's native Messages API — using **your own** API key. You can
keep keys for several providers on the phone at once and switch with one tap.

## How it works in the app

1. In the **Provider** section, tap a provider button (e.g. *OpenAI*,
   *Anthropic (Claude)*, *Ollama (this PC)*). Its saved **Base URL**, **Model**
   and **API key** load into the fields. The active provider is marked `●`.
2. Paste your key into the *API key* field (cloud providers), adjust the model
   if you like, then tap **Test API connection**.
3. Tap **Find models** to list every model your key can use, and pick one.
4. Switching providers never loses edits: whatever you had typed is saved
   into the previous provider's slot first.

Keys are stored **only on your phone**, encrypted with the Android Keystore
(`enc:v1:` AES-GCM values). They are never sent anywhere except to that
provider's own API endpoint, and never written to logs or backups
(`allowBackup=false`).

### Custom endpoints

Any OpenAI-compatible server works: fill in Base URL / Model / Key, then tap
**＋ Save current fields as custom provider…** and name it. Custom providers
appear in the provider list like the built-ins and can be removed with
**🗑 Remove a custom provider…**.

## Built-in presets

| Provider | Base URL | Default model | Key needed |
|---|---|---|---|
| Arena.ai | `https://api.arena.ai/v1` | `arena-auto` | yes — [platform.arena.ai/dashboard/keys](https://platform.arena.ai/dashboard/keys) |
| OpenAI | `https://api.openai.com/v1` | `gpt-4o-mini` | yes — [platform.openai.com/api-keys](https://platform.openai.com/api-keys) |
| Anthropic (Claude) | `https://api.anthropic.com/v1` | `claude-haiku-4-5` | yes — [console.anthropic.com](https://console.anthropic.com/settings/keys) |
| Google Gemini | `https://generativelanguage.googleapis.com/v1beta/openai` | `gemini-2.5-flash` | yes — [aistudio.google.com/apikey](https://aistudio.google.com/apikey) |
| OpenRouter | `https://openrouter.ai/api/v1` | `openai/gpt-4o-mini` | yes — [openrouter.ai/keys](https://openrouter.ai/keys) |
| Groq | `https://api.groq.com/openai/v1` | `llama-3.3-70b-versatile` | yes |
| Together AI | `https://api.together.xyz/v1` | `meta-llama/Llama-3.3-70B-Instruct-Turbo` | yes |
| Mistral AI | `https://api.mistral.ai/v1` | `mistral-small-latest` | yes |
| DeepSeek | `https://api.deepseek.com/v1` | `deepseek-chat` | yes |
| xAI (Grok) | `https://api.x.ai/v1` | `grok-3-mini` | yes |
| Ollama (PC) | `http://<PC-IP>:11434/v1` | `qwen2.5:3b` | no |
| LM Studio (PC) | `http://<PC-IP>:1234/v1` | `local-model` | no |
| llama.cpp (phone) | `http://127.0.0.1:8080/v1` | `qwen2.5-1.5b-instruct` | no |
| OpenDive server (this repo) | `http://<PC-IP>:8765/v1` | `qwen2.5:3b` | no |

Defaults are starting points only — **Find models** (`GET /v1/models`) is the
authoritative list for your key, and model ids change over time.

## Wire formats

- **OpenAI-compatible** (almost everything): `POST {base}/chat/completions`
  with `Authorization: Bearer <key>`, `temperature=0`, bounded
  `max_tokens`, streamed so the agent acts as soon as a complete JSON action
  has arrived.
- **Anthropic Messages** (the Anthropic preset): `POST {base}/messages` with
  `x-api-key` + `anthropic-version` headers, `system` as its own field and
  content-block replies — handled automatically when the Anthropic preset is
  active. Arena's own Anthropic-format endpoint is also documented in
  [`ARENA_API.md`](ARENA_API.md) if you ever want to use it via a custom
  preset (note: custom presets are OpenAI-format; pick the built-in
  Anthropic preset and edit its base URL to `https://api.arena.ai` instead).

## URL normalisation

You don't have to type the perfect URL. Bare hosts get `https://` (public) or
`http://` (localhost/LAN) and `/v1` appended as needed; Google Gemini's
`/v1beta/openai` root is recognised and left alone. Pasting a full
`.../chat/completions` URL also works — it's trimmed back to the root.

## Commands from anywhere (v1.0)

Every control surface — the in-app **Go/Queue**, the floating pearl's
**command panel** (tap the pearl over any app), the **Quick Settings tile**,
mid-command voice start, **↪ Redirect**, **＋ Queue** follow-ups, **⏸ Pause**
and **Keep listening** sessions — uses whichever provider is active when a
task *starts*. Queued follow-ups already in the run loop finish under the
provider selected at run start; switching providers mid-queue takes effect
from the next manually started task.

## Safety notes

- Prefer HTTPS providers; a key sent over plain HTTP to the public internet
  can be intercepted. Local/LAN servers (Ollama etc.) are HTTP but never
  leave your network.
- Treat keys like passwords: create per-app keys, set spend limits where the
  provider offers them, and revoke any key you ever paste into a chat or log.
- **Rules-only mode** (untick *Use model planner*) needs no key and no
  network at all.
- The pearl command panel and Quick Settings tile only *dispatch* goals —
  they never store or transmit keys themselves; keys stay in the app's
  Keystore-encrypted slots.
