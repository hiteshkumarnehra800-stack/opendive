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
 * The agent loop: look -> plan -> act -> verify, repeated.
 *
 * v0.5 upgrades over the classic one-action-per-turn loop:
 *  - **Plan replies**: a planner may return a short *sequence* of actions
 *    (plus a stated `expect` label) executed from one model round-trip.
 *  - **Self-verification**: after a plan, the engine checks the expected
 *    label is actually visible; misses are written into the step notes
 *    (screen memory) so the next plan doesn't repeat them.
 *  - **Back-out**: if a plan missed its expectation *and* the screen did
 *    not change at all — or the screen stagnates — the agent presses BACK
 *    (max twice per run) and replans from the previous screen instead of
 *    blindly failing.
 *  - **wait_for**: poll until a label appears (slow screens, loaders).
 *
 * Planners are tried in order (rules first, then the small model). A run
 * ends on DONE/STOP, no-progress, the action budget, or user cancel.
 */
class AgentEngine(
    private val driver: ScreenDriver,
    private val planners: List<Planner>,
    private val log: (String) -> Unit = {},
    private val sleepMs: (Long) -> Unit = { Thread.sleep(it) },
    /** Screen-settle polling (adaptive, replaces fixed post-action sleeps). */
    private val pollMs: Long = 40,
    private val stableMs: Long = 110,
    private val noChangeMs: Long = 220,
    private val maxWaitMs: Long = 1200,
    private val openMaxWaitMs: Long = 2500
) {
    fun run(
        goal: String,
        maxSteps: Int = 12,
        /**
         * Seed memory from an interrupted previous task (v0.7 mid-task
         * redirect): planners see these steps/notes, but they don't eat
         * into this run's action budget.
         */
        initialHistory: List<Step> = emptyList(),
        /** Pause (v1.0): engine waits at checkpoints while true. */
        isPaused: () -> Boolean = { false },
        // NOTE: isCancelled stays LAST so trailing-lambda call sites
        // (engine.run(goal, maxSteps) { ... }) keep binding to it.
        isCancelled: () -> Boolean = { false }
    ): AgentResult {
        val history = initialHistory.toMutableList()
        var stagnant = 0
        var lastSig: String? = null
        var backOuts = 0
        var actionsDone = 0
        log("                                   Goal: $goal")

        /** Press BACK as an undo, record it in memory, settle. Max 2/run. */
        fun backedOut(reason: String, fromSig: String) {
            backOuts++
            log("  ↩ backing out ($reason)")
            try { driver.perform(Action(Action.Kind.BACK)) } catch (e: Exception) { /* settle anyway */ }
            history.add(Step(Action(Action.Kind.BACK), "", fromSig, "backed out: $reason"))
            actionsDone++
            awaitSettled(fromSig, maxWaitMs, isCancelled)
            stagnant = 0
            lastSig = null
        }

        fun cancelledResult() = AgentResult(false, "Stopped by you.", history, "cancelled")

        var pauseAnnounced = false
        fun awaitResume() {
            while (!isCancelled() && isPaused()) {
                if (!pauseAnnounced) {
                    log("⏸ Paused — tap ▶ Resume on the pearl panel to continue.")
                    pauseAnnounced = true
                }
                sleepMs(100)
            }
            pauseAnnounced = false
        }

        while (actionsDone < maxSteps) {
            if (isCancelled()) return cancelledResult()
            awaitResume()
            if (isCancelled()) return cancelledResult()
            if (RulePlanner.isStopCommand(goal)) return AgentResult(false, "Stopped.", history, "stop-word")

            val snap = driver.snapshot()
            val sig = snap.signature()
            if (sig == lastSig) stagnant++ else stagnant = 0
            lastSig = sig

            if (stagnant >= 2 && backOuts < 2) {
                backedOut("screen unchanged after ${history.lastOrNull()?.action?.describe() ?: "?"}", sig)
                continue
            }
            if (stagnant >= 3) {
                log("Stopped: screen is not changing (tried $actionsDone actions, $backOuts back-outs).")
                return AgentResult(false, "I got stuck on this screen (${history.lastOrNull()?.action?.describe() ?: "?"}). Try rephrasing, or enable a bigger model.", history, "no-progress")
            }

            var reply: PlanReply? = null
            var plannerName = ""
            for (p in planners) {
                if (isCancelled()) return cancelledResult()
                val r = try { p.decidePlan(goal, snap, history) } catch (e: Exception) {
                    log("${p.name}: ${e.message}"); PlanReply()
                }
                if (!r.isEmpty) { reply = r; plannerName = p.name; break }
            }
            if (reply == null) {
                // Rules-only run whose last action visibly changed the screen
                // (e.g. a single "tap Timer"): the job is done, even though
                // no planner has a next verb for it.
                val last = history.lastOrNull()
                if (last != null && stagnant == 0 && last.action.kind !in setOf(Action.Kind.WAIT, Action.Kind.NONE)) {
                    log("No next step needed — last action changed the screen.")
                    return AgentResult(true, "Done: ${last.action.describe()}.", history)
                }
                log("No planner could decide a step. Stopping.")
                return AgentResult(false, "I don't know how to do that step yet. Try a simpler command like \"open Clock\", or connect a model in Settings.", history, "no-decision")
            }

            // Execute the plan's actions back-to-back (one model round-trip).
            var firstInPlan = true
            for (act in reply.actions) {
                if (actionsDone >= maxSteps) break
                if (isCancelled()) return cancelledResult()
                awaitResume()
                if (isCancelled()) return cancelledResult()

                // Safety: never tap payment / money-moving controls automatically.
                if (act.kind == Action.Kind.TAP || act.kind == Action.Kind.LONG_PRESS) {
                    val t = act.target.lowercase()
                    val risky = listOf("buy now", "purchase", "subscribe", "transfer", "send money", "checkout", "check out", " pay ")
                    if (risky.any { t.contains(it) } || t == "pay" || t.startsWith("pay ")) {
                        val msg = "I won't tap \"${act.target}\" automatically — payment controls need your own hand."
                        log("Safety stop: $msg")
                        return AgentResult(false, msg, history, "safety")
                    }
                }

                actionsDone++
                log("[$actionsDone] ($plannerName) ${act.describe()}")
                val note = if (firstInPlan && reply.think.isNotBlank()) reply.think else ""
                firstInPlan = false
                history.add(Step(act, snap.packageName, sig, note))

                when (act.kind) {
                    Action.Kind.DONE -> return AgentResult(true, act.answer.ifBlank { "Done." }, history)
                    Action.Kind.STOP -> return AgentResult(false, act.reason.ifBlank { "Stopped." }, history, "model-stop")
                    Action.Kind.OPEN_APP -> {
                        if (!driver.openApp(act.target)) {
                            log("Could not open app matching \"${act.target}\".")
                            return AgentResult(false, "No app found matching \"${act.target}\".", history, "app-not-found")
                        }
                        awaitSettled(sig, openMaxWaitMs, isCancelled)
                    }
                    Action.Kind.WAIT -> {
                        sleepMs(act.ms)
                        awaitSettled(sig, maxWaitMs, isCancelled)
                    }
                    Action.Kind.WAIT_FOR -> {
                        val ok = pollWaitFor(act, isCancelled)
                        log(if (ok) "  ✓ wait_for satisfied: \"${act.target}\"" else "  … wait_for timed out: \"${act.target}\" (continuing)")
                    }
                    else -> {
                        val ok = driver.perform(act)
                        if (!ok) log("  -> executor could not do: ${act.describe()}")
                        val cap = if (act.kind == Action.Kind.TYPE_AND_SEARCH) openMaxWaitMs else maxWaitMs
                        awaitSettled(sig, cap, isCancelled)
                    }
                }
            }

            // Self-verification: did the expected label actually appear?
            if (reply.expect.isNotBlank() && actionsDone < maxSteps && !isCancelled()) {
                val after = try { driver.snapshot() } catch (e: Exception) { null }
                if (after != null) {
                    if (after.containsLabel(reply.expect)) {
                        log("  ✓ expect \"${reply.expect}\" visible")
                    } else {
                        val msg = "expected '${reply.expect}' — not seen"
                        val li = history.lastIndex
                        if (li >= 0) {
                            val old = history[li]
                            history[li] = old.copy(note = listOf(old.note, msg).filter { it.isNotBlank() }.joinToString("; "))
                        }
                        log("  ⚠ $msg")
                        // Plan clearly missed (nothing changed): undo one screen.
                        if (after.signature() == sig && backOuts < 2) backedOut(msg, sig)
                    }
                }
            }
        }
        return AgentResult(false, "Stopped after $maxSteps actions without finishing. Try a shorter command.", history, "max-steps")
    }

    /** Poll (logical time) until [action]'s label is visible or timeout. */
    private fun pollWaitFor(action: Action, isCancelled: () -> Boolean): Boolean {
        if (action.target.isBlank()) return false
        val timeoutMs = if (action.ms > 0) action.ms else 3000L
        var waited = 0L
        while (waited < timeoutMs) {
            if (isCancelled()) return false
            val s = try { driver.snapshot() } catch (e: Exception) { return false }
            if (s.containsLabel(action.target)) return true
            sleepMs(pollMs)
            waited += pollMs
        }
        return try { driver.snapshot().containsLabel(action.target) } catch (e: Exception) { false }
    }

    /**
     * Adaptive settle-wait (the zero-wait core): poll the screen signature
     * every [pollMs] and return as soon as it has *changed and stabilised*
     * ([stableMs]), or nothing changed for [noChangeMs] (action had no
     * visible effect — no point idling longer), up to [maxWait] overall.
     * Typical changed screen: ~150-200ms instead of a fixed 650ms sleep.
     * Logical time (accumulated poll intervals) is used so tests with a
     * no-op sleep stay deterministic.
     */
    private fun awaitSettled(prevSig: String, maxWait: Long, isCancelled: () -> Boolean) {
        var waited = 0L
        var stableFor = 0L
        var changed = false
        var sigNow = prevSig
        val cap = minOf(maxWait, maxWaitMs.coerceAtLeast(maxWait)) // honour caller's cap
        // v0.6 check-first polling: the screen may already have changed by
        // the time perform() returns — credit that instead of sleeping first.
        while (true) {
            if (isCancelled()) return
            val sig = try { driver.snapshot().signature() } catch (e: Exception) { return }
            if (sig != sigNow) {
                changed = true
                sigNow = sig
                stableFor = 0
            } else if (changed) {
                stableFor += pollMs
            }
            if (changed && stableFor >= stableMs) return
            if (!changed && waited >= noChangeMs.coerceAtMost(cap)) return
            if (waited >= cap) return
            sleepMs(pollMs)
            waited += pollMs
        }
    }
}
