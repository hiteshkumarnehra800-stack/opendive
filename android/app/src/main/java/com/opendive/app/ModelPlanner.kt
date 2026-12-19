package com.opendive.app

/** Minimal chat-completion client. Implementations: HTTP (real), fakes in tests. */
interface ChatClient {
    fun complete(system: String, user: String): String?

    /** Vision variant: also send a Base64 JPEG of the current screen. */
    fun completeWithImage(system: String, user: String, imageBase64Jpeg: String): String? =
        complete(system, user)
}

/**
 * Planner backed by a small open-source model served through any
 * OpenAI-compatible API:
 *  - Ollama (PC or phone):   http://<host>:11434/v1   model like "qwen2.5:3b"
 *  - llama.cpp server:       http://<host>:8080/v1    model like "qwen2.5-1.5b-instruct"
 *  - LM Studio:              http://<host>:1234/v1
 *  - OpenDive's own server:  http://<host>:8765/v1    (see server/)
 *  - Any OpenAI-compatible cloud endpoint with your own (free-tier) key.
 *
 * The model receives a compact text snapshot of the screen plus the goal
 * and history, and must reply with exactly one JSON action object.
 * Small models (1.5B-3B, Q4) are good enough for this because the rule
 * planner already handled everything deterministic.
 */
class ModelPlanner(
    private val client: ChatClient,
    private val log: (String) -> Unit = {}
) : Planner {

    override val name: String = "model"

    override fun decide(goal: String, snap: ScreenSnapshot, history: List<Step>): Action? {
        val hist = history.takeLast(6).joinToString("\n") { "- ${it.action.describe()}" }
        val user = buildString {
            append("GOAL: ").append(goal).append("\n\n")
            if (hist.isNotBlank()) append("ALREADY DONE:\n").append(hist).append("\n\n")
            append("CURRENT SCREEN:\n").append(snap.toPromptText())
            append("\nReply with ONE JSON action object only.")
        }
        val raw = (if (snap.hasImage) client.completeWithImage(SYSTEM_PROMPT, user, snap.imageBase64)
                   else client.complete(SYSTEM_PROMPT, user)) ?: run {
            val detail = (client as? HttpChatClient)?.lastError
            log("model: no response" + (detail?.let { " — $it" } ?: " (is the API running at the configured URL?)"))
            return null
        }
        val action = ActionParser.parse(raw)
        if (action == null) log("model: could not parse reply: ${raw.take(120)}")
        return action
    }

    companion object {
        const val SYSTEM_PROMPT =
            "You are the brain of OpenDive, an agent that operates an Android phone. " +
            "You see a text snapshot of the screen: numbered nodes with label, type, and centre coordinates. " +
            "Output ONLY one JSON object, no prose, no markdown. Allowed forms:\n" +
            "{\"action\":\"tap\",\"target\":\"<exact visible label>\"}\n" +
            "{\"action\":\"tap_xy\",\"x\":<int>,\"y\":<int>}\n" +
            "{\"action\":\"type\",\"text\":\"<text to type into the focused box>\"}\n" +
            "{\"action\":\"type_and_search\",\"text\":\"<query to type in a search box and submit>\"}\n" +
            "{\"action\":\"open_app\",\"app\":\"<app name>\"}\n" +
            "{\"action\":\"scroll\",\"direction\":\"up\"|\"down\"}\n" +
            "{\"action\":\"back\"}\n{\"action\":\"home\"}\n{\"action\":\"expand_quick_settings\"}\n" +
            "{\"action\":\"done\",\"answer\":\"<short answer for the user>\"}\n" +
            "{\"action\":\"stop\",\"reason\":\"<why you cannot continue>\"}\n" +
            "Rules: prefer tap with a label copied exactly from the screen. " +
            "Do NOT invent labels that are not visible. " +
            "Never tap anything labelled pay, buy, purchase, subscribe, send money or transfer. " +
            "If the goal is already achieved on this screen, reply done with a one-line answer. " +
            "If the needed control is not visible, scroll instead of guessing."
    }
}
