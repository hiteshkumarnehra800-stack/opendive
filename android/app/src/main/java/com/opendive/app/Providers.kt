package com.opendive.app

/** Wire format a provider speaks. Most of the world uses OPENAI shape. */
enum class ApiFormat { OPENAI, ANTHROPIC }

/**
 * A model provider the user can bind with their own API key.
 *
 * Defaults are starting points only — every provider here supports
 * `GET /v1/models` discovery in the app (**Find models**), which is the
 * authoritative list for a given key. Keys are always optional to type
 * for keyless local servers and required for cloud providers.
 */
data class ProviderPreset(
    val id: String,
    val name: String,
    val baseUrl: String,
    val defaultModel: String,
    val format: ApiFormat = ApiFormat.OPENAI,
    val requiresKey: Boolean = true,
    val keyHint: String = "",
    val note: String = ""
)

object Providers {

    val CUSTOM = ProviderPreset(
        id = "custom",
        name = "Custom endpoint",
        baseUrl = "",
        defaultModel = "",
        format = ApiFormat.OPENAI,
        requiresKey = false,
        keyHint = "Any OpenAI-compatible API: type its base URL, model id and key (if any) below.",
        note = "Your values are kept in the Custom slot."
    )

    val BUILTINS: List<ProviderPreset> = listOf(
        ProviderPreset(
            id = "arena", name = "Arena.ai",
            baseUrl = "https://api.arena.ai/v1", defaultModel = "arena-auto",
            keyHint = "Create a key at platform.arena.ai/dashboard/keys",
            note = "Router model arena-auto picks a model per request. See docs/ARENA_API.md."
        ),
        ProviderPreset(
            id = "openai", name = "OpenAI",
            baseUrl = "https://api.openai.com/v1", defaultModel = "gpt-4o-mini",
            keyHint = "Create a key at platform.openai.com/api-keys"
        ),
        ProviderPreset(
            id = "anthropic", name = "Anthropic (Claude)",
            baseUrl = "https://api.anthropic.com/v1", defaultModel = "claude-haiku-4-5",
            format = ApiFormat.ANTHROPIC,
            keyHint = "Create a key at console.anthropic.com/settings/keys (x-api-key auth, handled automatically)"
        ),
        ProviderPreset(
            id = "google", name = "Google Gemini",
            baseUrl = "https://generativelanguage.googleapis.com/v1beta/openai", defaultModel = "gemini-2.5-flash",
            keyHint = "Create a key at aistudio.google.com/apikey"
        ),
        ProviderPreset(
            id = "openrouter", name = "OpenRouter",
            baseUrl = "https://openrouter.ai/api/v1", defaultModel = "openai/gpt-4o-mini",
            keyHint = "Create a key at openrouter.ai/keys — one key, hundreds of models: model ids look like openai/gpt-4o-mini or anthropic/claude-sonnet-4"
        ),
        ProviderPreset(
            id = "groq", name = "Groq",
            baseUrl = "https://api.groq.com/openai/v1", defaultModel = "llama-3.3-70b-versatile",
            keyHint = "Create a key at console.groq.com/keys — very fast inference"
        ),
        ProviderPreset(
            id = "together", name = "Together AI",
            baseUrl = "https://api.together.xyz/v1", defaultModel = "meta-llama/Llama-3.3-70B-Instruct-Turbo",
            keyHint = "Create a key at api.together.ai/settings/api-keys"
        ),
        ProviderPreset(
            id = "mistral", name = "Mistral AI",
            baseUrl = "https://api.mistral.ai/v1", defaultModel = "mistral-small-latest",
            keyHint = "Create a key at console.mistral.ai/api-keys"
        ),
        ProviderPreset(
            id = "deepseek", name = "DeepSeek",
            baseUrl = "https://api.deepseek.com/v1", defaultModel = "deepseek-chat",
            keyHint = "Create a key at platform.deepseek.com/api_keys"
        ),
        ProviderPreset(
            id = "xai", name = "xAI (Grok)",
            baseUrl = "https://api.x.ai/v1", defaultModel = "grok-3-mini",
            keyHint = "Create a key at console.x.ai"
        ),
        ProviderPreset(
            id = "ollama", name = "Ollama (this PC)",
            baseUrl = "http://192.168.1.5:11434/v1", defaultModel = "qwen2.5:3b",
            requiresKey = false,
            keyHint = "No key needed. Run `ollama pull qwen2.5:3b` on your PC; replace the IP with your PC's LAN address.",
            note = "Local model on your computer over Wi-Fi."
        ),
        ProviderPreset(
            id = "lmstudio", name = "LM Studio (this PC)",
            baseUrl = "http://192.168.1.5:1234/v1", defaultModel = "local-model",
            requiresKey = false,
            keyHint = "No key needed. Start LM Studio's local server; replace the IP with your PC's LAN address."
        ),
        ProviderPreset(
            id = "llamacpp", name = "llama.cpp (this phone)",
            baseUrl = "http://127.0.0.1:8080/v1", defaultModel = "qwen2.5-1.5b-instruct",
            requiresKey = false,
            keyHint = "No key needed. Run llama-server on this phone via Termux — see docs/MODELS.md.",
            note = "Fully on-device, nothing leaves the phone."
        ),
        ProviderPreset(
            id = "opendiveserver", name = "OpenDive server (this repo)",
            baseUrl = "http://192.168.1.5:8765/v1", defaultModel = "qwen2.5:3b",
            requiresKey = false,
            keyHint = "Run: python3 server/opendive_server.py — proxies Ollama/llama.cpp/Arena for you."
        ),
        CUSTOM
    )

    fun byId(id: String, customs: List<ProviderPreset> = emptyList()): ProviderPreset =
        (BUILTINS + customs).firstOrNull { it.id == id } ?: CUSTOM
}
