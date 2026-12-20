package com.opendive.app

import android.animation.Animator
import android.animation.AnimatorListenerAdapter
import android.animation.ValueAnimator
import android.app.Service
import android.content.Intent
import android.graphics.Color
import android.graphics.PixelFormat
import android.graphics.drawable.GradientDrawable
import android.os.IBinder
import android.view.Gravity
import android.view.View
import android.view.MotionEvent
import android.view.WindowManager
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
            val v = statusText
            v?.visibility = if (v?.visibility == TextView.VISIBLE) TextView.GONE else TextView.VISIBLE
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
        refreshQueueChip()
        statusText?.text = "OpenDive ready"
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
