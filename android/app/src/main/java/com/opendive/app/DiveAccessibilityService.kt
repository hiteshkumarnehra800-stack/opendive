package com.opendive.app

import android.accessibilityservice.AccessibilityService
import android.accessibilityservice.GestureDescription
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.Path
import android.graphics.Rect
import android.os.Build
import android.os.Bundle
import android.util.Base64
import java.io.ByteArrayOutputStream
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicReference
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityNodeInfo

/**
 * The "eyes and hands" of OpenDive.
 *
 * Eyes: builds a [ScreenSnapshot] from the live accessibility tree —
 * labels, coordinates, clickable/editable flags. No screenshots leave
 * the device; the tree is the same source fast local agents use.
 *
 * Hands: taps (node click, falling back to a real gesture at the node's
 * centre), typing (set-text, clipboard-paste fallback), scroll/swipe
 * gestures, global back/home, and app launching via package intent.
 */
class DiveAccessibilityService : AccessibilityService(), ScreenDriver {

    override fun onAccessibilityEvent(event: AccessibilityEvent?) {
        // Snapshot is taken on demand each step; nothing to do here.
    }

    override fun onInterrupt() {}

    override fun onServiceConnected() {
        instance = this
        super.onServiceConnected()
    }

    override fun onUnbind(intent: Intent?): Boolean {
        if (instance === this) instance = null
        return super.onUnbind(intent)
    }

    // ------------------------------------------------------------------ eyes

    /** Live nodes paired with their plain-data snapshot, in tree order. */
    private fun collectLive(): Pair<ScreenSnapshot, List<Pair<UiNode, AccessibilityNodeInfo>>> {
        val root = rootInActiveWindow ?: return ScreenSnapshot() to emptyList()
        val metrics = resources.displayMetrics
        val sw = metrics.widthPixels
        val sh = metrics.heightPixels
        val pairs = mutableListOf<Pair<UiNode, AccessibilityNodeInfo>>()
        var budget = 160

        fun walk(node: AccessibilityNodeInfo?, depth: Int) {
            if (node == null || budget-- <= 0 || depth > 40) return
            val bounds = Rect().also { node.getBoundsInScreen(it) }
            val onScreen = bounds.width() > 0 && bounds.height() > 0 &&
                bounds.left < sw && bounds.right > 0 && bounds.top < sh && bounds.bottom > 0
            val label = (node.text?.toString() ?: "").ifBlank { node.contentDescription?.toString() ?: "" }
            val interesting = label.isNotBlank() || node.isClickable || node.isEditable || node.isScrollable
            if (onScreen && interesting) {
                pairs.add(
                    UiNode(
                        text = node.text?.toString() ?: "",
                        desc = node.contentDescription?.toString() ?: "",
                        className = node.className?.toString() ?: "",
                        packageName = node.packageName?.toString() ?: "",
                        x = bounds.centerX(), y = bounds.centerY(),
                        width = bounds.width(), height = bounds.height(),
                        clickable = node.isClickable,
                        editable = node.isEditable,
                        scrollable = node.isScrollable,
                        enabled = node.isEnabled,
                        focused = node.isFocused
                    ) to node
                )
            }
            for (i in 0 until node.childCount) walk(node.getChild(i), depth + 1)
        }
        walk(root, 0)
        val snap = ScreenSnapshot(
            packageName = root.packageName?.toString() ?: "",
            windowTitle = "",
            screenWidth = sw, screenHeight = sh,
            nodes = pairs.map { it.first }
        )
        return snap to pairs
    }

    override fun snapshot(): ScreenSnapshot {
        val snap = collectLive().first
        if (!Settings(this).attachScreenshot) return snap
        val jpeg = captureScreenshotJpegBase64() ?: return snap
        return snap.copy(imageBase64 = jpeg)
    }

    /**
     * Best-effort screenshot (Android 11+) downscaled to 720px wide JPEG
     * Base64 for vision-capable models. Returns null on any failure —
     * the text tree snapshot still drives the agent without it.
     */
    private fun captureScreenshotJpegBase64(): String? {
        if (Build.VERSION.SDK_INT < 30) return null
        val latch = CountDownLatch(1)
        val ref = AtomicReference<String?>()
        try {
            val executor = if (Build.VERSION.SDK_INT >= 28) mainExecutor
                           else Executors.newSingleThreadExecutor()
            takeScreenshot(android.view.Display.DEFAULT_DISPLAY, executor,
                object : AccessibilityService.TakeScreenshotCallback {
                    override fun onSuccess(result: AccessibilityService.ScreenshotResult) {
                        try {
                            val buffer = result.hardwareBuffer
                            val bmp = Bitmap.wrapHardwareBuffer(buffer, result.colorSpace)
                            buffer.close()
                            if (bmp != null) {
                                val scaled = if (bmp.width > 720)
                                    Bitmap.createScaledBitmap(bmp, 720,
                                        (bmp.height * 720 / bmp.width).coerceAtLeast(1), true)
                                else bmp
                                val out = ByteArrayOutputStream()
                                if (scaled.compress(Bitmap.CompressFormat.JPEG, 70, out)) {
                                    ref.set(Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP))
                                }
                                if (scaled !== bmp) scaled.recycle()
                                bmp.recycle()
                            }
                        } catch (e: Exception) { /* fall through: text-only snapshot */ }
                        latch.countDown()
                    }

                    override fun onFailure(errorCode: Int) {
                        latch.countDown()
                    }
                })
        } catch (e: Exception) {
            return null
        }
        latch.await(1500, TimeUnit.MILLISECONDS)
        return ref.get()
    }

    // --------------------------------------------------------------- actions

    /**
     * Glide the pearl to (x,y) and block until it actually arrives
     * (v0.6: replaces fixed 110ms sleeps — taps now land exactly as the
     * cursor settles, and short hops don't wait for long glides).
     * No overlay -> no wait at all. Timeout is only a safety net.
     */
    private fun pearlTo(x: Int, y: Int) {
        if (AgentBus.cursorListener == null) return
        val latch = CountDownLatch(1)
        AgentBus.cursorArrivedListener = { latch.countDown() }
        AgentBus.moveCursor(x, y)
        latch.await(280, TimeUnit.MILLISECONDS)
        AgentBus.cursorArrivedListener = null
    }

    override fun perform(action: Action): Boolean = when (action.kind) {
        Action.Kind.TAP -> {
            val (snap, pairs) = collectLive()
            val wanted = snap.find(action.target) ?: return gestureTapAtNodeCenter(pairs, action.target)
            val live = pairs.firstOrNull { it.first == wanted }?.second ?: return false
            val (cx, cy) = liveCenter(live)
            pearlTo(cx, cy) // pearl glides to the target first; tap on arrival
            tapNode(live) || gesture(cx, cy)
        }
        Action.Kind.TAP_XY -> {
            pearlTo(action.x, action.y)
            gesture(action.x, action.y)
        }
        Action.Kind.LONG_PRESS -> {
            val (snap, pairs) = collectLive()
            val wanted = snap.find(action.target)
            val live = pairs.firstOrNull { it.first == wanted }?.second
                ?: pairs.firstOrNull { action.target.isNotBlank() && it.first.label().contains(action.target, ignoreCase = true) }?.second
            if (live != null) {
                val (cx, cy) = liveCenter(live)
                pearlTo(cx, cy)
                gestureLongPress(cx, cy)
            } else if (action.x != 0 || action.y != 0) {
                pearlTo(action.x, action.y)
                gestureLongPress(action.x, action.y)
            } else false
        }
        Action.Kind.EXPAND_QUICK_SETTINGS -> performGlobalAction(GLOBAL_ACTION_QUICK_SETTINGS)
        Action.Kind.TYPE -> {
            val (_, pairs) = collectLive()
            typeInto(pairs, action.text, searchFirst = false)
        }
        Action.Kind.TYPE_AND_SEARCH -> {
            val (snap, pairs) = collectLive()
            if (!typeInto(pairs, action.text, searchFirst = true)) false
            else {
                // Adaptive (v0.6): poll for the Search button (~50ms typical)
                // instead of a fixed 350ms sleep; give up after ~600ms.
                var pairs2 = pairs
                var searchBtn: UiNode? = null
                var tries = 0
                while (tries++ < 12 && searchBtn == null) {
                    val (s2, p2) = collectLive()
                    pairs2 = p2
                    searchBtn = s2.find("Search") ?: p2.firstOrNull {
                        it.first.label().equals("search", ignoreCase = true) && it.first.clickable
                    }?.first
                    if (searchBtn == null) Thread.sleep(50)
                }
                when {
                    searchBtn != null -> {
                        val live = pairs2.firstOrNull { it.first == searchBtn }?.second
                        live != null && tapNode(live)
                    }
                    else -> {
                        // No search button found. ACTION_IME_ENTER is not part of
                        // the public SDK surface, so: try a "Go"/"Submit"-style
                        // clickable, otherwise the query is typed and we report
                        // success — many search boxes submit on focus change,
                        // and the agent loop re-reads the screen next step.
                        val submitBtn = pairs2.firstOrNull {
                            it.first.clickable && it.first.label().equals("go", ignoreCase = true)
                        }?.second
                        if (submitBtn != null) tapNode(submitBtn) else true
                    }
                }
            }
        }
        Action.Kind.SCROLL -> {
            val (_, pairs) = collectLive()
            val scrollable = pairs.firstOrNull { it.first.scrollable }?.second
            val down = !action.direction.contains("up")
            val done = scrollable?.performAction(
                if (down) AccessibilityNodeInfo.ACTION_SCROLL_FORWARD
                else AccessibilityNodeInfo.ACTION_SCROLL_BACKWARD
            ) ?: false
            done || swipeGesture(down)
        }
        Action.Kind.SWIPE -> swipeGesture(!action.direction.contains("up"))
        Action.Kind.BACK -> performGlobalAction(GLOBAL_ACTION_BACK)
        Action.Kind.HOME -> performGlobalAction(GLOBAL_ACTION_HOME)
        Action.Kind.WAIT, Action.Kind.WAIT_FOR, Action.Kind.DONE, Action.Kind.STOP, Action.Kind.NONE, Action.Kind.OPEN_APP -> true
    }

    override fun openApp(name: String): Boolean {
        val pm = packageManager
        val intent = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
        val apps = try { pm.queryIntentActivities(intent, 0) } catch (e: Exception) { emptyList() }
        val q = name.trim().lowercase()
        fun score(label: String): Int = when {
            label.equals(q, ignoreCase = true) -> 100
            label.lowercase() == q -> 100
            label.lowercase().startsWith(q) -> 70
            label.lowercase().contains(q) -> 50
            else -> 0
        }
        val best = apps.mapNotNull { ri ->
            val label = ri.loadLabel(pm).toString()
            val s = score(label)
            if (s > 0) s to ri.activityInfo.packageName else null
        }.maxByOrNull { it.first } ?: return false
        val launch = pm.getLaunchIntentForPackage(best.second) ?: return false
        launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        return try { startActivity(launch); true } catch (e: Exception) { false }
    }

    // ---------------------------------------------------------------- helpers

    private fun liveCenter(node: AccessibilityNodeInfo): Pair<Int, Int> {
        val r = Rect().also { node.getBoundsInScreen(it) }
        return r.centerX() to r.centerY()
    }

    private fun tapNode(node: AccessibilityNodeInfo): Boolean {
        var cur: AccessibilityNodeInfo? = node
        var hops = 0
        while (cur != null && hops++ < 8) {
            if (cur.isEnabled && cur.performAction(AccessibilityNodeInfo.ACTION_CLICK)) return true
            cur = cur.parent
        }
        return false
    }

    private fun gestureTapAtNodeCenter(pairs: List<Pair<UiNode, AccessibilityNodeInfo>>, target: String): Boolean {
        val hit = pairs.firstOrNull { it.first.label().contains(target, ignoreCase = true) } ?: return false
        val (x, y) = liveCenter(hit.second)
        pearlTo(x, y)
        return gesture(x, y)
    }

    private fun typeInto(pairs: List<Pair<UiNode, AccessibilityNodeInfo>>, text: String, searchFirst: Boolean): Boolean {
        val editables = pairs.filter { it.first.editable && it.first.enabled }
        val targetPair = (if (searchFirst) editables.firstOrNull { it.first.isSearchBox() } else null)
            ?: editables.firstOrNull { it.first.focused }
            ?: editables.firstOrNull { it.first.isSearchBox() }
            ?: editables.firstOrNull()
            ?: return false
        val node = targetPair.second
        node.performAction(AccessibilityNodeInfo.ACTION_FOCUS)
        val args = Bundle().apply {
            putCharSequence(AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE, text)
        }
        if (node.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT, args)) return true
        // Fallback: clipboard + paste (works in many WebViews/editors).
        val cm = getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
        cm.setPrimaryClip(ClipData.newPlainText("opendive", text))
        Thread.sleep(40)
        return node.performAction(AccessibilityNodeInfo.ACTION_PASTE)
    }

    private fun gestureLongPress(x: Int, y: Int): Boolean {
        val path = Path().apply { moveTo(x.toFloat(), y.toFloat()); lineTo(x.toFloat() + 1f, y.toFloat() + 1f) }
        val stroke = GestureDescription.StrokeDescription(path, 0, 650)
        return dispatchGesture(GestureDescription.Builder().addStroke(stroke).build(), null, null)
    }

    private fun gesture(x: Int, y: Int): Boolean {
        val path = Path().apply { moveTo(x.toFloat(), y.toFloat()); lineTo(x.toFloat() + 1f, y.toFloat() + 1f) }
        val stroke = GestureDescription.StrokeDescription(path, 0, 60)
        return dispatchGesture(GestureDescription.Builder().addStroke(stroke).build(), null, null)
    }

    private fun swipeGesture(down: Boolean): Boolean {
        val m = resources.displayMetrics
        val cx = m.widthPixels / 2f
        val (y1, y2) = if (down) (m.heightPixels * 0.72f) to (m.heightPixels * 0.32f)
                       else (m.heightPixels * 0.32f) to (m.heightPixels * 0.72f)
        val bend = if (down) 36f else -36f // slight arc feels like a finger, not a jump-cut
        val path = Path().apply {
            moveTo(cx, y1)
            quadTo(cx + bend, (y1 + y2) / 2f, cx, y2)
        }
        val stroke = GestureDescription.StrokeDescription(path, 0, 240)
        return dispatchGesture(GestureDescription.Builder().addStroke(stroke).build(), null, null)
    }

    companion object {
        @Volatile var instance: DiveAccessibilityService? = null
        fun isEnabled(context: Context): Boolean {
            val enabled = android.provider.Settings.Secure.getString(
                context.contentResolver,
                android.provider.Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES
            ) ?: return false
            return enabled.contains(context.packageName)
        }
    }
}
