package com.opendive.app

import org.json.JSONArray
import org.json.JSONObject
import java.io.OutputStreamWriter
import java.net.HttpURLConnection
import java.net.URL

/**
 * OpenAI-compatible `/chat/completions` client using only
 * HttpURLConnection + org.json (both bundled with Android), so the app
 * has zero third-party dependencies and builds anywhere for free.
 *
 * `temperature` is kept at 0: for phone control we want the same,
 * predictable action for the same screen, not creativity.
 */
class HttpChatClient(
    private val baseUrl: String,
    private val model: String,
    private val apiKey: String = "",
    private val timeoutMs: Int = 60_000
) : ChatClient {

    override fun complete(system: String, user: String): String? = try {
        val url = URL(normalize(baseUrl) + "/chat/completions")
        val conn = (url.openConnection() as HttpURLConnection).apply {
            requestMethod = "POST"
            connectTimeout = timeoutMs
            readTimeout = timeoutMs
            doOutput = true
            setRequestProperty("Content-Type", "application/json")
            if (apiKey.isNotBlank()) setRequestProperty("Authorization", "Bearer $apiKey")
        }
        val body = JSONObject()
            .put("model", model)
            .put("temperature", 0)
            .put("max_tokens", 220)
            .put("messages", JSONArray()
                .put(JSONObject().put("role", "system").put("content", system))
                .put(JSONObject().put("role", "user").put("content", user)))
        OutputStreamWriter(conn.outputStream).use { it.write(body.toString()) }

        val code = conn.responseCode
        val text = (if (code in 200..299) conn.inputStream else conn.errorStream)
            ?.bufferedReader()?.use { it.readText() } ?: ""
        if (code !in 200..299) null
        else JSONObject(text)
            .optJSONArray("choices")?.optJSONObject(0)
            ?.optJSONObject("message")?.optString("content")
            ?.takeIf { it.isNotBlank() }
    } catch (e: Exception) {
        null
    }

    /** Quick reachability + model check for the "Test API" button. */
    fun ping(): String = try {
        val url = URL(normalize(baseUrl) + "/models")
        val conn = (url.openConnection() as HttpURLConnection).apply {
            connectTimeout = 8_000; readTimeout = 8_000
            if (apiKey.isNotBlank()) setRequestProperty("Authorization", "Bearer $apiKey")
        }
        val code = conn.responseCode
        val text = (if (code in 200..299) conn.inputStream else conn.errorStream)
            ?.bufferedReader()?.use { it.readText() } ?: ""
        if (code in 200..299) {
            val ids = try {
                val arr = JSONObject(text).optJSONArray("data")
                (0 until (arr?.length() ?: 0)).mapNotNull { arr?.optJSONObject(it)?.optString("id") }
            } catch (e: Exception) { emptyList() }
            if (ids.isEmpty()) "Connected ✓ (no model list returned)"
            else "Connected ✓ models: ${ids.take(6).joinToString(", ")}"
        } else "HTTP $code — check the URL/port and that the server is running."
    } catch (e: Exception) {
        "Could not reach $baseUrl (${e.message}). Is the server running on the same Wi-Fi?"
    }

    companion object {
        fun normalize(baseUrl: String): String {
            var u = baseUrl.trim().trimEnd('/')
            if (!u.startsWith("http://") && !u.startsWith("https://")) u = "http://$u"
            if (u.endsWith("/v1")) return u
            if (u.endsWith("/chat/completions")) return u.removeSuffix("/chat/completions")
            return "$u/v1"
        }
    }
}
