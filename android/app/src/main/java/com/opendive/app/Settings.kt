package com.opendive.app

import android.content.Context
import android.content.SharedPreferences

/** User's model-API settings. Everything stays on the device. */
class Settings(context: Context) {
    private val prefs: SharedPreferences =
        context.applicationContext.getSharedPreferences("opendive", Context.MODE_PRIVATE)

    var baseUrl: String
        get() = prefs.getString("base_url", DEFAULT_URL) ?: DEFAULT_URL
        set(v) = prefs.edit().putString("base_url", v).apply()

    var model: String
        get() = prefs.getString("model", DEFAULT_MODEL) ?: DEFAULT_MODEL
        set(v) = prefs.edit().putString("model", v).apply()

    /** API key (e.g. Arena.ai). Stored Keystore-encrypted, never plain. */
    var apiKey: String
        get() = KeystoreCrypto.decrypt(prefs.getString("api_key", "") ?: "")
        set(v) = prefs.edit().putString("api_key", KeystoreCrypto.encrypt(v)).apply()

    var useModel: Boolean
        get() = prefs.getBoolean("use_model", true)
        set(v) = prefs.edit().putBoolean("use_model", v).apply()

    var maxSteps: Int
        get() = prefs.getInt("max_steps", 12)
        set(v) = prefs.edit().putInt("max_steps", v).apply()

    /** Attach a JPEG screenshot to model requests (vision models only). */
    var attachScreenshot: Boolean
        get() = prefs.getBoolean("attach_screenshot", false)
        set(v) = prefs.edit().putBoolean("attach_screenshot", v).apply()

    companion object {
        // Default: Ollama's OpenAI-compatible endpoint on the same machine.
        // On a phone, point this at your PC's LAN IP or at llama.cpp in Termux.
        const val DEFAULT_URL = "http://127.0.0.1:11434/v1"
        const val DEFAULT_MODEL = "qwen2.5:3b"

        data class Preset(val name: String, val url: String, val model: String, val hint: String)

        val PRESETS = listOf(
            Preset("Arena.ai API", "https://api.arena.ai/v1", "arena-auto",
                "Cloud models via your Arena key: create one at platform.arena.ai/dashboard/keys, paste it in the API key field above, then Test API / Find models. arena-auto = smart router (docs/ARENA_API.md)."),
            Preset("Ollama on PC", "http://192.168.1.5:11434/v1", "qwen2.5:3b",
                "Run on your computer: ollama pull qwen2.5:3b && ollama serve. Replace 192.168.1.5 with your PC's IP."),
            Preset("llama.cpp on this phone", "http://127.0.0.1:8080/v1", "qwen2.5-1.5b-instruct",
                "On-phone, no PC: run llama-server in Termux (see docs/MODELS.md)."),
            Preset("LM Studio on PC", "http://192.168.1.5:1234/v1", "local-model",
                "Start LM Studio's local server, pick a small GGUF model."),
            Preset("OpenDive server", "http://192.168.1.5:8765/v1", "qwen2.5:3b",
                "python3 server/opendive_server.py on your PC — proxies Ollama/llama.cpp for you."),
            Preset("No model (rules only)", "", "",
                "Untick 'Use model'. Common commands still work fully offline, free.")
        )
    }
}

/** Tiny shared bus between the UI, the floating pearl and the agent thread. */
object AgentBus {
    @Volatile var cancelRequested: Boolean = false
    @Volatile var running: Boolean = false
    @Volatile var status: String = "Idle"
    var logListener: ((String) -> Unit)? = null
    var statusListener: ((String) -> Unit)? = null

    /** Pearl-cursor listener: (xPx, yPx) on the full screen. */
    var cursorListener: ((Int, Int) -> Unit)? = null

    fun log(line: String) {
        status = line
        logListener?.invoke(line)
        statusListener?.invoke(line)
    }

    /** Glide the floating pearl cursor to a tap target (Skydive-style hint). */
    fun moveCursor(xPx: Int, yPx: Int) {
        cursorListener?.invoke(xPx, yPx)
    }
}
