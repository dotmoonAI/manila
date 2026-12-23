package com.dotmoon.manilla

import android.annotation.SuppressLint
import android.graphics.Color
import android.webkit.*
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import org.json.JSONArray
import org.json.JSONException
import org.json.JSONObject
import java.io.ByteArrayInputStream
import java.io.File
import java.io.IOException

/** The page the computer shows too, with a phone's layout. It only ever loads our own files. `wide` is how many of its points fit beside each other, `real` how many the phone has. */
@SuppressLint("SetJavaScriptEnabled", "ViewConstructor")
class Page(private val window: MainActivity, private val wide: Int, private val real: Float, facts: JSONObject) : WebView(window) {
    private val facts = facts.toString()

    inner class Native {
        /** What the page has to know before it draws anything. */
        @JavascriptInterface fun facts() = this@Page.facts
        @JavascriptInterface fun call(id: Int, name: String, args: String) {
            Manilla.scope.launch {
                val (worked, value) = try { true to Manilla.invoke(window, name, JSONObject(args)) }
                catch (e: Problem) { false to e.text }
                catch (e: CancellationException) { throw e }
                catch (_: JSONException) { false to Files.FAILED }
                catch (_: IOException) { false to Files.FAILED }
                catch (_: SecurityException) { false to "You’re not allowed in there." }
                val result = when (value) { null, is Unit -> "null"; is JSONObject, is JSONArray, is Number -> value.toString(); else -> JSONObject.quote(value.toString()) }
                evaluateJavascript("phoneReply($id,$worked,$result)", null)
            }
        }
    }

    init {
        setBackgroundColor(Color.BLACK)
        overScrollMode = OVER_SCROLL_NEVER
        isVerticalScrollBarEnabled = false
        isHorizontalScrollBarEnabled = false
        isHapticFeedbackEnabled = false
        settings.apply { javaScriptEnabled = true; allowFileAccess = false; allowContentAccess = false; textZoom = 100; useWideViewPort = true; loadWithOverviewMode = true; cacheMode = WebSettings.LOAD_DEFAULT }
        setWebContentsDebuggingEnabled(BuildConfig.DEBUG)
        addJavascriptInterface(Native(), "Native")
        webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest) = true
            override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse {
                val path = request.url.path.orEmpty().trimStart('/')
                return if (request.url.host != HOME) nothing() else if (path.startsWith("small/")) small(File("/" + path.removePrefix("small/").trimStart('/'))) else file(path)
            }
            override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean { window.again(); return true }
        }
        loadUrl("https://$HOME/index.html")
    }

    fun tell(event: String, value: Any? = null) = evaluateJavascript("window.phoneEvent?.('$event',${if (value is String) JSONObject.quote(value) else value ?: "null"})", null)

    private fun nothing() = WebResourceResponse("text/plain", null, 404, "Not Found", emptyMap(), ByteArrayInputStream(ByteArray(0)))
    /** One that can't be drawn comes back empty, and the page shows a sheet of paper for it. */
    private fun small(file: File) = WebResourceResponse("image/webp", null, 200, "OK", mapOf("Cache-Control" to "max-age=31536000, immutable"), Small.Later { Small.of(file, context.cacheDir) })
    private fun file(name: String): WebResourceResponse {
        val kind = KINDS[name.substringAfterLast('.')] ?: return nothing()
        val stream = try { context.assets.open(name) } catch (_: IOException) { return nothing() }
        val k = real / wide
        val body = if (!name.endsWith(".html")) stream else ByteArrayInputStream(String(stream.use { it.readBytes() })
            .replace("<meta charset=\"utf-8\">", "<meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=$wide,initial-scale=$k,minimum-scale=$k,maximum-scale=$k,user-scalable=no\"><script src=\"phone.js\"></script>")
            .replace("<link rel=\"stylesheet\" href=\"app.css\">", "<link rel=\"stylesheet\" href=\"app.css\"><link rel=\"stylesheet\" href=\"phone.css\">").toByteArray())
        return WebResourceResponse(kind, if (kind.startsWith("text")) "utf-8" else null, 200, "OK", mapOf("Content-Security-Policy" to RULES, "Cache-Control" to "no-store"), body)
    }

    private companion object {
        /** A made-up address that can never exist on the internet. Requests to it are answered from inside the app. */
        const val HOME = "manilla.invalid"
        const val RULES = "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; form-action 'none'"
        val KINDS = mapOf("html" to "text/html", "js" to "text/javascript", "css" to "text/css", "woff2" to "font/woff2")
    }
}
