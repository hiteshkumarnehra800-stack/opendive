package com.opendive.app

import android.app.Service
import android.content.Intent
import android.graphics.Color
import android.graphics.PixelFormat
import android.graphics.drawable.GradientDrawable
import android.os.IBinder
import android.view.Gravity
import android.view.MotionEvent
import android.view.WindowManager
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TextView
import kotlin.math.abs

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
                cursorDot?.animate()
                    ?.translationX(xPx - dotSize / 2f)
                    ?.translationY(yPx - dotSize / 2f)
                    ?.setDuration(200)
                    ?.start()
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
        statusText?.text = "OpenDive ready"
    }

    override fun onDestroy() {
        try { wm?.removeView(root) } catch (e: Exception) { /* already gone */ }
        try { wm?.removeView(cursorRoot) } catch (e: Exception) { /* already gone */ }
        AgentBus.statusListener = null
        AgentBus.cursorListener = null
        super.onDestroy()
    }

    companion object {
        fun canDraw(context: android.content.Context): Boolean =
            android.provider.Settings.canDrawOverlays(context)
    }
}
