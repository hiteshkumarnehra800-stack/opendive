package com.opendive.app

import android.app.Activity
import android.app.AlertDialog
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.provider.Settings as AndroidSettings
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import android.view.View
import android.view.ViewGroup
import android.widget.Button
import android.widget.CheckBox
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import java.util.Locale

/**
 * OpenDive main screen: goal box (type or speak), run/stop, model-API
 * settings with one-tap presets, permission setup, and a live log.
 *
 * Everything runs on-device or against the user's own API server —
 * no account, no cloud, no cost.
 */
class MainActivity : Activity() {

    private lateinit var settings: Settings
    private lateinit var rootLayout: LinearLayout
    private lateinit var goalInput: EditText
    private lateinit var urlInput: EditText
    private lateinit var modelInput: EditText
    private lateinit var keyInput: EditText
    private lateinit var useModelCheck: CheckBox
    private lateinit var attachCheck: CheckBox
    private lateinit var midCheck: CheckBox
    private lateinit var keepListenCheck: CheckBox
    private var partialDebounce: Runnable? = null
    private val voiceHandler = android.os.Handler(android.os.Looper.getMainLooper())
    private lateinit var logView: TextView
    private lateinit var statusView: TextView
    private lateinit var goButton: Button
    private lateinit var stopButton: Button
    private lateinit var queueButton: Button
    private var recognizer: SpeechRecognizer? = null
    private val providerButtons = mutableListOf<Pair<Button, ProviderPreset>>()
    private var saveCustomBtn: View? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        settings = Settings(this)

        val pad = (16 * resources.displayMetrics.density).toInt()
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(pad, pad, pad, pad)
        }
        rootLayout = root

        // Pearl command panel (v1.0): commands typed on the floating panel
        // over any app land here and run exactly like the Go/Queue buttons.
        AgentBus.commandListener = { goalText, queue ->
            goalInput.setText(goalText)
            runAgent(fromQueue = queue)
        }

        root.addView(TextView(this).apply {
            text = "OpenDive — free Skydive-style phone agent"
            textSize = 20f
        })
        statusView = TextView(this).apply { textSize = 13f; setPadding(0, 6, 0, 10) }
        root.addView(statusView)

        goalInput = EditText(this).apply {
            hint = "Tell OpenDive what to do… e.g. Open Clock and tap Timer"
            setSingleLine(false); minLines = 2
        }
        root.addView(goalInput)

        val speakBtn = Button(this).apply {
            text = "🎤 Speak"
            setOnClickListener { startVoice() }
        }
        val rowBtns = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            addView(speakBtn, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
        }
        goButton = Button(this).apply {
            text = "▶  Go"
            setOnClickListener { runAgent() }
        }
        stopButton = Button(this).apply {
            text = "■  Stop"
            setOnClickListener { AgentBus.pendingGoal = null; AgentBus.clearQueuedGoals(); AgentBus.cancelRequested = true; AgentBus.paused = false; appendLog("Stop requested.") }
        }
        queueButton = Button(this).apply {
            text = "＋ Queue"
            setOnClickListener { runAgent(fromQueue = true) }
        }
        rowBtns.addView(goButton, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
        rowBtns.addView(queueButton, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 0.8f))
        rowBtns.addView(stopButton, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
        root.addView(rowBtns)

        root.addView(section("Small open-source model (OpenAI-compatible API)"))
        urlInput = field("Base URL", settings.baseUrl)
        modelInput = field("Model name", settings.model)
        keyInput = field("API key (only if your server needs one)", settings.apiKey).apply {
            inputType = android.text.InputType.TYPE_CLASS_TEXT or android.text.InputType.TYPE_TEXT_VARIATION_PASSWORD
        }
        useModelCheck = CheckBox(this).apply {
            text = "Use model planner (untick = rules only, fully offline)"
            isChecked = settings.useModel
        }
        root.addView(useModelCheck)
        attachCheck = CheckBox(this).apply {
            text = "Attach screenshot for vision models (Arena vision / qwen2.5vl only — leave OFF for text-only models)"
            isChecked = settings.attachScreenshot
        }
        root.addView(attachCheck)
        midCheck = CheckBox(this).apply {
            text = "Start mid-command ⚡ — begin as soon as speech sounds complete; a new command redirects a running task (Skydive-style)"
            isChecked = settings.startOnPartial
        }
        root.addView(midCheck)
        keepListenCheck = CheckBox(this).apply {
            text = "Keep listening after a task 🎧 (hands-free session — relisten automatically; ■ Stop ends it)"
            isChecked = settings.keepListening
        }
        root.addView(keepListenCheck)

        root.addView(TextView(this).apply {
            text = "Provider — tap to load its saved base URL / model / key:"; textSize = 13f
        })
        for (p in settings.allProviders()) {
            val btn = Button(this).apply {
                setOnClickListener { selectProvider(p) }
            }
            providerButtons.add(btn to p)
            root.addView(btn)
        }
        refreshProviderButtons()
        saveCustomBtn = Button(this).apply {
            text = "＋ Save current fields as custom provider…"
            setOnClickListener { saveCustomDialog() }
        }
        root.addView(saveCustomBtn)
        root.addView(Button(this).apply {
            text = "🗑 Remove a custom provider…"
            setOnClickListener { deleteCustomDialog() }
        })
        root.addView(Button(this).apply {
            text = "Test API connection"
            setOnClickListener { testApi() }
        })
        root.addView(Button(this).apply {
            text = "Find models (from the API)"
            setOnClickListener { findModels() }
        })

        root.addView(section("Setup (one time)"))
        root.addView(Button(this).apply {
            text = "1 · Enable OpenDive Accessibility…"
            setOnClickListener { startActivity(Intent(AndroidSettings.ACTION_ACCESSIBILITY_SETTINGS)) }
        })
        root.addView(Button(this).apply {
            text = "2 · Allow floating pearl overlay…"
            setOnClickListener {
                startActivity(Intent(AndroidSettings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:$packageName")))
            }
        })
        root.addView(Button(this).apply {
            text = "3 · Show floating pearl"
            setOnClickListener {
                if (OverlayService.canDraw(this@MainActivity)) {
                    startService(Intent(this@MainActivity, OverlayService::class.java))
                    appendLog("Pearl shown — drag it anywhere. Red square = stop.")
                } else appendLog("First grant the overlay permission above.")
            }
        })

        root.addView(section("Log"))
        logView = TextView(this).apply {
            textSize = 13f
            text = "Examples that work with no model at all:\n• open Clock\n• tap Timer\n• search ramen near me\nWith a model connected, try: “what's the cheapest ramen on this menu?”\n\n"
        }
        val logScroll = ScrollView(this).apply { addView(logView) }
        val logHeight = (240 * resources.displayMetrics.density).toInt()
        root.addView(logScroll, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, logHeight))

        setContentView(ScrollView(this).apply { addView(root) })

        AgentBus.logListener = { line -> runOnUiThread { appendLog(line) } }
    }

    private fun section(title: String) = TextView(this).apply {
        text = title; textSize = 16f; setPadding(0, 24, 0, 6)
    }

    /** Labelled single-line text field, added straight into the scrolling root. */
    private fun field(label: String, initial: String): EditText {
        val tv = TextView(this).apply { text = label; textSize = 13f }
        val et = EditText(this).apply { setText(initial); setSingleLine(true) }
        val wrap = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            addView(tv); addView(et)
        }
        rootLayout.addView(wrap)
        return et
    }

    override fun onResume() {
        super.onResume()
        refreshStatus()
    }

    private fun refreshStatus() {
        val acc = DiveAccessibilityService.isEnabled(this)
        val ovl = OverlayService.canDraw(this)
        statusView.text = buildString {
            append(if (acc) "✓ Accessibility on" else "✗ Accessibility OFF — tap Setup 1")
            append("   ")
            append(if (ovl) "✓ Overlay on" else "○ Overlay off (optional)")
            append("\nModel: ")
            append(if (settings.useModel) "${settings.model} @ ${settings.baseUrl}" else "rules only (offline)")
        }
    }

    private fun saveSettings() {
        settings.baseUrl = urlInput.text.toString().trim()
        settings.model = modelInput.text.toString().trim()
        settings.apiKey = keyInput.text.toString().trim()
        settings.useModel = useModelCheck.isChecked
        settings.attachScreenshot = attachCheck.isChecked
        settings.startOnPartial = midCheck.isChecked
        settings.keepListening = keepListenCheck.isChecked
    }

    private fun appendLog(line: String) {
        logView.append("$line\n")
        val scroller = logView.parent as? ScrollView
        scroller?.post { scroller.fullScroll(View.FOCUS_DOWN) }
    }

    private fun cancelPartialDebounce() {
        partialDebounce?.let { voiceHandler.removeCallbacks(it) }
        partialDebounce = null
    }

    /**
     * Mid-command start (v0.7): partial transcripts update live, and when
     * speech pauses ~800ms with a multi-word command formed, the task
     * starts immediately — no waiting for the utterance to end or a Go tap.
     * While a task is running this becomes a barge-in redirect instead.
     */
    private fun onSpeechPartial(t: String) {
        goalInput.setText(t)
        if (!midCheck.isChecked) return
        cancelPartialDebounce()
        val r = Runnable {
            val text = goalInput.text.toString().trim()
            val words = text.split(Regex("\\s+")).filter { it.length > 1 }
            if (words.size >= 2) {
                appendLog("⚡ mid-command start: $text")
                runAgent()
            }
        }
        partialDebounce = r
        voiceHandler.postDelayed(r, 800)
    }

    /**
     * Live voice input with partial results (text updates as you speak —
     * zero-wait feel, no extra tap). Falls back to the system recognizer
     * activity where the SpeechRecognizer service is unavailable.
     */
    private fun startVoice() {
        if (!SpeechRecognizer.isRecognitionAvailable(this)) { startVoiceIntent(); return }
        try {
            recognizer?.destroy()
            val sr = SpeechRecognizer.createSpeechRecognizer(this)
            recognizer = sr
            sr.setRecognitionListener(object : RecognitionListener {
                override fun onReadyForSpeech(params: Bundle?) {}
                override fun onBeginningOfSpeech() {}
                override fun onRmsChanged(rmsdB: Float) {}
                override fun onBufferReceived(buffer: ByteArray?) {}
                override fun onEndOfSpeech() {}
                override fun onError(error: Int) {
                    appendLog("Voice didn't catch that (error $error) — tap 🎤 and retry, or type.")
                    sr.destroy(); if (recognizer === sr) recognizer = null
                }
                override fun onResults(results: Bundle?) {
                    val t = results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull()
                    cancelPartialDebounce()
                    if (!t.isNullOrBlank()) {
                        goalInput.setText(t); appendLog("Heard: $t")
                        if (midCheck.isChecked) runAgent() // hands-free start (or barge-in redirect)
                    }
                    sr.destroy(); if (recognizer === sr) recognizer = null
                }
                override fun onPartialResults(partialResults: Bundle?) {
                    val t = partialResults?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull()
                    if (!t.isNullOrBlank()) onSpeechPartial(t) // live transcript + mid-command start
                }
                override fun onEvent(eventType: Int, params: Bundle?) {}
            })
            val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
                putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                putExtra(RecognizerIntent.EXTRA_LANGUAGE, Locale.getDefault().toLanguageTag())
                putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
                putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1)
                putExtra(RecognizerIntent.EXTRA_PROMPT, "What should OpenDive do?")
            }
            appendLog("Listening… speak now.")
            sr.startListening(intent)
        } catch (e: Exception) {
            appendLog("Live voice unavailable (${e.message}) — falling back.")
            startVoiceIntent()
        }
    }

    private fun startVoiceIntent() {
        val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
            putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
            putExtra(RecognizerIntent.EXTRA_LANGUAGE, Locale.getDefault().toLanguageTag())
            putExtra(RecognizerIntent.EXTRA_PROMPT, "What should OpenDive do?")
        }
        try { startActivityForResult(intent, REQ_VOICE) }
        catch (e: Exception) { appendLog("Voice input not available on this device — type instead.") }
    }

    override fun onDestroy() {
        cancelPartialDebounce()
        AgentBus.commandListener = null
        recognizer?.destroy()
        recognizer = null
        super.onDestroy()
    }

    @Suppress("DEPRECATION")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode == REQ_VOICE && resultCode == RESULT_OK) {
            val spoken = data?.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS)?.firstOrNull()
            if (!spoken.isNullOrBlank()) goalInput.setText(spoken)
        }
    }

    private fun testApi() {
        saveSettings()
        appendLog("Testing ${settings.baseUrl} …")
        Thread {
            val result = HttpChatClient(settings.baseUrl, settings.model, settings.apiKey, settings.activeFormat).ping()
            runOnUiThread { appendLog(result); refreshStatus() }
        }.start()
    }

    private fun refreshProviderButtons() {
        for ((btn, p) in providerButtons) {
            val marker = if (p.id == settings.activeProviderId) "● " else "○ "
            btn.text = marker + p.name + " — " + p.baseUrl.ifBlank { "(custom values below)" }
        }
    }

    private fun reloadProviderFields() {
        urlInput.setText(settings.baseUrl)
        modelInput.setText(settings.model)
        keyInput.setText(settings.apiKey)
        refreshProviderButtons()
        refreshStatus()
    }

    /** Switches the active provider, preserving the previous one's edits. */
    private fun selectProvider(p: ProviderPreset) {
        saveSettings() // persist current fields into the outgoing provider's slot
        settings.activeProviderId = p.id
        reloadProviderFields()
        useModelCheck.isChecked = true
        appendLog("Provider: ${p.name} (${p.format}). ${p.keyHint} ${p.note}".trim())
    }

    private fun saveCustomDialog() {
        val input = EditText(this).apply { hint = "Name e.g. My PC Ollama / Work OpenAI" }
        AlertDialog.Builder(this)
            .setTitle("Save current fields as custom provider")
            .setMessage("Saves the Base URL, Model and API key currently typed, under this name. Format: OpenAI-compatible (Anthropic has its own preset).")
            .setView(input)
            .setPositiveButton("Save") { _, _ ->
                val name = input.text.toString().trim()
                if (name.isBlank()) { appendLog("Custom provider needs a name."); return@setPositiveButton }
                saveSettings()
                val id = "custom_" + name.lowercase().replace(Regex("[^a-z0-9]+"), "_").trim('_') +
                    "_" + System.currentTimeMillis().toString(36)
                val preset = ProviderPreset(
                    id = id, name = name,
                    baseUrl = urlInput.text.toString().trim(),
                    defaultModel = modelInput.text.toString().trim(),
                    format = ApiFormat.OPENAI,
                    requiresKey = keyInput.text.toString().isNotBlank(),
                    keyHint = "Custom endpoint saved from the fields above."
                )
                settings.saveCustomProvider(preset)
                settings.activeProviderId = id
                saveSettings() // persist fields into the new custom slot
                val btn = Button(this).apply { setOnClickListener { selectProvider(preset) } }
                providerButtons.add(btn to preset)
                // Insert before the Save/Remove buttons (last two children of root).
                rootLayout.addView(btn, rootLayout.indexOfChild(saveCustomBtn))
                refreshProviderButtons()
                appendLog("Saved custom provider: $name")
            }
            .setNegativeButton("Cancel", null)
            .show()
    }

    private fun deleteCustomDialog() {
        val customs = settings.customProviders()
        if (customs.isEmpty()) { appendLog("No custom providers saved yet."); return }
        AlertDialog.Builder(this)
            .setTitle("Remove custom provider")
            .setItems(customs.map { it.name }.toTypedArray()) { _, which ->
                val victim = customs[which]
                settings.deleteCustomProvider(victim.id)
                providerButtons.removeAll { it.second.id == victim.id }
                providerButtons.forEach { (btn, _) -> rootLayout.removeView(btn) }
                // Rebuild provider buttons cleanly.
                providerButtons.clear()
                for (p in settings.allProviders()) {
                    val btn = Button(this).apply { setOnClickListener { selectProvider(p) } }
                    providerButtons.add(btn to p)
                    rootLayout.addView(btn, rootLayout.indexOfChild(saveCustomBtn))
                }
                reloadProviderFields()
                appendLog("Removed custom provider: ${victim.name}")
            }
            .setNegativeButton("Cancel", null)
            .show()
    }

    /** Lists models the configured API (e.g. Arena) offers for this key. */
    private fun findModels() {
        saveSettings()
        appendLog("Asking ${settings.baseUrl} for its model list…")
        Thread {
            val result = HttpChatClient(settings.baseUrl, settings.model, settings.apiKey, settings.activeFormat).listModels()
            runOnUiThread {
                if (result.ids.isEmpty()) {
                    appendLog("No models returned." + (result.error?.let { " $it" } ?: ""))
                } else {
                    appendLog("Found ${result.ids.size} model(s). Tap one:")
                    AlertDialog.Builder(this)
                        .setTitle("Models from ${settings.baseUrl}")
                        .setItems(result.ids.toTypedArray()) { _, which ->
                            modelInput.setText(result.ids[which])
                            appendLog("Model set to ${result.ids[which]}. Tap Test API, then Go.")
                        }
                        .setNegativeButton("Cancel", null)
                        .show()
                }
            }
        }.start()
    }

    private fun runAgent(fromQueue: Boolean = false) {
        saveSettings()
        val rawGoal = goalInput.text.toString().trim()
        if (rawGoal.isEmpty()) { appendLog("Type or speak a goal first."); return }
        if (RulePlanner.isStopCommand(rawGoal)) {
            AgentBus.pendingGoal = null; AgentBus.clearQueuedGoals(); AgentBus.cancelRequested = true
            appendLog("Stop requested."); return
        }
        // "then ..." / Queue button while busy = follow-up AFTER this task;
        // anything else while busy = urgent redirect (interrupt now).
        val followUp = RulePlanner.followUpOf(rawGoal)
        val goal = followUp ?: rawGoal
        if (AgentBus.running) {
            if (fromQueue || followUp != null) {
                val pos = AgentBus.enqueueGoal(goal)
                appendLog("＋ Queued follow-up #$pos: $goal")
                return
            }
            AgentBus.pendingGoal = goal
            AgentBus.cancelRequested = true
            appendLog("↪ Redirecting mid-task to: $goal")
            return
        }
        val driver = DiveAccessibilityService.instance
        if (driver == null) {
            appendLog("Accessibility service is not on yet — tap \u201c1 · Enable OpenDive Accessibility\u201d, turn on OpenDive, then Go.")
            startActivity(Intent(AndroidSettings.ACTION_ACCESSIBILITY_SETTINGS))
            return
        }
        if (OverlayService.canDraw(this)) {
            try { startService(Intent(this, OverlayService::class.java)) } catch (e: Exception) { /* optional */ }
        }
        val planners = mutableListOf<Planner>(RulePlanner.asPlanner)
        if (settings.useModel) {
            planners.add(ModelPlanner(HttpChatClient(settings.baseUrl, settings.model, settings.apiKey, settings.activeFormat)) { line ->
                runOnUiThread { appendLog(line) }
            })
        }
        AgentBus.cancelRequested = false
        AgentBus.paused = false
        AgentBus.pendingGoal = null
        AgentBus.running = true
        goButton.text = "↪ Redirect" // stays enabled: tap Go again mid-run to redirect
        appendLog("── run: $goal")
        Thread {
            val engine = AgentEngine(driver, planners, log = { line -> AgentBus.log(line) })
            var currentGoal = goal
            var seed: List<Step> = emptyList()
            var finalResult: AgentResult? = null
            while (true) {
                val result = engine.run(currentGoal, settings.maxSteps,
                    initialHistory = seed,
                    isCancelled = { AgentBus.cancelRequested },
                    isPaused = { AgentBus.paused })
                val redirect = AgentBus.pendingGoal?.takeIf { it.isNotBlank() }
                val queued = if (redirect == null) AgentBus.pollQueuedGoal() else null
                val next = redirect ?: queued
                if (next.isNullOrBlank()) { finalResult = result; break }
                AgentBus.pendingGoal = null
                AgentBus.cancelRequested = false
                val note = if (redirect != null)
                    "previous task '$currentGoal' interrupted mid-way (${result.answer.take(80)}); user redirected — pursue the NEW goal from the current screen"
                else
                    "previous task '$currentGoal' finished (${result.answer.take(80)}); queued follow-up — continue from the current screen"
                seed = listOf(Step(Action(Action.Kind.WAIT, ms = 0), "", "", note))
                currentGoal = next
                runOnUiThread {
                    appendLog(if (redirect != null) "↪ New task (mid-command redirect): $next"
                              else "＋ Running queued follow-up: $next")
                }
            }
            AgentBus.running = false
            val fin = finalResult
            runOnUiThread {
                goButton.text = "▶  Go"
                if (fin != null) {
                    appendLog(if (fin.success) "✓ Done: ${fin.answer}" else "Stopped: ${fin.answer}")
                    if (fin.success) AgentBus.showAnswer(fin.answer)
                    refreshStatus()
                    // Keep-listening session: reopen the mic for the next
                    // spoken goal unless the user stopped this run.
                    if (settings.keepListening && fin.stoppedReason != "cancelled") {
                        appendLog("🎧 Keep listening — say the next thing (or tap ■ Stop to end).")
                        startVoice()
                    }
                }
            }
        }.start()
    }

    companion object { private const val REQ_VOICE = 42 }
}
