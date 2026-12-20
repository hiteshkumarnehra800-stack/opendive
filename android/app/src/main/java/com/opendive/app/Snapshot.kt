package com.opendive.app

/**
 * Pure-Kotlin representation of what is currently visible on the phone screen.
 *
 * The Android accessibility service builds a [ScreenSnapshot] from
 * `AccessibilityNodeInfo`s; the planners (rule based and model based) only
 * ever see this data class, which keeps them unit-testable on a plain JVM.
 */
data class UiNode(
    val text: String = "",
    val desc: String = "",
    val className: String = "",
    val packageName: String = "",
    val x: Int = 0,          // centre x, px
    val y: Int = 0,          // centre y, px
    val width: Int = 0,
    val height: Int = 0,
    val clickable: Boolean = false,
    val editable: Boolean = false,
    val scrollable: Boolean = false,
    val enabled: Boolean = true,
    val focused: Boolean = false
) {
    /** Best human label for this node (visible text, else content-description). */
    fun label(): String = text.ifBlank { desc }.trim()

    val area: Int get() = maxOf(1, width) * maxOf(1, height)

    fun isSearchBox(): Boolean {
        if (!editable) return false
        val hay = "${label()} $className".lowercase()
        return hay.contains("search") || className.endsWith("EditText") || className.contains("Search")
    }
}

data class ScreenSnapshot(
    val packageName: String = "",
    val windowTitle: String = "",
    val screenWidth: Int = 1080,
    val screenHeight: Int = 1920,
    val nodes: List<UiNode> = emptyList(),
    /** Optional Base64 JPEG screenshot (vision models only; empty = text-only). */
    val imageBase64: String = ""
) {
    val hasImage: Boolean get() = imageBase64.isNotBlank()
    /** Signature used for no-progress / loop detection. */
    fun signature(): String {
        val labels = nodes.map { it.label() }.filter { it.isNotEmpty() }.take(25)
        return packageName + "|" + labels.joinToString(",")
    }

    /** All nodes that can receive typed text, search boxes first. */
    fun editableNodes(): List<UiNode> =
        nodes.filter { it.editable && it.enabled }
            .sortedWith(compareByDescending<UiNode> { it.isSearchBox() }.thenBy { it.y })

    fun focusedEditable(): UiNode? = nodes.firstOrNull { it.editable && it.focused }
        ?: editableNodes().firstOrNull()

    /** Lenient visibility check (plan-expectation verification, wait_for). */
    fun containsLabel(text: String): Boolean {
        val q = text.trim().lowercase()
        if (q.isEmpty()) return true
        return nodes.any { n ->
            n.label().lowercase().contains(q) || n.className.lowercase().contains(q)
        }
    }

    /**
     * Fuzzy-find the best node for [query].
     *
     * Scoring: exact label (100) > case-insensitive equals (90) > label
     * starts-with (70) > label contains (60) > all query words present (45)
     * > some word present (20). Clickable/editable nodes get a bonus,
     * huge full-screen containers a penalty. Disabled nodes never match.
     */
    fun find(query: String): UiNode? {
        val q = query.trim().lowercase()
        if (q.isEmpty()) return null
        val words = q.split(Regex("\\s+")).filter { it.length > 1 }
        var best: UiNode? = null
        var bestScore = 0
        for (n in nodes) {
            if (!n.enabled) continue
            val label = n.label().lowercase()
            if (label.isEmpty() && !n.clickable && !n.editable) continue
            var score = 0
            when {
                label == q -> score = 100
                label == query.trim() -> score = 110
                label.startsWith(q) -> score = 70
                label.contains(q) -> score = 60
                words.isNotEmpty() && words.all { label.contains(it) } -> score = 45
                words.isNotEmpty() && words.any { label.contains(it) } -> score = 20
            }
            if (score == 0) continue
            if (n.clickable) score += 8
            if (n.editable) score += 4
            // Prefer reasonably-sized targets over giant background containers.
            val screenArea = maxOf(1, screenWidth) * maxOf(1, screenHeight)
            if (n.area > screenArea / 2) score -= 15
            if (score > bestScore) {
                bestScore = score
                best = n
            }
        }
        return best
    }

    /**
     * Compact text rendering sent to a model — the PRIMARY signal.
     * Skydive-style agents run on this text tree alone (no screenshots);
     * an attached image is only an optional extra for vision models.
     *
     * v0.7 prioritisation: when nodes exceed the token budget, editable
     * and clickable controls win the slots — but the survivors are always
     * displayed in ORIGINAL index order, so index grounding stays exact.
     */
    fun toPromptText(maxNodes: Int = 60): String {
        fun rank(n: UiNode): Int =
            (if (n.editable) 4 else 0) + (if (n.clickable) 2 else 0) + (if (n.label().isNotBlank()) 1 else 0)
        val interesting = nodes.indices.filter { rank(nodes[it]) > 0 }
        val shownIdx = interesting
            .sortedByDescending { rank(nodes[it]) } // stable: ties keep index order
            .take(maxNodes)
            .sorted()
        val sb = StringBuilder()
        sb.append("app=").append(packageName.ifBlank { "?" })
        if (windowTitle.isNotBlank()) sb.append(" title=\"").append(windowTitle).append('"')
        sb.append(" screen=").append(screenWidth).append('x').append(screenHeight).append('\n')
        for (i in shownIdx) {
            val n = nodes[i]
            val label = n.label().replace('\n', ' ').take(60)
            sb.append(i).append(": \"").append(label).append('"')
            val cls = n.className.substringAfterLast('.')
            if (cls.isNotBlank()) sb.append(" [").append(cls).append(']')
            if (n.clickable) sb.append(" tap")
            if (n.editable) sb.append(" type")
            if (n.scrollable) sb.append(" scroll")
            if (n.focused) sb.append(" *focused")
            sb.append(" @(").append(n.x).append(',').append(n.y).append(")\n")
        }
        if (interesting.size > maxNodes) {
            sb.append("... ").append(interesting.size - maxNodes).append(" more interactive nodes\n")
        } else if (nodes.size > shownIdx.size) {
            sb.append("(+").append(nodes.size - shownIdx.size).append(" decorative nodes omitted)\n")
        }
        if (hasImage) sb.append("[screenshot attached as an optional extra — the numbered text above is the primary signal]\n")
        return sb.toString()
    }
    }
}
