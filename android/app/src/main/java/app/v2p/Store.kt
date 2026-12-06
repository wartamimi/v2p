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

    // ---- SSH login (like the "Add server" screen of an SSH client)

    /** true = connect through SSH (recommended), false = direct http://IP:port. */
    var useSsh: Boolean
        get() = prefs.getBoolean("ssh", false)
        set(v) = prefs.edit().putBoolean("ssh", v).apply()

    var sshName: String
        get() = prefs.getString("ssh_name", "VPS V2P") ?: ""
        set(v) = prefs.edit().putString("ssh_name", v.trim()).apply()

    var sshHost: String
        get() = prefs.getString("ssh_host", "") ?: ""
        set(v) {
            if (v.trim() != sshHost) forgetHostKey()
            prefs.edit().putString("ssh_host", v.trim()).apply()
        }

    var sshUser: String
        get() = prefs.getString("ssh_user", "ubuntu") ?: ""
        set(v) = prefs.edit().putString("ssh_user", v.trim()).apply()

    var sshPort: Int
        get() = prefs.getInt("ssh_port", 22)
        set(v) {
            if (v != sshPort) forgetHostKey()
            prefs.edit().putInt("ssh_port", v).apply()
        }

    /** true = password, false = SSH key. */
    var sshUsePassword: Boolean
        get() = prefs.getBoolean("ssh_pw_mode", false)
        set(v) = prefs.edit().putBoolean("ssh_pw_mode", v).apply()

    /** Port of the V2P server on the VPS (PORT in /opt/v2p/server/.env). */
    var sshRemotePort: Int
        get() = prefs.getInt("ssh_remote_port", 8080)
        set(v) = prefs.edit().putInt("ssh_remote_port", v).apply()

    var sshTimeout: Int
        get() = prefs.getInt("ssh_timeout", 15)
        set(v) = prefs.edit().putInt("ssh_timeout", v).apply()

    var sshKeepalive: Int
        get() = prefs.getInt("ssh_keepalive", 30)
        set(v) = prefs.edit().putInt("ssh_keepalive", v).apply()

    /** Saved SSH password, encrypted with the Android Keystore. Empty = none. */
    var sshPassword: String
        get() = prefs.getString("ssh_pw", null)?.let { runCatching { String(Secrets.decrypt(it)) }.getOrNull() } ?: ""
        set(v) = prefs.edit().apply {
            if (v.isEmpty()) remove("ssh_pw") else putString("ssh_pw", Secrets.encrypt(v.toByteArray()))
        }.apply()

    val hasSshKey get() = prefs.contains("ssh_key")

    /** Public key line to paste into ~/.ssh/authorized_keys on the VPS. */
    val sshPublicKey get() = prefs.getString("ssh_pub", "") ?: ""

    private val sshPrivateKey: ByteArray?
        get() = prefs.getString("ssh_key", null)?.let { runCatching { Secrets.decrypt(it) }.getOrNull() }

    /** Makes a new key pair on the phone. The private key never leaves the app. */
    fun generateSshKey() {
        val (priv, pub) = SshTunnel.generateKey("v2p-android")
        prefs.edit().putString("ssh_key", Secrets.encrypt(priv)).putString("ssh_pub", pub).apply()
        SshTunnel.close()
    }

    /** Host key of the VPS remembered on the first connect. */
    val sshHostKey: String? get() = prefs.getString("ssh_hostkey", null)

    fun forgetHostKey() {
        prefs.edit().remove("ssh_hostkey").apply()
        SshTunnel.close()
    }

    fun sshConfig() = SshConfig(
        host = sshHost,
        port = sshPort,
        user = sshUser,
        usePassword = sshUsePassword,
        password = sshPassword.ifEmpty { null },
        privateKey = sshPrivateKey,
        remotePort = sshRemotePort,
        timeoutSec = sshTimeout,
        keepaliveSec = sshKeepalive,
        knownHostKey = sshHostKey,
        onNewHostKey = { prefs.edit().putString("ssh_hostkey", it).apply() },
    )

    val configured get() = token.isNotBlank() && (if (useSsh) sshHost.isNotBlank() else serverUrl.isNotBlank())

    fun api() = if (useSsh) Api({ SshTunnel.open(sshConfig()) }, token) else Api(serverUrl, token)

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
