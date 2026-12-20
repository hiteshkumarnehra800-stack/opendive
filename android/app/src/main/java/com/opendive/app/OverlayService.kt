package com.opendive.app

import android.animation.Animator
import android.animation.AnimatorListenerAdapter
import android.animation.ValueAnimator
import android.app.Service
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.graphics.PixelFormat
import android.graphics.drawable.GradientDrawable
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.view.Gravity
import android.view.View
import android.view.MotionEvent
import android.view.WindowManager
import android.view.inputmethod.InputMethodManager
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.view.animation.LinearInterpolator
import android.widget.TextView
import kotlin.math.abs
import kotlin.math.hypot
import kotlin.math.pow

/**
 * Pure cursor-motion math (v0.6 smoothness): ease-in-out cubic glide with
 * distance-scaled duration — short hops feel instant, long glides stay
 * graceful instead of teleporting. Unit-tested on a plain JVM.
 */
object CursorMotion {
    fun easeInOutCubic(t: Float): Float {
        val x = t.coerceIn(0f, 1f)
        return if (x < 0.5f) 4f * x * x * x
        else 1f - (-2f * x + 2f).pow(3) / 2f
    }

    fun easedPoint(x0: Float, y0: Float, x1: Float, y1: Float, t: Float): Pair<Float, Float> {
        val e = easeInOutCubic(t)
        return (x0 + (x1 - x0) * e) to (y0 + (y1 - y0) * e)
    }

    /** Glide time grows with distance (sub-linear), clamped 85..230ms. */
    fun durationMs(fromX: Float, fromY: Float, toX: Float, toY: Float): Long {
        val dist = hypot((toX - fromX).toDouble(), (toY - fromY).toDouble())
        return (70.0 + dist * 0.13).toLong().coerceIn(85, 230)
    }
}

/**
 * Floating "pearl" like Skydive's cursor buddy: shows agent status while
 * it works in other apps, can be dragged anywhere, and the red square
 * stops the run instantly (same contract as Skydive's stop button).
 */
class OverlayService : Service() {

    private var wm: WindowManager? = null
    private var root: LinearLayout? = null
    private var statusText: TextView? = null
    private var params: WindowManager.LayoutParams? = null
    private var cursorRoot: FrameLayout? = null
    private var cursorDot: TextView? = null
    private var queueChip: TextView? = null
    private var chipExpanded = false
    private var panel: LinearLayout? = null
    private var panelInput: EditText? = null
    private var pauseBtn: TextView? = null
    private var answerCard: TextView? = null
    private var answerHide: Runnable? = null
    private val overlayHandler = Handler(Looper.getMainLooper())
    private var cursorAnimator: ValueAnimator? = null

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        wm = getSystemService(WINDOW_SERVICE) as WindowManager

        val pearl = TextView(this).apply {
            text = "●"
            textSize = 20f
            gravity = Gravity.CENTER
            setTextColor(Color.WHITE)
            background = GradientDrawable().apply {
                shape = GradientDrawable.OVAL
                setColor(Color.rgb(124, 92, 255))
            }
            val dp = (52 * resources.displayMetrics.density).toInt()
            layoutParams = LinearLayout.LayoutParams(dp, dp)
        }
        val stop = TextView(this).apply {
            text = "■"
            textSize = 16f
            gravity = Gravity.CENTER
            setTextColor(Color.WHITE)
            background = GradientDrawable().apply {
                shape = GradientDrawable.OVAL
                setColor(Color.rgb(230, 57, 70))
            }
            val dp = (44 * resources.displayMetrics.density).toInt()
            layoutParams = LinearLayout.LayoutParams(dp, dp).apply { marginStart = 8 }
            setOnClickListener {
                AgentBus.cancelRequested = true
                AgentBus.log("Stop pressed on pearl.")
            }
        }
        statusText = TextView(this).apply {
            setTextColor(Color.WHITE)
            textSize = 12f
            background = GradientDrawable().apply {
                cornerRadius = 24f
                setColor(Color.argb(220, 20, 18, 40))
            }
            setPadding(24, 10, 24, 10)
            visibility = TextView.GONE
        }
        // Queue chip (v0.9): shows lined-up follow-up tasks under the pearl.
        // Tap = expand/collapse the list; long-press = clear the queue.
        queueChip = TextView(this).apply {
            setTextColor(Color.WHITE)
            textSize = 12f
            background = GradientDrawable().apply {
                cornerRadius = 24f
                setColor(Color.argb(235, 92, 70, 200))
            }
            setPadding(24, 10, 24, 10)
            visibility = View.GONE
            setOnClickListener {
                chipExpanded = !chipExpanded
                refreshQueueChip()
            }
            setOnLongClickListener {
                AgentBus.clearQueuedGoals() // listener refreshes the chip
                true
            }
        }

        pearl.setOnClickListener {
            setPanelOpen(panel?.visibility != View.VISIBLE)
        }

        // Command panel (v1.0): tap the pearl anywhere to tell OpenDive
        // what to do without opening the app — Go (start/redirect),
        // Queue (follow-up), Pause/Resume, Stop.
        panelInput = EditText(this).apply {
            hint = "Tell OpenDive what to do…"
            setTextColor(Color.WHITE)
            setHintTextColor(Color.argb(170, 255, 255, 255))
            textSize = 14f
            maxLines = 2
        }
        fun panelButton(label: String, bg: Int, click: () -> Unit): TextView =
            TextView(this).apply {
                text = label
                textSize = 13f
                gravity = Gravity.CENTER
                setTextColor(Color.WHITE)
                background = GradientDrawable().apply {
                    cornerRadius = 18f
                    setColor(bg)
                }
                setPadding(10, 12, 10, 12)
                layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f).apply {
                    marginEnd = (4 * resources.displayMetrics.density).toInt()
                }
                setOnClickListener { click() }
            }
        pauseBtn = panelButton("⏸ Pause", Color.rgb(80, 76, 110)) { togglePause() }
        panel = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            background = GradientDrawable().apply {
                cornerRadius = 28f
                setColor(Color.argb(242, 20, 18, 40))
                setStroke((2 * resources.displayMetrics.density).toInt(), Color.rgb(124, 92, 255))
            }
            setPadding(20, 16, 20, 16)
            visibility = View.GONE
            addView(panelInput)
            addView(LinearLayout(this@OverlayService).apply {
                orientation = LinearLayout.HORIZONTAL
                addView(panelButton("▶ Go", Color.rgb(124, 92, 255)) { submitPanel(false) })
                addView(panelButton("＋ Queue", Color.rgb(52, 120, 200)) { submitPanel(true) })
                addView(pauseBtn)
                addView(panelButton("■ Stop", Color.rgb(200, 50, 64)) {
                    AgentBus.pendingGoal = null
                    AgentBus.clearQueuedGoals()
                    AgentBus.cancelRequested = true
                    AgentBus.paused = false
                    refreshPauseBtn()
                })
            })
        }

        // Answer card (v1.0): shows the latest task answer over any app;
        // tap to dismiss. The whole overlay window is draggable by the pearl.
        answerCard = TextView(this).apply {
            setTextColor(Color.WHITE)
            textSize = 13f
            background = GradientDrawable().apply {
                cornerRadius = 20f
                setColor(Color.argb(240, 16, 48, 38))
                setStroke((2 * resources.displayMetrics.density).toInt(), Color.rgb(64, 200, 140))
            }
            setPadding(24, 14, 24, 14)
            visibility = View.GONE
            setOnClickListener { hideAnswer() }
        }

        root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            addView(LinearLayout(this@OverlayService).apply {
                orientation = LinearLayout.HORIZONTAL
                gravity = Gravity.CENTER_VERTICAL
                addView(pearl); addView(stop)
            })
            addView(statusText)
            addView(queueChip)
            addView(panel)
            addView(answerCard)
        }

        params = WindowManager.LayoutParams(
            WindowManager.LayoutParams.WRAP_CONTENT,
            WindowManager.LayoutParams.WRAP_CONTENT,
            WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE,
            PixelFormat.TRANSLUCENT
        ).apply {
            gravity = Gravity.TOP or Gravity.START
            x = 24; y = 140
        }
        try { wm?.addView(root, params) } catch (e: Exception) { stopSelf(); return }

        // Full-screen, touch-transparent layer for the pearl cursor that
        // glides to each tap target before the tap lands (Skydive-style).
        val dotSize = (26 * resources.displayMetrics.density).toInt()
        cursorDot = TextView(this).apply {
            text = "●"
            textSize = 15f
            gravity = Gravity.CENTER
            setTextColor(Color.WHITE)
            background = GradientDrawable().apply {
                shape = GradientDrawable.OVAL
                setColor(Color.rgb(124, 92, 255))
                setStroke((2 * resources.displayMetrics.density).toInt(), Color.WHITE)
            }
            layoutParams = FrameLayout.LayoutParams(dotSize, dotSize)
        }
        cursorRoot = FrameLayout(this).apply { addView(cursorDot) }
        val cursorParams = WindowManager.LayoutParams(
            WindowManager.LayoutParams.MATCH_PARENT,
            WindowManager.LayoutParams.MATCH_PARENT,
            WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or
                WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE,
            PixelFormat.TRANSLUCENT
        ).apply { gravity = Gravity.TOP or Gravity.START }
        try { wm?.addView(cursorRoot, cursorParams) } catch (e: Exception) { /* cursor is decorative */ }
        AgentBus.cursorListener = { xPx, yPx ->
            cursorDot?.post {
                val dot = cursorDot
                if (dot != null) {
                val tx = xPx - dotSize / 2f
                val ty = yPx - dotSize / 2f
                val sx = dot.translationX
                val sy = dot.translationY
                cursorAnimator?.cancel()
                val anim = ValueAnimator.ofFloat(0f, 1f).apply {
                    duration = CursorMotion.durationMs(sx, sy, tx, ty)
                    interpolator = LinearInterpolator() // easing applied in easedPoint
                    addUpdateListener { va ->
                        val (x, y) = CursorMotion.easedPoint(sx, sy, tx, ty, va.animatedValue as Float)
                        dot.translationX = x
                        dot.translationY = y
                    }
                    addListener(object : AnimatorListenerAdapter() {
                        override fun onAnimationEnd(a: Animator) {
                            // Small arrival pulse, then unblock the waiting tap.
                            dot.animate().scaleX(1.3f).scaleY(1.3f).setDuration(70)
                                .withEndAction { dot.animate().scaleX(1f).scaleY(1f).setDuration(110).start() }
                                .start()
                            AgentBus.notifyCursorArrived()
                        }
                        override fun onAnimationCancel(a: Animator) {
                            AgentBus.notifyCursorArrived() // superseded glide: don't leave the tap waiting
                        }
                    })
                }
                cursorAnimator = anim
                anim.start()
                }
            }
        }

        // Drag the pearl around.
        val pearlRoot = root
        val pearlParams = params
        if (pearlRoot != null && pearlParams != null) {
            var downX = 0f; var downY = 0f; var startX = 0; var startY = 0; var moved = false
            pearlRoot.setOnTouchListener { _, ev ->
                when (ev.action) {
                    MotionEvent.ACTION_DOWN -> { downX = ev.rawX; downY = ev.rawY; startX = pearlParams.x; startY = pearlParams.y; moved = false; true }
                    MotionEvent.ACTION_MOVE -> {
                        val dx = (ev.rawX - downX).toInt(); val dy = (ev.rawY - downY).toInt()
                        if (abs(dx) > 6 || abs(dy) > 6) moved = true
                        pearlParams.x = startX + dx; pearlParams.y = startY + dy
                        wm?.updateViewLayout(pearlRoot, pearlParams); true
                    }
                    else -> moved
                }
            }
        }
        AgentBus.statusListener = { line -> statusText?.post { statusText?.text = line } }
        AgentBus.queueListener = { queueChip?.post { refreshQueueChip() } }
        AgentBus.answerListener = { text -> answerCard?.post { showAnswer(text) } }
        refreshQueueChip()
        statusText?.text = "OpenDive ready"
    }

    private fun setPanelOpen(open: Boolean) {
        val p = panel ?: return
        p.visibility = if (open) View.VISIBLE else View.GONE
        statusText?.visibility = if (open) View.VISIBLE else View.GONE
        val lp = params
        if (lp != null && root != null) {
            // Opening the panel needs a focusable window for the keyboard.
            lp.flags = if (open)
                WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE.inv() and lp.flags
            else
                lp.flags or WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE
            try { wm?.updateViewLayout(root, lp) } catch (e: Exception) { /* best effort */ }
        }
        try {
            val imm = getSystemService(Context.INPUT_METHOD_SERVICE) as InputMethodManager
            if (open) {
                panelInput?.requestFocus()
                imm.showSoftInput(panelInput, InputMethodManager.SHOW_IMPLICIT)
            } else {
                imm.hideSoftInputFromWindow(panelInput?.windowToken, 0)
            }
        } catch (e: Exception) { /* some OEMs won't show a keyboard over overlays */ }
    }

    private fun submitPanel(queue: Boolean) {
        val text = panelInput?.text?.toString()?.trim().orEmpty()
        if (text.isEmpty()) return
        panelInput?.text?.clear()
        val listener = AgentBus.commandListener
        if (listener == null) {
            AgentBus.log("Open the OpenDive app once so Pip can take commands here.")
            return
        }
        listener.invoke(text, queue)
        setPanelOpen(false)
    }

    private fun togglePause() {
        AgentBus.paused = !AgentBus.paused
        refreshPauseBtn()
        AgentBus.log(if (AgentBus.paused) "⏸ Paused." else "▶ Resumed.")
    }

    private fun refreshPauseBtn() {
        pauseBtn?.text = if (AgentBus.paused) "▶ Resume" else "⏸ Pause"
    }

    private fun showAnswer(text: String) {
        val card = answerCard ?: return
        card.text = "✓ $text".take(240)
        card.visibility = View.VISIBLE
        answerHide?.let { overlayHandler.removeCallbacks(it) }
        val r = Runnable { hideAnswer() }
        answerHide = r
        overlayHandler.postDelayed(r, 12_000)
    }

    private fun hideAnswer() {
        answerCard?.visibility = View.GONE
        answerHide?.let { overlayHandler.removeCallbacks(it) }
        answerHide = null
    }

    private fun refreshQueueChip() {
        val chip = queueChip ?: return
        val goals = AgentBus.queuedGoals()
        if (goals.isEmpty()) {
            chip.visibility = View.GONE
            chipExpanded = false
            return
        }
        chip.visibility = View.VISIBLE
        chip.text = AgentBus.formatQueueChip(goals, chipExpanded)
    }

    override fun onDestroy() {
        try { wm?.removeView(root) } catch (e: Exception) { /* already gone */ }
        try { wm?.removeView(cursorRoot) } catch (e: Exception) { /* already gone */ }
        cursorAnimator?.cancel()
        AgentBus.answerListener = null
        answerHide?.let { overlayHandler.removeCallbacks(it) }
        AgentBus.queueListener = null
        AgentBus.statusListener = null
        AgentBus.cursorListener = null
        AgentBus.cursorArrivedListener = null
        super.onDestroy()
    }

    companion object {
        fun canDraw(context: android.content.Context): Boolean =
            android.provider.Settings.canDrawOverlays(context)
    }
}
