package app.v2p

import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import androidx.core.content.FileProvider
import java.io.File

/** Server settings and local video files. */
class Store(private val context: Context) {
    private val prefs = context.getSharedPreferences("v2p", Context.MODE_PRIVATE)

    var serverUrl: String
        get() = prefs.getString("server", "") ?: ""
        set(v) = prefs.edit().putString("server", v.trim()).apply()

    var token: String
        get() = prefs.getString("token", "") ?: ""
        set(v) = prefs.edit().putString("token", v.trim()).apply()

    var lastLanguage: String
        get() = prefs.getString("lang", "id") ?: "id"
        set(v) = prefs.edit().putString("lang", v).apply()

    val configured get() = serverUrl.isNotBlank() && token.isNotBlank()

    fun api() = Api(serverUrl, token)

    private val videoDir get() = File(context.filesDir, "videos").apply { mkdirs() }

    fun videoFile(id: String) = File(videoDir, "v2p-$id.mp4")

    fun hasVideo(id: String) = videoFile(id).exists()

    /** Copies the video into the phone gallery (Movies/V2P). */
    fun saveToGallery(id: String, title: String): String {
        val src = videoFile(id)
        val name = title.replace(Regex("[^\\p{L}\\p{N} _-]"), "").take(60).ifBlank { "v2p" } + "-$id.mp4"
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            val values = ContentValues().apply {
                put(MediaStore.Video.Media.DISPLAY_NAME, name)
                put(MediaStore.Video.Media.MIME_TYPE, "video/mp4")
                put(MediaStore.Video.Media.RELATIVE_PATH, Environment.DIRECTORY_MOVIES + "/V2P")
                put(MediaStore.Video.Media.IS_PENDING, 1)
            }
            val resolver = context.contentResolver
            val uri = resolver.insert(MediaStore.Video.Media.EXTERNAL_CONTENT_URI, values)
                ?: throw ApiException("Galeri tidak bisa dibuka")
            resolver.openOutputStream(uri)!!.use { out -> src.inputStream().use { it.copyTo(out) } }
            values.clear()
            values.put(MediaStore.Video.Media.IS_PENDING, 0)
            resolver.update(uri, values, null, null)
        } else {
            @Suppress("DEPRECATION")
            val dir = File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_MOVIES), "V2P").apply { mkdirs() }
            src.copyTo(File(dir, name), overwrite = true)
        }
        return "Movies/V2P/$name"
    }

    /** Share sheet for TikTok, YouTube, WhatsApp, etc. */
    fun shareIntent(id: String, title: String): Intent {
        val uri = FileProvider.getUriForFile(context, context.packageName + ".files", videoFile(id))
        val send = Intent(Intent.ACTION_SEND).apply {
            type = "video/mp4"
            putExtra(Intent.EXTRA_STREAM, uri)
            putExtra(Intent.EXTRA_TEXT, title)
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
        return Intent.createChooser(send, "Bagikan video")
    }
}
