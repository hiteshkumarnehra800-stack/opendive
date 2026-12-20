package com.opendive.app

/**
 * Deterministic, offline planner: handles the most common phone tasks
 * ("open Clock", "tap Timer", "search ramen", even compound goals like
 * "open Clock and tap Timer") with zero model calls, zero cost and zero
 * latency. Anything it cannot do returns null and the agent falls
 * through to the small-model planner.
 *
 * Most commands never touch a model — the screen tree is read directly
 * and the matching control is tapped. That is the design principle of
 * OpenDive, borrowed from how fast local Skydive-style agents operate.
 */
object RulePlanner {

    private val openRe = Regex("^(open|launch|start|go to|take me to)\\s+(.+)$", RegexOption.IGNORE_CASE)
    private val tapRe = Regex("^(tap|click|press|select|hit|choose)\\s+(on\\s+|the\\s+)?(.+)$", RegexOption.IGNORE_CASE)
    private val searchRe = Regex("^(?:search(?: for| and tap)?|find|look for|google)\\s+(.+)$", RegexOption.IGNORE_CASE)
    private val typeRe = Regex("^(type|write|enter|input)\\s+(.+)$", RegexOption.IGNORE_CASE)
    private val questionRe = Regex("^(what|where|when|who|why|how|which|is|are|do|does|can)\\b", RegexOption.IGNORE_CASE)
    private val segmentSplit = Regex("\\s+(?:and then|then)\\s+|\\s+and\\s+|,\\s+")

    private val followUpRe = Regex("^(?:and\\s+then|then|also|next|after\\s+that|followed\\s+by)\\s+", RegexOption.IGNORE_CASE)

    /**
     * Queued follow-up detection (v0.8): "then open Settings", "and then
     * tap Wi-Fi", "also take a photo" -> the stripped goal, meaning
     * "run this AFTER the current task" instead of interrupting it.
     * Returns null for ordinary goals.
     */
    fun followUpOf(goal: String): String? {
        val g = goal.trim()
        val m = followUpRe.find(g) ?: return null
        val rest = g.substring(m.range.last + 1).trim()
        return rest.takeIf { it.length >= 2 }
    }

    /** Voice commands that cancel the run, mirroring Skydive's "stop". */
    fun isStopCommand(goal: String): Boolean {
        val g = goal.trim().lowercase()
        return g == "stop" || g == "cancel" || g == "never mind" || g == "nevermind" || g.startsWith("stop ")
    }

    /**
     * For compound goals ("open Clock and tap Timer"), pick the segment
     * matching how many concrete actions already succeeded.
     */
    fun effectiveSegment(goal: String, history: List<Step>): String {
        val segments = goal.split(segmentSplit).map { it.trim() }.filter { it.isNotEmpty() }
        if (segments.size <= 1) return goal
        val progress = history.count {
            it.action.kind in setOf(
                Action.Kind.OPEN_APP, Action.Kind.TAP, Action.Kind.TAP_XY,
                Action.Kind.TYPE, Action.Kind.TYPE_AND_SEARCH
            )
        }
        return segments[minOf(progress, segments.lastIndex)]
    }

    fun decide(goal: String, snap: ScreenSnapshot, history: List<Step>): Action? {
        val raw = goal.trim().replace(Regex("\\s+"), " ")
        if (raw.isEmpty()) return null
        val g = effectiveSegment(raw, history)
        val lower = g.lowercase()

        fun alreadyTapped(label: String) = history.any {
            it.action.kind == Action.Kind.TAP && it.action.target.equals(label, ignoreCase = true)
        }
        fun alreadyOpened(app: String) = history.any {
            it.action.kind == Action.Kind.OPEN_APP && it.action.target.equals(app, ignoreCase = true)
        }

        // --- global navigation -------------------------------------------
        if (lower == "back" || lower == "go back" || lower == "press back") return Action(Action.Kind.BACK)
        if (lower == "home" || lower == "go home" || lower == "go to home") return Action(Action.Kind.HOME)
        if (lower == "scroll up" || lower == "scroll down" || lower == "scroll") {
            return Action(Action.Kind.SCROLL, direction = if (lower.contains("up")) "up" else "down")
        }
        if (lower == "wait" || lower == "wait a bit") return Action(Action.Kind.WAIT)

        // --- open <app> (direct intent, no model) -------------------------
        openRe.matchEntire(g)?.let { m ->
            val app = cleanTarget(m.groupValues[2])
            if (app.isNotBlank() && !alreadyOpened(app)) return Action(Action.Kind.OPEN_APP, target = app)
        }

        // --- search for <X> ----------------------------------------------
        searchRe.matchEntire(g)?.let { m ->
            val q = cleanTarget(m.groupValues[1])
            if (q.isBlank()) return null
            if (history.any { it.action.kind == Action.Kind.TYPE_AND_SEARCH && it.action.text.equals(q, true) }) return null
            // If the result is already on screen (strong full-query match), tap it; else type it.
            snap.find(q)?.let { node ->
                val l = node.label().lowercase()
                if (!node.editable && !alreadyTapped(node.label()) && (l == q.lowercase() || l.contains(q.lowercase()))) {
                    return Action(Action.Kind.TAP, target = node.label())
                }
            }
            return Action(Action.Kind.TYPE_AND_SEARCH, text = q)
        }

        // --- type <X> -----------------------------------------------------
        typeRe.matchEntire(g)?.let { m ->
            val text = m.groupValues[2].trim().trim('"', '\'')
            if (text.isNotBlank()) return Action(Action.Kind.TYPE, text = text)
        }

        // --- tap / click <X> ----------------------------------------------
        tapRe.matchEntire(g)?.let { m ->
            val t = cleanTarget(m.groupValues[3])
            if (t.isBlank()) return null
            snap.find(t)?.let { node ->
                if (alreadyTapped(node.label())) return null // let the model take over
                return Action(Action.Kind.TAP, target = node.label())
            }
            if (alreadyTapped(t)) return null
            return Action(Action.Kind.TAP, target = t) // executor re-finds / gestures
        }

        // --- recipes: take a photo / set a timer / flashlight -------------
        recipeAction(lower, snap, history)?.let { return it }

        // --- "turn on Wi-Fi", "toggle bluetooth" heuristics ---------------
        if (lower.startsWith("turn on ") || lower.startsWith("turn off ") || lower.startsWith("toggle ")) {
            val t = cleanTarget(
                lower.removePrefix("turn on").removePrefix("turn off").removePrefix("toggle").trim()
            )
            snap.find(t)?.let { if (!alreadyTapped(it.label())) return Action(Action.Kind.TAP, target = it.label()) }
            snap.find("settings")?.let {
                if (!alreadyOpened("Settings")) return Action(Action.Kind.OPEN_APP, target = "Settings")
            }
            return null
        }

        // --- bare label / question: "Timer", "where is the timer?" --------
        val bare = cleanTarget(g.removeSuffix("?").trim())
        val node = snap.find(bare)
        if (node != null) {
            val l = node.label().lowercase()
            val b = bare.lowercase()
            // A question only taps when the match is strong (the label really
            // is what was asked for); a one-word overlap ("ramen" vs
            // "Choose ramen") should be answered from the screen, not tapped.
            val strong = l == b || l.contains(b) || (l.length >= 2 && b.contains(l))
            val isQ = questionRe.containsMatchIn(g)
            return if (isQ && !(strong && (node.clickable || node.editable))) {
                Action(Action.Kind.DONE, answer = answerFromScreen(g, snap).ifBlank { "I can see: ${node.label()}" })
            } else if (alreadyTapped(node.label())) {
                Action(Action.Kind.DONE, answer = answerFromScreen(g, snap).ifBlank { "Done: tapped \"${node.label()}\"." })
            } else {
                Action(Action.Kind.TAP, target = node.label())
            }
        }

        // Question with no direct hit: gather keyword matches from screen.
        if (questionRe.containsMatchIn(g)) {
            val ans = answerFromScreen(g, snap)
            if (ans.isNotBlank()) return Action(Action.Kind.DONE, answer = ans)
        }
        return null
    }

    /**
     * Multi-step recipes for common tasks, driven by what is on screen
     * plus what already happened: e.g. "set a timer for 5 minutes" walks
     * Clock → Timer tab → duration → Start with zero model calls.
     */
    private fun recipeAction(lower: String, snap: ScreenSnapshot, history: List<Step>): Action? {
        fun tapped(label: String) = history.any {
            it.action.kind == Action.Kind.TAP && it.action.target.equals(label, true)
        }
        fun opened(app: String) = history.any {
            it.action.kind == Action.Kind.OPEN_APP && it.action.target.equals(app, true)
        }

        // 📸 take a photo / selfie: open Camera, then tap the shutter.
        if ((lower.contains("photo") || lower.contains("selfie") || lower.contains("picture")) &&
            (lower.contains("take") || lower.contains("snap") || lower.contains("selfie"))
        ) {
            // Strong match only: a loose word match would tap e.g. the
            // "Photos" app on the home screen instead of the shutter.
            val shutter = listOf("Take photo", "Shutter", "Capture").firstNotNullOfOrNull { cand ->
                val c = cand.lowercase()
                snap.nodes.firstOrNull { n ->
                    val l = n.label().lowercase(); val d = n.desc.lowercase()
                    l == c || l.contains(c) || d == c || d.contains(c)
                }
            }
            if (shutter != null) {
                return if (tapped(shutter.label()))
                    Action(Action.Kind.DONE, answer = "Photo taken 📸")
                else Action(Action.Kind.TAP, target = shutter.label())
            }
            if (!opened("Camera")) return Action(Action.Kind.OPEN_APP, target = "Camera")
            return null
        }

        // ⏱ "set a timer for 5 minutes" / "10 minute timer"
        val timerMatch =
            Regex("(\\d+)\\s*(minutes?|mins?|seconds?|secs?|hours?|hrs?)\\s+(?:timer|alarm)").find(lower)
                ?: Regex("timer\\s+(?:for\\s+)?(\\d+)\\s*(minutes?|mins?|seconds?|secs?|hours?|hrs?)").find(lower)
        if (timerMatch != null) {
            val amount = timerMatch.groupValues[1].toIntOrNull() ?: 0
            val unit = timerMatch.groupValues[2]
            val totalSec = when {
                unit.startsWith("h") -> amount * 3600
                unit.startsWith("s") -> amount
                else -> amount * 60
            }
            if (totalSec > 0) {
                val formatted = formatDuration(totalSec)
                if (history.any { it.action.kind == Action.Kind.TYPE && it.action.text == formatted }) {
                    val start = snap.find("Start") ?: return null
                    return if (tapped(start.label()))
                        Action(Action.Kind.DONE, answer = "Timer started ⏱")
                    else Action(Action.Kind.TAP, target = start.label())
                }
                val chip = snap.nodes.firstOrNull { n ->
                    val l = n.label().lowercase()
                    l == "$amount min" || l == "$amount minute" || l == "$amount minutes" || l == "$amount:00"
                }
                if (chip != null && !tapped(chip.label()))
                    return Action(Action.Kind.TAP, target = chip.label())
                val timerTab = snap.find("Timer")
                if (timerTab != null && !tapped(timerTab.label()))
                    return Action(Action.Kind.TAP, target = timerTab.label())
                if (snap.editableNodes().isNotEmpty())
                    return Action(Action.Kind.TYPE, text = formatted)
                if (!opened("Clock")) return Action(Action.Kind.OPEN_APP, target = "Clock")
                return null
            }
        }

        // 🔦 flashlight/torch: open Quick Settings, tap the tile.
        if ((lower.contains("flashlight") || lower.contains("torch")) &&
            (lower.contains("turn on") || lower.contains("switch on") || lower.contains("toggle") || lower.contains("open"))
        ) {
            val tile = snap.find("Flashlight") ?: snap.find("Torch")
            if (tile != null) {
                return if (tapped(tile.label()))
                    Action(Action.Kind.DONE, answer = "Flashlight toggled 🔦")
                else Action(Action.Kind.TAP, target = tile.label())
            }
            return Action(Action.Kind.EXPAND_QUICK_SETTINGS)
        }
        return null
    }

    private fun formatDuration(totalSec: Int): String {
        fun pad2(n: Int) = n.toString().padStart(2, '0')
        val h = totalSec / 3600
        val m = (totalSec % 3600) / 60
        val s = totalSec % 60
        return if (h > 0) "$h:${pad2(m)}:${pad2(s)}" else "${pad2(m)}:${pad2(s)}"
    }

    private fun cleanTarget(s: String): String =
        s.trim().removeSuffix(".").removeSuffix(" please").trim().trim('"', '\'').removePrefix("the ").trim()

    /** Best-effort offline answer: visible labels sharing words with the question. */
    fun answerFromScreen(question: String, snap: ScreenSnapshot): String {
        val stop = setOf(
            "what", "where", "when", "who", "why", "how", "which", "is", "are", "the", "a", "an",
            "in", "on", "of", "to", "do", "does", "can", "i", "me", "my", "please", "find", "show"
        )
        val words = question.lowercase().split(Regex("[^a-z0-9]+"))
            .filter { it.length > 2 && it !in stop }
        if (words.isEmpty()) return ""
        val hits = snap.nodes.map { it.label() }.filter { label ->
            val l = label.lowercase()
            l.isNotEmpty() && words.any { l.contains(it) }
        }.distinct().take(5)
        return if (hits.isEmpty()) "" else hits.joinToString(" · ")
    }

    /** Planner adapter so RulePlanner can sit in the planner chain. */
    val asPlanner: Planner = object : Planner {
        override fun decide(goal: String, snap: ScreenSnapshot, history: List<Step>): Action? =
            RulePlanner.decide(goal, snap, history)
        override val name: String = "rules (offline)"
    }
}

interface Planner {
    val name: String
    fun decide(goal: String, snap: ScreenSnapshot, history: List<Step>): Action?

    /**
     * Plan-protocol reply (v0.5): a short sequence of actions from one
     * decision, with the planner's stated expectation for after it runs.
     * Default: wrap the single [decide] action.
     */
    fun decidePlan(goal: String, snap: ScreenSnapshot, history: List<Step>): PlanReply =
        PlanReply(listOfNotNull(decide(goal, snap, history)))
}
