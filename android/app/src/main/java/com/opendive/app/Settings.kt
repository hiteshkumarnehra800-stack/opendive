package com.opendive.app

import android.content.Context
import android.content.SharedPreferences
import org.json.JSONArray
import org.json.JSONObject

/**
 * Per-provider settings. Each provider (Arena, OpenAI, Anthropic, …,
 * plus user-saved custom endpoints) keeps its own base URL, model and
 * API key; the key is stored Keystore-encrypted (see KeystoreCrypto).
 * The flat `baseUrl` / `model` / `apiKey` accessors always read/write
 * the *active* provider's slot, so existing UI code keeps working.
 *
 * On first run after the multi-provider upgrade, legacy flat values are
 * migrated into the matching provider's slot (or "custom").
 */
class Settings(context: Context) {
    private val prefs: SharedPreferences =
        context.applicationContext.getSharedPreferences("opendive", Context.MODE_PRIVATE)

    init {
        if (!prefs.contains(KEY_ACTIVE)) {
            val legacyBase = prefs.getString("base_url", DEFAULT_URL) ?: DEFAULT_URL
            val legacyModel = prefs.getString("model", DEFAULT_MODEL) ?: DEFAULT_MODEL
            val legacyKeyRaw = prefs.getString("api_key", "") ?: ""
            val matched = Providers.BUILTINS.firstOrNull {
                HttpChatClient.normalize(it.baseUrl) == HttpChatClient.normalize(legacyBase)
            }?.id ?: "custom"
            prefs.edit()
                .putString(KEY_ACTIVE, matched)
                .putString(slotKey(matched, "base"), legacyBase)
                .putString(slotKey(matched, "model"), legacyModel)
                .putString(slotKey(matched, "key"), legacyKeyRaw)
                .apply()
        }
    }

    var activeProviderId: String
        get() = prefs.getString(KEY_ACTIVE, "arena") ?: "arena"
        set(v) = prefs.edit().putString(KEY_ACTIVE, v).apply()

    /** The active provider's preset (built-in or custom). */
    val activeProvider: ProviderPreset get() = providerById(activeProviderId)

    val activeFormat: ApiFormat get() = activeProvider.format

    var baseUrl: String
        get() = prefs.getString(slotKey(activeProviderId, "base"), null)
            ?.takeIf { it.isNotBlank() } ?: activeProvider.baseUrl.ifBlank { DEFAULT_URL }
        set(v) = prefs.edit().putString(slotKey(activeProviderId, "base"), v).apply()

    var model: String
        get() = prefs.getString(slotKey(activeProviderId, "model"), null)
            ?.takeIf { it.isNotBlank() } ?: activeProvider.defaultModel.ifBlank { DEFAULT_MODEL }
        set(v) = prefs.edit().putString(slotKey(activeProviderId, "model"), v).apply()

    /** API key for the active provider (Keystore-encrypted at rest). */
    var apiKey: String
        get() = KeystoreCrypto.decrypt(prefs.getString(slotKey(activeProviderId, "key"), "") ?: "")
        set(v) = prefs.edit().putString(slotKey(activeProviderId, "key"), KeystoreCrypto.encrypt(v)).apply()

    var useModel: Boolean
        get() = prefs.getBoolean("use_model", true)
        set(v) = prefs.edit().putBoolean("use_model", v).apply()

    var maxSteps: Int
        get() = prefs.getInt("max_steps", 12)
        set(v) = prefs.edit().putInt("max_steps", v).apply()

    /**
     * Mid-command start (v0.7, Skydive-style): begin the task as soon as
     * speech settles — without waiting for the user to tap Go — and let a
     * new command redirect a task that is already running.
     */
    var startOnPartial: Boolean
        get() = prefs.getBoolean("start_on_partial", true)
        set(v) = prefs.edit().putBoolean("start_on_partial", v).apply()

    /**
     * Keep-listening session (v1.0, Freedive-inspired): after a task
     * finishes, reopen the mic automatically for the next spoken goal.
     * Off by default; never activates the mic on its own — you start it
     * by speaking once, and ■ Stop ends the session.
     */
    var keepListening: Boolean
        get() = prefs.getBoolean("keep_listening", false)
        set(v) = prefs.edit().putBoolean("keep_listening", v).apply()

    /** Attach a JPEG screenshot to model requests (vision models only). */
    var attachScreenshot: Boolean
        get() = prefs.getBoolean("attach_screenshot", false)
        set(v) = prefs.edit().putBoolean("attach_screenshot", v).apply()

    // ------------------------------------------------------------- providers

    fun providerById(id: String): ProviderPreset =
        Providers.byId(id, customProviders())

    fun allProviders(): List<ProviderPreset> = Providers.BUILTINS + customProviders()

    fun customProviders(): List<ProviderPreset> {
        val raw = prefs.getString(KEY_CUSTOMS, "[]") ?: "[]"
        return try {
            val arr = JSONArray(raw)
            (0 until arr.length()).mapNotNull { i ->
                val o = arr.optJSONObject(i) ?: return@mapNotNull null
                val fmt = try {
                    ApiFormat.valueOf(o.optString("format", "OPENAI"))
                } catch (e: Exception) { ApiFormat.OPENAI }
                ProviderPreset(
                    id = o.optString("id"),
                    name = o.optString("name"),
                    baseUrl = o.optString("baseUrl"),
                    defaultModel = o.optString("model"),
                    format = fmt,
                    requiresKey = o.optBoolean("requiresKey", true),
                    keyHint = o.optString("note")
                ).takeIf { it.id.isNotBlank() && it.name.isNotBlank() }
            }
        } catch (e: Exception) {
            emptyList()
        }
    }

    fun saveCustomProvider(p: ProviderPreset) {
        storeCustom(customProviders().filter { it.id != p.id } + p)
    }

    fun deleteCustomProvider(id: String) {
        storeCustom(customProviders().filter { it.id != id })
        prefs.edit()
            .remove(slotKey(id, "base")).remove(slotKey(id, "model")).remove(slotKey(id, "key"))
            .apply()
        if (activeProviderId == id) activeProviderId = "arena"
    }

    private fun storeCustom(list: List<ProviderPreset>) {
        val arr = JSONArray()
        list.forEach { p ->
            arr.put(JSONObject()
                .put("id", p.id).put("name", p.name).put("baseUrl", p.baseUrl)
                .put("model", p.defaultModel).put("format", p.format.name)
                .put("requiresKey", p.requiresKey).put("note", p.keyHint))
        }
        prefs.edit().putString(KEY_CUSTOMS, arr.toString()).apply()
    }

    private fun slotKey(providerId: String, kind: String) = "prov_${providerId}_$kind"

    companion object {
        const val DEFAULT_URL = "http://127.0.0.1:11434/v1"
        const val DEFAULT_MODEL = "qwen2.5:3b"
        private const val KEY_ACTIVE = "active_provider"
        private const val KEY_CUSTOMS = "custom_providers"
    }
}

/** Tiny shared bus between the UI, the floating pearl and the agent thread. */
object AgentBus {
    @Volatile var cancelRequested: Boolean = false

    /**
     * Mid-task redirect (v0.7): a goal queued while a run is in progress.
     * The engine stops at its next checkpoint; the UI loop then starts
     * this goal from the current screen with a memory note about the
     * interrupted task. Null when no redirect is queued.
     */
    @Volatile var pendingGoal: String? = null

    /**
     * Queued follow-up goals (v0.8): tasks lined up while another runs.
     * Unlike [pendingGoal] (an urgent redirect), these run AFTER the
     * current task finishes, in FIFO order, from wherever it ended.
     */
    private val queueLock = Object()
    private val goalQueue = mutableListOf<String>()

    fun enqueueGoal(goal: String): Int {
        val size = synchronized(queueLock) { goalQueue.add(goal); goalQueue.size }
        notifyQueueChanged()
        return size
    }

    fun pollQueuedGoal(): String? {
        val goal = synchronized(queueLock) {
            if (goalQueue.isEmpty()) null else goalQueue.removeAt(0)
        }
        if (goal != null) notifyQueueChanged()
        return goal
    }

    fun clearQueuedGoals() {
        synchronized(queueLock) { goalQueue.clear() }
        notifyQueueChanged()
    }

    fun queuedGoals(): List<String> = synchronized(queueLock) { goalQueue.toList() }

    /** Fired whenever the queue changes (overlay chip refreshes itself). */
    var queueListener: (() -> Unit)? = null

    fun notifyQueueChanged() {
        queueListener?.invoke()
    }

    /**
     * Pure chip-label formatting (v0.9): collapsed one-liner or expanded
     * numbered list. Mirrored in demo/planner.js (queueChipText).
     */
    fun formatQueueChip(goals: List<String>, expanded: Boolean = false): String {
        if (goals.isEmpty()) return ""
        fun trunc(s: String, max: Int) = if (s.length <= max) s else s.take(max - 1) + "…"
        if (!expanded) return "+${goals.size} queued · next: ${trunc(goals.first(), 26)}"
        val sb = StringBuilder("+ Queue (${goals.size})")
        goals.take(6).forEachIndexed { i, g ->
            sb.append("\n${i + 1}. ").append(trunc(g, 34))
        }
        if (goals.size > 6) sb.append("\n+${goals.size - 6} more")
        return sb.toString()
    }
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

    /**
     * Pause flag (v1.0): while true the engine waits at its next
     * checkpoint (between steps/actions) instead of running ahead.
     * Toggled from the pearl panel; cleared by Stop and by new runs.
     */
    @Volatile var paused: Boolean = false

    /**
     * Command panel dispatch (v1.0): the overlay panel posts
     * (goal, queue) here; MainActivity registers the handler that
     * feeds runAgent(). Null when the activity isn't alive.
     */
    var commandListener: ((goal: String, queue: Boolean) -> Unit)? = null

    /** Answer-card listener: overlay shows the latest task answer. */
    var answerListener: ((String) -> Unit)? = null

    fun showAnswer(text: String) {
        answerListener?.invoke(text)
    }

    /** Fired by the overlay when the pearl glide finishes (or is superseded). */
    var cursorArrivedListener: (() -> Unit)? = null

    fun notifyCursorArrived() {
        cursorArrivedListener?.invoke()
    }
}
