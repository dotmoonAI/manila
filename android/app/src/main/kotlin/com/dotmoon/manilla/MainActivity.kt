package com.dotmoon.manilla

import android.app.Activity
import android.os.Build
import android.os.Bundle
import android.view.WindowInsets
import android.view.WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS
import android.view.WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS
import android.view.WindowManager
import android.view.inputmethod.InputMethodManager
import android.window.OnBackInvokedDispatcher
import org.json.JSONObject

/** Manilla's window: one page, from edge to edge. */
class MainActivity : Activity() {
    private var page: Page? = null

    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        window.setDecorFitsSystemWindows(false)
        window.attributes = window.attributes.apply { layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS }
        if (Build.VERSION.SDK_INT >= 33) onBackInvokedDispatcher.registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT) { tell("back") }
        again()
    }
    fun again() {
        page?.destroy()
        val metrics = windowManager.currentWindowMetrics
        val insets = metrics.windowInsets.getInsetsIgnoringVisibility(WindowInsets.Type.systemBars() or WindowInsets.Type.displayCutout())
        // Three folders fit beside each other when the page is a bit wider than the phone.
        val real = metrics.bounds.width() / resources.displayMetrics.density
        val wide = maxOf(500, real.toInt())
        val point = metrics.bounds.width() / wide.toFloat()
        page = Page(this, wide, real, JSONObject().put("top", insets.top / point).put("low", insets.bottom / point)).also { page ->
            // The page makes room for the keyboard itself.
            page.setOnApplyWindowInsetsListener { _, insets -> page.tell("covered", insets.getInsets(WindowInsets.Type.ime()).bottom / point); WindowInsets.CONSUMED }
            setContentView(page)
        }
    }
    @android.annotation.SuppressLint("GestureBackNavigation") @Deprecated("Android 12 and older still ask it this way") override fun onBackPressed() = tell("back")
    override fun onResume() { super.onResume(); page?.onResume(); tell("allowed", Manilla.allowed); Manilla.seen(this) }
    override fun onPause() { Manilla.seen(null); page?.onPause(); super.onPause() }
    override fun onDestroy() { page?.destroy(); page = null; super.onDestroy() }
    fun tellSoon(event: String, value: Any?) = runOnUiThread { tell(event, value) }
    fun tell(event: String, value: Any? = null) { page?.tell(event, value) }
    /** Dark or light, for the clock at the top and the buttons at the bottom. */
    fun letters(dark: Boolean, low: Boolean) { window.insetsController?.setSystemBarsAppearance((if (dark) APPEARANCE_LIGHT_STATUS_BARS else 0) or (if (low) APPEARANCE_LIGHT_NAVIGATION_BARS else 0), APPEARANCE_LIGHT_STATUS_BARS or APPEARANCE_LIGHT_NAVIGATION_BARS) }
    fun keyboard() { val page = page ?: return; page.requestFocus(); getSystemService(InputMethodManager::class.java).showSoftInput(page, 0) }
}
