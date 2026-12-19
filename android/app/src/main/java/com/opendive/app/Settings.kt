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

    var apiKey: String
        get() = prefs.getString("api_key", "") ?: ""
        set(v) = prefs.edit().putString("api_key", v).apply()

    var useModel: Boolean
        get() = prefs.getBoolean("use_model", true)
        set(v) = prefs.edit().putBoolean("use_model", v).apply()

    var maxSteps: Int
        get() = prefs.getInt("max_steps", 12)
        set(v) = prefs.edit().putInt("max_steps", v).apply()

    companion object {
        // Default: Ollama's OpenAI-compatible endpoint on the same machine.
        // On a phone, point this at your PC's LAN IP or at llama.cpp in Termux.
        const val DEFAULT_URL = "http://127.0.0.1:11434/v1"
        const val DEFAULT_MODEL = "qwen2.5:3b"

        data class Preset(val name: String, val url: String, val model: String, val hint: String)

        val PRESETS = listOf(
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

    fun log(line: String) {
        status = line
        logListener?.invoke(line)
        statusListener?.invoke(line)
    }
}
