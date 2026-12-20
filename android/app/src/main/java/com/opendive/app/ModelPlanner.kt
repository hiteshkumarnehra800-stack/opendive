package com.opendive.app

/** Minimal chat-completion client. Implementations: HTTP (real), fakes in tests. */
interface ChatClient {
    fun complete(system: String, user: String): String?

    /** Vision variant: also send a Base64 JPEG of the current screen. */
    fun completeWithImage(system: String, user: String, imageBase64Jpeg: String): String? =
        complete(system, user)
}

/**
 * Planner backed by a small open-source (or any API-key) model.
 *
 * v0.5 plan protocol: the model replies with ONE plan object —
 * `{"think": "...", "expect": "...", "actions": [{...}, ...]}` — a short
 * sequence executed back-to-back from a single round-trip (fewer model
 * calls = less waiting than one-action-per-call agents), stating what it
 * expects to see afterwards so the engine can verify the result.
 * Legacy single-action replies still parse fine.
 *
 * Grounding prefers the numbered nodes in the snapshot: replying with
 * `{"action":"tap","index":N}` is unambiguous — no label guessing.
 */
class ModelPlanner(
    private val client: ChatClient,
    private val log: (String) -> Unit = {}
) : Planner {

    override val name: String = "model"

    override fun decide(goal: String, snap: ScreenSnapshot, history: List<Step>): Action? =
        decidePlan(goal, snap, history).actions.firstOrNull()

    override fun decidePlan(goal: String, snap: ScreenSnapshot, history: List<Step>): PlanReply {
        val user = buildString {
            append("GOAL: ").append(goal).append("\n\n")
            val memory = buildMemory(history)
            if (memory.isNotBlank()) append("MEMORY:\\n").append(memory).append("\\n\\n")
            append("CURRENT SCREEN:\\n").append(snap.toPromptText())
            append("\\nReply with ONE plan JSON object only.")
        }
        val raw = (if (snap.hasImage) client.completeWithImage(SYSTEM_PROMPT, user, snap.imageBase64)
                   else client.complete(SYSTEM_PROMPT, user)) ?: run {
            val detail = (client as? HttpChatClient)?.lastError
            log("model: no response" + (detail?.let { " — $it" } ?: " (is the API running at the configured URL?)"))
            return PlanReply()
        }
        val reply = ActionParser.parsePlan(raw)
        if (reply.isEmpty) {
            log("model: could not parse reply: ${raw.take(120)}")
            return reply
        }
        if (reply.think.isNotBlank()) log("model think: ${reply.think}")
        return reply.copy(actions = reply.actions.map { resolveIndex(it, snap) })
    }

    /**
     * Resolve index-grounded taps against the snapshot: a labelled node
     * becomes a label tap (executor re-finds it live), an unlabelled node
     * becomes a tap at its centre coordinates. Out-of-range indexes are
     * left as-is and simply won't match anything.
     */
    fun resolveIndex(action: Action, snap: ScreenSnapshot): Action {
        if (action.index < 0) return action
        if (action.kind !in setOf(Action.Kind.TAP, Action.Kind.LONG_PRESS)) return action
        val node = snap.nodes.getOrNull(action.index) ?: return action
        val label = node.label()
        return if (label.isNotBlank() && action.target.isBlank()) {
            action.copy(target = label, index = -1)
        } else {
            action.copy(kind = if (action.kind == Action.Kind.LONG_PRESS) Action.Kind.LONG_PRESS else Action.Kind.TAP_XY,
                x = node.x, y = node.y, index = -1)
        }
    }

    companion object {
        /**
         * Compact screen memory fed back to the model each turn: where it
         * has been, what it did, which expectations failed, where it had
         * to back out — so long tasks don't repeat or contradict themselves.
         */
        fun buildMemory(history: List<Step>): String {
            if (history.isEmpty()) return ""
            val sb = StringBuilder()
            val visits = history.map { it.screenPackage }.filter { it.isNotBlank() }.distinct()
            if (visits.isNotEmpty()) sb.append("apps visited: ").append(visits.joinToString(" -> ")).append("\\n")
            history.takeLast(8).forEach { st ->
                sb.append("- ").append(st.action.describe())
                if (st.note.isNotBlank()) sb.append("  [").append(st.note).append(']')
                sb.append("\\n")
            }
            val failed = history.mapNotNull { st ->
                if (st.note.contains("not seen") || st.note.contains("backed out")) st.note else null
            }
            if (failed.isNotEmpty()) {
                sb.append("warnings (do not repeat these):\\n")
                failed.takeLast(3).forEach { sb.append("- ").append(it).append("\\n") }
            }
            return sb.toString().trim()
        }

        const val SYSTEM_PROMPT =
            "You are the brain of OpenDive, an agent that operates an Android phone. " +
            "You see a text snapshot: numbered nodes with label, type and centre coordinates. " +
            "Reply with ONE plan JSON object, no prose, no markdown:\\n" +
            "{\\"think\\":\\"<one short sentence: what you see and what you'll do>\\"," +
            "\\"expect\\":\\"<label that should be visible AFTER your actions>\\"," +
            "\\"actions\\":[{...},{...}]}\\n" +
            "Each action is one of:\\n" +
            "{\\"action\\":\\"tap\\",\\"index\\":<node number>}  (PREFERRED grounding)\\n" +
            "{\\"action\\":\\"tap\\",\\"target\\":\\"<exact visible label>\\"}\\n" +
            "{\\"action\\":\\"tap_xy\\",\\"x\\":<int>,\\"y\\":<int>}\\n" +
            "{\\"action\\":\\"long_press\\",\\"index\\":<node number>}\\n" +
            "{\\"action\\":\\"type\\",\\"text\\":\\"<text into the focused box>\\"}\\n" +
            "{\\"action\\":\\"type_and_search\\",\\"text\\":\\"<query>\\"}\\n" +
            "{\\"action\\":\\"open_app\\",\\"app\\":\\"<app name>\\"}\\n" +
            "{\\"action\\":\\"scroll\\",\\"direction\\":\\"up\\"|\\"down\\"}\\n" +
            "{\\"action\\":\\"wait_for\\",\\"text\\":\\"<label to wait until visible>\\"}\\n" +
            "{\\"action\\":\\"back\\"} {\\"action\\":\\"home\\"} {\\"action\\":\\"expand_quick_settings\\"}\\n" +
            "{\\"action\\":\\"done\\",\\"answer\\":\\"<one-line answer>\\"} " +
            "{\\"action\\":\\"stop\\",\\"reason\\":\\"<why>\\"}\\n" +
            "Rules: 1-4 actions per plan, only ones whose effect you can predict from THIS screen " +
            "(e.g. tap a tab, then type into the box it opens). Prefer index taps over labels. " +
            "Never invent labels that are not visible. Never tap pay/buy/subscribe/transfer/send-money controls. " +
            "Set expect to a label your actions should reveal — OpenDive verifies it and tells you if it misses. " +
            "If MEMORY warns of a failed expectation, choose a different approach instead of repeating it. " +
            "If the control is not visible, scroll or wait_for instead of guessing. " +
            "If the goal is already achieved on this screen, reply done.\\n" +
            "Legacy single-action replies ({\\"action\\":\\"tap\\",...} with no actions array) are also accepted."
    }
}
