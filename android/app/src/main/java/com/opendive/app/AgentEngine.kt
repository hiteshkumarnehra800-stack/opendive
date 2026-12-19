package com.opendive.app

/** Everything the agent needs to look at the screen and act on it. */
interface ScreenDriver {
    fun snapshot(): ScreenSnapshot
    fun perform(action: Action): Boolean
    fun openApp(name: String): Boolean
}

data class AgentResult(
    val success: Boolean,
    val answer: String,
    val steps: List<Step>,
    val stoppedReason: String = ""
)

/**
 * The agent loop: look -> decide -> act -> verify, repeated.
 *
 * Planners are tried in order (rules first, then the small model).
 * A run ends when a planner says DONE/STOP, when the same screen repeats
 * with no progress three times, when the step budget is spent, or when
 * the user cancels (the red stop pearl, or saying "stop").
 */
class AgentEngine(
    private val driver: ScreenDriver,
    private val planners: List<Planner>,
    private val log: (String) -> Unit = {},
    private val sleepMs: (Long) -> Unit = { Thread.sleep(it) }
) {
    fun run(
        goal: String,
        maxSteps: Int = 12,
        isCancelled: () -> Boolean = { false }
    ): AgentResult {
        val history = mutableListOf<Step>()
        var stagnant = 0
        var lastSig: String? = null
        log("                                   Goal: $goal")

        for (step in 1..maxSteps) {
            if (isCancelled()) return AgentResult(false, "Stopped by you.", history, "cancelled")
            if (RulePlanner.isStopCommand(goal)) return AgentResult(false, "Stopped.", history, "stop-word")

            val snap = driver.snapshot()
            val sig = snap.signature()
            if (sig == lastSig) stagnant++ else stagnant = 0
            lastSig = sig
            if (stagnant >= 3) {
                log("Stopped: screen is not changing (tried $step steps).")
                return AgentResult(false, "I got stuck on this screen (${history.lastOrNull()?.action?.describe() ?: "?"}). Try rephrasing, or enable a bigger model.", history, "no-progress")
            }

            var action: Action? = null
            var plannerName = ""
            for (p in planners) {
                if (isCancelled()) return AgentResult(false, "Stopped by you.", history, "cancelled")
                val a = try { p.decide(goal, snap, history) } catch (e: Exception) {
                    log("${p.name}: ${e.message}"); null
                }
                if (a != null && a.kind != Action.Kind.NONE) { action = a; plannerName = p.name; break }
            }
            if (action == null) {
                // Rules-only run whose last action visibly changed the screen
                // (e.g. a single "tap Timer"): the job is done, even though
                // no planner has a next verb for it.
                val last = history.lastOrNull()
                if (last != null && stagnant == 0 && last.action.kind !in setOf(Action.Kind.WAIT, Action.Kind.NONE)) {
                    log("No next step needed — last action changed the screen.")
                    return AgentResult(true, "Done: ${last.action.describe()}.", history)
                }
                log("No planner could decide step $step. Stopping.")
                return AgentResult(false, "I don't know how to do that step yet. Try a simpler command like \"open Clock\", or connect a model in Settings.", history, "no-decision")
            }

            // Safety: never tap payment / money-moving controls automatically.
            if (action.kind == Action.Kind.TAP) {
                val t = action.target.lowercase()
                val risky = listOf("buy now", "purchase", "subscribe", "transfer", "send money", "checkout", "check out", " pay ")
                if (risky.any { t.contains(it) } || t == "pay" || t.startsWith("pay ")) {
                    val msg = "I won't tap \"${action.target}\" automatically — payment controls need your own hand."
                    log("Safety stop: $msg")
                    return AgentResult(false, msg, history, "safety")
                }
            }

            log("[$step] ($plannerName) ${action.describe()}")
            history.add(Step(action, snap.packageName, sig))

            when (action.kind) {
                Action.Kind.DONE -> return AgentResult(true, action.answer.ifBlank { "Done." }, history)
                Action.Kind.STOP -> return AgentResult(false, action.reason.ifBlank { "Stopped." }, history, "model-stop")
                Action.Kind.OPEN_APP -> {
                    if (!driver.openApp(action.target)) {
                        log("Could not open app matching \"${action.target}\".")
                        return AgentResult(false, "No app found matching \"${action.target}\".", history, "app-not-found")
                    }
                    sleepMs(900)
                }
                Action.Kind.WAIT -> sleepMs(action.ms)
                else -> {
                    val ok = driver.perform(action)
                    if (!ok) log("  -> executor could not do: ${action.describe()}")
                    sleepMs(if (action.kind == Action.Kind.TYPE_AND_SEARCH) 1100 else 650)
                }
            }
        }
        return AgentResult(false, "Stopped after $maxSteps steps without finishing. Try a shorter command.", history, "max-steps")
    }
}
