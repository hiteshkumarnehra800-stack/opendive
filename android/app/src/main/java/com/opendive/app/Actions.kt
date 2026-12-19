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
    val reason: String = ""
) {
    enum class Kind {
        TAP, TAP_XY, TYPE, TYPE_AND_SEARCH, OPEN_APP,
        SCROLL, SWIPE, BACK, HOME, WAIT, EXPAND_QUICK_SETTINGS, DONE, STOP, NONE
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
                if (t.isBlank() && num("x") == 0 && num("y") == 0) null
                else if (t.isNotBlank()) Action(Action.Kind.TAP, target = t)
                else Action(Action.Kind.TAP_XY, x = num("x"), y = num("y"))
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
            "expand_quick_settings", "quick_settings", "open_quick_settings" -> Action(Action.Kind.EXPAND_QUICK_SETTINGS)
            "done", "answer", "finish" -> Action(Action.Kind.DONE, answer = str("answer").ifBlank { str("text").ifBlank { str("target") } })
            "stop", "give_up", "cannot" -> Action(Action.Kind.STOP, reason = str("reason").ifBlank { str("answer").ifBlank { "model stopped" } })
            else -> null
        }
    }
}
