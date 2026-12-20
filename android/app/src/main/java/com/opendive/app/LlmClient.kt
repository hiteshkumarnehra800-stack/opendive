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
 * Works against local servers (Ollama, llama.cpp, LM Studio) and cloud
 * gateways such as the Arena.ai API (https://api.arena.ai/v1,
 * `Authorization: Bearer <key>`, model `arena-auto` or any model id from
 * `GET /v1/models`). `temperature` is 0 and `max_tokens` is capped —
 * the latter also satisfies providers like Arena that reject unbounded
 * requests (HTTP 422 `billing_unbounded_request`).
 *
 * On failure [lastError] holds a human-readable summary built from the
 * HTTP status, the provider's structured error (`error.code` /
 * `error.message`, e.g. Arena's), `Retry-After` and `X-Arena-Trace-ID`
 * when present.
 */
class HttpChatClient(
    private val baseUrl: String,
    private val model: String,
    private val apiKey: String = "",
    private val format: ApiFormat = ApiFormat.OPENAI,
    private val timeoutMs: Int = 60_000
) : ChatClient {

    /** Authorization header(s) for this provider's format. */
    private fun HttpURLConnection.applyAuth() {
        if (apiKey.isBlank()) return
        if (format == ApiFormat.ANTHROPIC) {
            setRequestProperty("x-api-key", apiKey)
            setRequestProperty("anthropic-version", "2023-06-28")
        } else {
            setRequestProperty("Authorization", "Bearer $apiKey")
        }
    }

    @Volatile
    var lastError: String? = null
        private set

    override fun complete(system: String, user: String): String? = requestChat(system, user, null)

    override fun completeWithImage(system: String, user: String, imageBase64Jpeg: String): String? =
        requestChat(system, user, imageBase64Jpeg)

    private fun requestChat(system: String, user: String, imageBase64: String?): String? {
        if (format == ApiFormat.ANTHROPIC) return requestAnthropic(system, user, imageBase64)
        lastError = null
        return try {
            val url = URL(normalize(baseUrl) + "/chat/completions")
            val conn = (url.openConnection() as HttpURLConnection).apply {
                requestMethod = "POST"
                connectTimeout = timeoutMs
                readTimeout = timeoutMs
                doOutput = true
                setRequestProperty("Content-Type", "application/json")
                applyAuth()
            }
            // Vision payload (OpenAI format): text + image_url parts.
            val userContent: Any = if (imageBase64.isNullOrBlank()) user else JSONArray()
                .put(JSONObject().put("type", "text").put("text", user))
                .put(JSONObject().put("type", "image_url")
                    .put("image_url", JSONObject()
                        .put("url", "data:image/jpeg;base64,$imageBase64")))
            val body = JSONObject()
                .put("model", model)
                .put("temperature", 0)
                .put("max_tokens", 400)
                .put("stream", true)
                .put("messages", JSONArray()
                    .put(JSONObject().put("role", "system").put("content", system))
                    .put(JSONObject().put("role", "user").put("content", userContent)))
            OutputStreamWriter(conn.outputStream).use { it.write(body.toString()) }

            val code = conn.responseCode
            if (code !in 200..299) {
                val errText = conn.errorStream?.bufferedReader()?.use { it.readText() } ?: ""
                lastError = describeError(code, errText, conn)
                return null
            }
            // Streaming path: accumulate SSE deltas and return the moment a
            // complete JSON action has arrived — no waiting for [DONE].
            // Servers that ignore `stream` return plain JSON, handled below.
            val rawBody = StringBuilder()
            val streamed = StringBuilder()
            var sawSse = false
            val startedAt = System.currentTimeMillis()
            conn.inputStream.bufferedReader().use { reader ->
                while (true) {
                    val line = reader.readLine() ?: break
                    if (System.currentTimeMillis() - startedAt > timeoutMs) break
                    val trimmed = line.trim()
                    if (trimmed.startsWith("data:")) {
                        sawSse = true
                        val payload = trimmed.removePrefix("data:").trim()
                        if (payload == "[DONE]") break
                        val delta = extractDeltaContent(payload)
                        if (!delta.isNullOrEmpty()) streamed.append(delta)
                        if (MiniJson.extractObject(streamed.toString()) != null && !ActionParser.parsePlan(streamed.toString()).isEmpty) return streamed.toString()
                    } else if (trimmed.isNotEmpty()) {
                        rawBody.append(line)
                    }
                }
            }
            if (sawSse) {
                streamed.toString().takeIf { it.isNotBlank() }
                    ?: run { lastError = "empty streamed response from $baseUrl"; null }
            } else {
                JSONObject(rawBody.toString())
                    .optJSONArray("choices")?.optJSONObject(0)
                    ?.optJSONObject("message")?.optString("content")
                    ?.takeIf { it.isNotBlank() }
                    ?: run { lastError = "empty or malformed response from $baseUrl"; null }
            }
        } catch (e: Exception) {
            lastError = "could not reach $baseUrl (${e.message})"
            null
        }
    }

    /** Anthropic Messages API: different wire shape (system field, content blocks, x-api-key). */
    private fun requestAnthropic(system: String, user: String, imageBase64: String?): String? {
        lastError = null
        return try {
            val url = URL(normalize(baseUrl).trimEnd('/') + "/messages")
            val conn = (url.openConnection() as HttpURLConnection).apply {
                requestMethod = "POST"
                connectTimeout = timeoutMs
                readTimeout = timeoutMs
                doOutput = true
                setRequestProperty("Content-Type", "application/json")
                applyAuth()
            }
            val content: Any = if (imageBase64.isNullOrBlank()) user else JSONArray()
                .put(JSONObject().put("type", "image").put("source", JSONObject()
                    .put("type", "base64").put("media_type", "image/jpeg").put("data", imageBase64)))
                .put(JSONObject().put("type", "text").put("text", user))
            val body = JSONObject()
                .put("model", model)
                .put("max_tokens", 400)
                .put("system", system)
                .put("messages", JSONArray()
                    .put(JSONObject().put("role", "user").put("content", content)))
            OutputStreamWriter(conn.outputStream).use { it.write(body.toString()) }
            val code = conn.responseCode
            val text = (if (code in 200..299) conn.inputStream else conn.errorStream)
                ?.bufferedReader()?.use { it.readText() } ?: ""
            if (code !in 200..299) {
                lastError = describeError(code, text, conn)
                null
            } else {
                val blocks = JSONObject(text).optJSONArray("content")
                val sb = StringBuilder()
                if (blocks != null) for (i in 0 until blocks.length()) {
                    val b = blocks.optJSONObject(i)
                    if (b?.optString("type") == "text") sb.append(b.optString("text"))
                }
                sb.toString().takeIf { it.isNotBlank() }
                    ?: run { lastError = "empty response from $baseUrl"; null }
            }
        } catch (e: Exception) {
            lastError = "could not reach $baseUrl (${e.message})"
            null
        }
    }

    /** Quick reachability + model check for the "Test API" button. */
    fun ping(): String = try {
        val url = URL(normalize(baseUrl) + "/models")
        val conn = (url.openConnection() as HttpURLConnection).apply {
            connectTimeout = 8_000; readTimeout = 8_000
            applyAuth()
        }
        val code = conn.responseCode
        val text = (if (code in 200..299) conn.inputStream else conn.errorStream)
            ?.bufferedReader()?.use { it.readText() } ?: ""
        if (code in 200..299) {
            val ids = parseModelIds(text)
            if (ids.isEmpty()) "Connected ✓ (no model list returned)"
            else "Connected ✓ models: ${ids.take(6).joinToString(", ")}"
        } else describeError(code, text, conn)
    } catch (e: Exception) {
        "Could not reach $baseUrl (${e.message}). Is the server running on the same Wi-Fi?"
    }

    /** Model discovery (`GET /v1/models`) for the "Find models" button. */
    fun listModels(): ModelsResult {
        lastError = null
        return try {
            val url = URL(normalize(baseUrl) + "/models")
            val conn = (url.openConnection() as HttpURLConnection).apply {
                connectTimeout = 10_000; readTimeout = 15_000
                applyAuth()
            }
            val code = conn.responseCode
            val text = (if (code in 200..299) conn.inputStream else conn.errorStream)
                ?.bufferedReader()?.use { it.readText() } ?: ""
            if (code in 200..299) ModelsResult(parseModelIds(text))
            else ModelsResult(emptyList(), describeError(code, text, conn))
        } catch (e: Exception) {
            ModelsResult(emptyList(), "could not reach $baseUrl (${e.message})")
        }
    }

    data class ModelsResult(val ids: List<String>, val error: String? = null)

    private fun describeError(code: Int, body: String, conn: HttpURLConnection): String {
        val errCode = extractErrorCode(body)
        val errMsg = extractErrorMessage(body)
        val trace = conn.getHeaderField("X-Arena-Trace-ID")
        val retry = conn.getHeaderField("Retry-After")
        return buildString {
            append("HTTP ").append(code)
            if (!errCode.isNullOrBlank()) append(" (").append(errCode).append(")")
            if (!errMsg.isNullOrBlank()) append(": ").append(errMsg)
            if (code == 401) append(" — check the API key")
            if (code == 402) append(" — this provider needs credits/funds; see docs/ARENA_API.md")
            if (code == 429 && !retry.isNullOrBlank()) append(" — retry after ").append(retry).append("s")
            if (!trace.isNullOrBlank()) append(" [trace ").append(trace).append("]")
        }
    }

    companion object {
        /**
         * Normalises a user-typed base URL to `scheme://host[:port]/v1`.
         * Public hosts default to HTTPS (an API key must never go over
         * plain HTTP to the internet); localhost/LAN hosts stay HTTP.
         */
        fun normalize(baseUrl: String): String {
            var u = baseUrl.trim().trimEnd('/')
            if (u.endsWith("/chat/completions")) u = u.removeSuffix("/chat/completions")
            if (!u.startsWith("http://") && !u.startsWith("https://")) {
                u = (if (isPublicHost(u)) "https://" else "http://") + u
            }
            if (u.endsWith("/v1")) return u
            if (u.endsWith("/v1beta/openai")) return u // Google Gemini OpenAI-compat root
            return "$u/v1"
        }

        private fun isPublicHost(withoutScheme: String): Boolean {
            val host = withoutScheme.substringBefore('/').substringBefore(':').lowercase()
            if (host == "localhost" || host.endsWith(".local")) return false
            if (host.startsWith("127.") || host.startsWith("10.") || host.startsWith("192.168.")) return false
            val parts = host.split('.')
            if (parts.size == 4 && parts.all { it.toIntOrNull() != null }) {
                val second = parts[1].toIntOrNull() ?: return true
                val first = parts[0].toIntOrNull() ?: return true
                // 172.16.0.0/12 is private; other dotted-quads are public IPs.
                return !(first == 172 && second in 16..31)
            }
            return host.contains('.')
        }

        /** Extract `error.code` from an OpenAI/Arena-style error body, or null. */
        fun extractErrorCode(body: String): String? = extractJsonStringField(body, "code")

        /** Extract `error.message` from an OpenAI/Arena-style error body, or null. */
        fun extractErrorMessage(body: String): String? = extractJsonStringField(body, "message")

        private fun extractJsonStringField(body: String, field: String): String? {
            val m = Regex("\"" + Regex.escape(field) + "\"\\s*:\\s*\"((?:\\\\.|[^\"\\\\])*)\"")
                .find(body) ?: return null
            return m.groupValues[1]
                .replace("\\\"", "\"").replace("\\n", " ").replace("\\\\", "\\")
                .trim().takeIf { it.isNotEmpty() }
        }

        /** Text delta from one SSE `data:` payload (OpenAI streaming shape). */
        fun extractDeltaContent(ssePayload: String): String? {
            val deltaIdx = ssePayload.indexOf("\"delta\"")
            if (deltaIdx < 0) return null
            return extractJsonStringField(ssePayload.substring(deltaIdx), "content") ?: ""
        }

        /** Model ids from a `GET /v1/models` payload, in endpoint order. */
        fun parseModelIds(body: String): List<String> {
            return Regex("\"id\"\\s*:\\s*\"((?:\\\\.|[^\"\\\\])*)\"")
                .findAll(body)
                .map { it.groupValues[1].replace("\\\"", "\"") }
                .filter { it.isNotBlank() }
                .distinct()
                .toList()
        }
    }
}
