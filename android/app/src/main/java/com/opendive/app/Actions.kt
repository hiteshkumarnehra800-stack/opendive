package com.opendive.app

/**
 * The small action vocabulary shared by the rule planner, the model
 * planner and the Android executor. A model only ever needs to emit one
 * of these JSON objects, e.g. `{"action":"tap","target":"Timer"}`.
 */
data class Action(
    val kind: Kind,
    /** Label to tap / app name to open / text to type, depending on kind. */
    val target: String = "",
    /** Text to type (for type / type_and_search). */
    val text: String = "",
    val x: Int = 0,
    val y: Int = 0,
    val ms: Long = 700,
    val direction: String = "down",
    val answer: String = "",
    val reason: String = "",
    /** Node-index grounding (v0.5): tap the Nth node of the prompt snapshot. */
    val index: Int = -1
) {
    enum class Kind {
        TAP, TAP_XY, TYPE, TYPE_AND_SEARCH, OPEN_APP,
        SCROLL, SWIPE, BACK, HOME, WAIT, WAIT_FOR, LONG_PRESS,
        EXPAND_QUICK_SETTINGS, DONE, STOP, NONE
    }

    fun describe(): String = when (kind) {
        Kind.TAP -> "tap \"$target\""
        Kind.TAP_XY -> "tap ($x,$y)"
        Kind.TYPE -> "type \"$text\""
        Kind.TYPE_AND_SEARCH -> "search \"$text\""
        Kind.OPEN_APP -> "open app \"$target\""
        Kind.SCROLL -> "scroll $direction"
        Kind.SWIPE -> "swipe $direction"
        Kind.BACK -> "back"
        Kind.HOME -> "home"
        Kind.WAIT -> "wait ${ms}ms"
        Kind.WAIT_FOR -> "wait for \"$target\""
        Kind.LONG_PRESS -> "long-press \"$target\""
        Kind.EXPAND_QUICK_SETTINGS -> "open quick settings"
        Kind.DONE -> "done: $answer"
        Kind.STOP -> "stop: $reason"
        Kind.NONE -> "nothing"
    }

    fun signature(): String = "$kind|$target|$text|$x,$y"
}

/** One executed step, kept so planners can avoid repeating themselves. */
data class Step(
    val action: Action,
    val screenPackage: String,
    val screenSignature: String,
    val note: String = ""
)

/**
 * Very small JSON-object parser for flat `{"k":"v","n":123}` payloads —
 * exactly what a small model is asked to return. No external dependency,
 * works on a plain JVM for unit tests. Returns null on malformed input.
 */
object MiniJson {
    fun parseFlatObject(src: String): Map<String, Any>? {
        val s = extractObject(src) ?: return null
        val out = LinkedHashMap<String, Any>()
        var i = 0
        fun skipWs() { while (i < s.length && s[i].isWhitespace()) i++ }
        fun parseString(): String? {
            if (i >= s.length || s[i] != '"') return null
            i++
            val sb = StringBuilder()
            while (i < s.length) {
                val c = s[i++]
                when (c) {
                    '"' -> return sb.toString()
                    '\\' -> {
                        if (i >= s.length) return null
                        when (val e = s[i++]) {
                            'n' -> sb.append('\n')
                            't' -> sb.append('\t')
                            'r' -> sb.append('\r')
                            'u' -> {
                                if (i + 4 > s.length) return null
                                val hex = s.substring(i, i + 4); i += 4
                                sb.append(hex.toIntOrNull(16)?.toChar() ?: '?')
                            }
                            else -> sb.append(e)
                        }
                    }
                    else -> sb.append(c)
                }
            }
            return null
        }
        skipWs()
        if (i >= s.length || s[i] != '{') return null
        i++
        while (true) {
            skipWs()
            if (i < s.length && s[i] == '}') { i++; break }
            val key = parseString() ?: return null
            skipWs()
            if (i >= s.length || s[i] != ':') return null
            i++; skipWs()
            if (i >= s.length) return null
            val value: Any = when (s[i]) {
                '"' -> parseString() ?: return null
                't' -> { if (!s.startsWith("true", i)) return null; i += 4; true }
                'f' -> { if (!s.startsWith("false", i)) return null; i += 5; false }
                'n' -> { if (!s.startsWith("null", i)) return null; i += 4; "" }
                else -> {
                    val start = i
                    while (i < s.length && (s[i].isDigit() || s[i] in "-+.eE")) i++
                    if (start == i) return null
                    s.substring(start, i).toDoubleOrNull() ?: return null
                }
            }
            out[key] = value
            skipWs()
            if (i < s.length && s[i] == ',') { i++; continue }
            if (i < s.length && s[i] == '}') { i++; break }
            return null
        }
        return out
    }

    /** Extract the first balanced `{...}` block, ignoring ``` fences. */
    fun extractObject(src: String): String? {
        val start = src.indexOf('{')
        if (start < 0) return null
        var depth = 0
        var inStr = false
        var esc = false
        for (idx in start until src.length) {
            val c = src[idx]
            if (inStr) {
                if (esc) esc = false
                else if (c == '\\') esc = true
                else if (c == '"') inStr = false
                continue
            }
            when (c) {
                '"' -> inStr = true
                '{' -> depth++
                '}' -> { depth--; if (depth == 0) return src.substring(start, idx + 1) }
            }
        }
        return null
    }
}

/** Parse a model's raw reply into an [Action]; null if it is not valid. */
object ActionParser {
    fun parse(raw: String): Action? {
        val m = MiniJson.parseFlatObject(raw) ?: return null
        fun str(key: String) = (m[key] as? String) ?: ""
        fun num(key: String) = ((m[key] as? Number)?.toInt()) ?: 0
        val kindRaw = str("action").lowercase().trim()
        return when (kindRaw) {
            "tap", "click", "press", "select" -> {
                val t = str("target").ifBlank { str("text") }
                val idx = if (m.containsKey("index")) num("index") else -1
                if (t.isNotBlank()) Action(Action.Kind.TAP, target = t, index = idx)
                else if (idx >= 0) Action(Action.Kind.TAP, index = idx) // resolved against the snapshot by the planner
                else if (num("x") == 0 && num("y") == 0) null
                else Action(Action.Kind.TAP_XY, x = num("x"), y = num("y"))
            }
            "long_press", "longpress", "hold" -> {
                val t = str("target").ifBlank { str("text") }
                val idx = if (m.containsKey("index")) num("index") else -1
                if (t.isNotBlank() || idx >= 0) Action(Action.Kind.LONG_PRESS, target = t, index = idx)
                else Action(Action.Kind.LONG_PRESS, x = num("x"), y = num("y"))
            }
            "tap_xy", "tap_at" -> Action(Action.Kind.TAP_XY, x = num("x"), y = num("y"))
            "type", "type_text", "set_text" ->
                Action(Action.Kind.TYPE, text = str("text").ifBlank { str("target") })
            "type_and_search", "search", "search_and_tap" ->
                Action(Action.Kind.TYPE_AND_SEARCH, text = str("text").ifBlank { str("target") })
            "open_app", "open", "launch" ->
                Action(Action.Kind.OPEN_APP, target = str("app").ifBlank { str("target").ifBlank { str("text") } })
            "scroll" -> Action(Action.Kind.SCROLL, direction = str("direction").ifBlank { "down" })
            "swipe" -> Action(Action.Kind.SWIPE, direction = str("direction").ifBlank { "down" })
            "back" -> Action(Action.Kind.BACK)
            "home" -> Action(Action.Kind.HOME)
            "wait" -> Action(Action.Kind.WAIT, ms = num("ms").toLong().coerceIn(100, 5000).let { if (it == 0L) 800 else it })
            "wait_for", "wait_until", "wait_for_text" ->
                Action(Action.Kind.WAIT_FOR, target = str("text").ifBlank { str("target") },
                    ms = num("ms").toLong().coerceIn(0, 10000))
            "expand_quick_settings", "quick_settings", "open_quick_settings" -> Action(Action.Kind.EXPAND_QUICK_SETTINGS)
            "done", "answer", "finish" -> Action(Action.Kind.DONE, answer = str("answer").ifBlank { str("text").ifBlank { str("target") } })
            "stop", "give_up", "cannot" -> Action(Action.Kind.STOP, reason = str("reason").ifBlank { str("answer").ifBlank { "model stopped" } })
            else -> null
        }
    }

    /**
     * Parse a plan reply: `{"think": "...", "expect": "...", "actions": [{...}, ...]}`.
     * Falls back to a single flat action object (pre-v0.5 format), still
     * harvesting think/expect when present. At most 6 actions per plan.
     */
    fun parsePlan(raw: String): PlanReply {
        val think = extractStringField(raw, "think")
        val expect = extractStringField(raw, "expect")
        val arrStart = raw.indexOf("\"actions\"")
        if (arrStart >= 0) {
            val bracket = raw.indexOf('[', arrStart)
            if (bracket >= 0) {
                val actions = mutableListOf<Action>()
                var i = bracket + 1
                while (i < raw.length && actions.size < 6) {
                    val objStart = raw.indexOf('{', i)
                    if (objStart < 0) break
                    val obj = MiniJson.extractObject(raw.substring(objStart)) ?: break
                    parse(obj)?.let { actions.add(it) }
                    i = objStart + obj.length
                    val close = raw.indexOf(']', i)
                    val nextObj = raw.indexOf('{', i)
                    if (close >= 0 && (nextObj < 0 || close < nextObj)) break
                }
                if (actions.isNotEmpty()) return PlanReply(actions, think, expect)
            }
        }
        val single = parse(raw) ?: return PlanReply(emptyList(), think, expect)
        return PlanReply(listOf(single), think, expect)
    }

    /** Extract a `"field": "value"` string from raw JSON-ish text (escape-aware). */
    private fun extractStringField(src: String, field: String): String {
        val key = "\"" + field + "\""
        val k = src.indexOf(key)
        if (k < 0) return ""
        val colon = src.indexOf(':', k + key.length)
        if (colon < 0) return ""
        var i = colon + 1
        while (i < src.length && src[i].isWhitespace()) i++
        if (i >= src.length || src[i] != '"') return ""
        i++
        val sb = StringBuilder()
        while (i < src.length) {
            when (val c = src[i++]) {
                '"' -> return sb.toString().trim()
                '\\' -> if (i < src.length) {
                    sb.append(when (val e = src[i++]) {
                        'n' -> '\n'; 't' -> '\t'; 'r' -> '\r'; else -> e
                    })
                }
                else -> sb.append(c)
            }
        }
        return ""
    }
}

/**
 * A model's full reply (v0.5 plan protocol): a short *sequence* of actions
 * executed from one round-trip, the model's one-line reasoning, and the
 * label it expects to see afterwards — the engine verifies that expectation
 * and backs out if the plan clearly missed. Single-action legacy replies
 * parse into a one-element plan.
 */
data class PlanReply(
    val actions: List<Action> = emptyList(),
    val think: String = "",
    val expect: String = ""
) {
    val isEmpty: Boolean get() = actions.isEmpty()
}
