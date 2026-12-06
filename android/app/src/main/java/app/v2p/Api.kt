package app.v2p

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL

data class Language(val code: String, val label: String, val voices: List<String>)

data class Job(
    val id: String,
    val state: String, // queued | running | done | failed
    val step: String,
    val progress: Float,
    val error: String?,
    val title: String?,
    val topic: String?,
    val language: String,
    val createdAt: String,
) {
    val active get() = state == "queued" || state == "running"
    val label get() = title ?: topic ?: "Naskah sendiri"
}

data class JobRequest(
    val topic: String?,
    val script: String?,
    val language: String,
    val voice: String?,
    val durationSec: Int,
    val music: Boolean,
    val style: String?,
)

open class ApiException(message: String) : IOException(message)

/**
 * Talks to the V2P server (server/src/server.ts). Plain HttpURLConnection.
 * [baseUrl] is resolved on a background thread for every request, so it can open
 * the SSH tunnel first (see [SshTunnel]).
 */
class Api(private val baseUrl: () -> String, private val token: String) {
    constructor(url: String, token: String) : this({ url }, token)

    private fun open(path: String, method: String = "GET"): HttpURLConnection {
        val base = baseUrl().trim().trimEnd('/')
        if (base.isEmpty()) throw ApiException("Alamat server belum diisi di Pengaturan")
        val c = URL(base + path).openConnection() as HttpURLConnection
        c.requestMethod = method
        c.connectTimeout = 15_000
        c.readTimeout = 30_000
        c.setRequestProperty("Authorization", "Bearer $token")
        c.setRequestProperty("Accept", "application/json")
        return c
    }

    private fun HttpURLConnection.readOrThrow(): String {
        val code = responseCode
        val body = (if (code in 200..299) inputStream else errorStream)?.bufferedReader()?.use { it.readText() } ?: ""
        if (code !in 200..299) {
            val msg = runCatching { JSONObject(body).optString("error") }.getOrNull().orEmpty()
            throw ApiException(
                when {
                    code == 401 -> "Token salah. Cek API token di Pengaturan."
                    msg.isNotEmpty() -> msg
                    else -> "Server menjawab $code"
                },
            )
        }
        return body
    }

    suspend fun health(): Boolean = withContext(Dispatchers.IO) {
        val c = open("/health")
        try { c.readOrThrow(); true } finally { c.disconnect() }
    }

    suspend fun options(): List<Language> = withContext(Dispatchers.IO) {
        val c = open("/api/options")
        try {
            val arr = JSONObject(c.readOrThrow()).getJSONArray("languages")
            (0 until arr.length()).map { i ->
                val o = arr.getJSONObject(i)
                val v = o.getJSONArray("voices")
                Language(o.getString("code"), o.getString("label"), (0 until v.length()).map { v.getString(it) })
            }
        } finally { c.disconnect() }
    }

    suspend fun jobs(): List<Job> = withContext(Dispatchers.IO) {
        val c = open("/api/jobs")
        try {
            val arr = JSONArray(c.readOrThrow())
            (0 until arr.length()).map { parseJob(arr.getJSONObject(it)) }
        } finally { c.disconnect() }
    }

    suspend fun job(id: String): Job = withContext(Dispatchers.IO) {
        val c = open("/api/jobs/$id")
        try { parseJob(JSONObject(c.readOrThrow())) } finally { c.disconnect() }
    }

    suspend fun create(r: JobRequest): String = withContext(Dispatchers.IO) {
        val body = JSONObject().apply {
            r.topic?.let { put("topic", it) }
            r.script?.let { put("script", it) }
            put("language", r.language)
            r.voice?.let { put("voice", it) }
            put("durationSec", r.durationSec)
            put("music", r.music)
            r.style?.takeIf { it.isNotBlank() }?.let { put("style", it) }
        }
        val c = open("/api/jobs", "POST")
        try {
            c.doOutput = true
            c.setRequestProperty("Content-Type", "application/json")
            c.outputStream.use { it.write(body.toString().toByteArray()) }
            JSONObject(c.readOrThrow()).getString("id")
        } finally { c.disconnect() }
    }

    /** Downloads the MP4 to [dest], reporting progress 0..1. */
    suspend fun download(id: String, dest: File, onProgress: (Float) -> Unit) = withContext(Dispatchers.IO) {
        val c = open("/api/jobs/$id/video")
        c.readTimeout = 120_000
        try {
            if (c.responseCode !in 200..299) c.readOrThrow()
            val total = c.contentLengthLong
            val tmp = File(dest.parentFile, dest.name + ".part")
            c.inputStream.use { input ->
                tmp.outputStream().use { out ->
                    val buf = ByteArray(64 * 1024)
                    var done = 0L
                    while (true) {
                        val n = input.read(buf)
                        if (n < 0) break
                        out.write(buf, 0, n)
                        done += n
                        if (total > 0) onProgress(done.toFloat() / total)
                    }
                }
            }
            if (!tmp.renameTo(dest)) throw ApiException("Gagal menyimpan file")
        } finally { c.disconnect() }
    }

    private fun parseJob(o: JSONObject): Job {
        val input = o.optJSONObject("input")
        return Job(
            id = o.getString("id"),
            state = o.optString("state"),
            step = o.optString("step"),
            progress = o.optDouble("progress", 0.0).toFloat(),
            error = o.optString("error").ifEmpty { null },
            title = o.optString("title").ifEmpty { null },
            topic = input?.optString("topic")?.ifEmpty { null },
            language = input?.optString("language") ?: "id",
            createdAt = o.optString("createdAt"),
        )
    }
}
