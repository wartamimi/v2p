package app.v2p

import com.jcraft.jsch.HostKey
import com.jcraft.jsch.HostKeyRepository
import com.jcraft.jsch.JSch
import com.jcraft.jsch.JSchException
import com.jcraft.jsch.KeyPair
import com.jcraft.jsch.Session
import com.jcraft.jsch.UIKeyboardInteractive
import com.jcraft.jsch.UserInfo
import java.io.ByteArrayOutputStream
import java.security.MessageDigest
import java.util.Base64

/** One saved VPS login, like the "Add server" screen of an SSH client. */
data class SshConfig(
    val host: String,
    val port: Int,
    val user: String,
    val usePassword: Boolean,
    val password: String?, // plain text, only kept in memory
    val privateKey: ByteArray?, // OpenSSH / PEM private key, only kept in memory
    val remotePort: Int, // port of the V2P server on the VPS (PORT in .env)
    val timeoutSec: Int,
    val keepaliveSec: Int,
    /** Server host key saved on the first successful connect ("type base64"), null = not yet known. */
    val knownHostKey: String?,
    val onNewHostKey: (String) -> Unit,
) {
    /** Changes to any of these need a new SSH session. */
    val signature get() = listOf(host, port, user, usePassword, password, privateKey?.contentHashCode(), remotePort).hashCode()
}

class HostKeyChangedException : ApiException(
    "Kunci server VPS berubah sejak login terakhir. Kalau kamu tidak memasang ulang VPS, jangan lanjut " +
        "(bisa jadi ada yang menyadap). Kalau memang dipasang ulang, tekan \"Lupakan kunci server\" di Pengaturan.",
)

/**
 * Keeps one SSH session open to the VPS and forwards a local port on the phone to the V2P server
 * on the VPS (127.0.0.1:remotePort), so the app talks to http://127.0.0.1:<local>/ and everything
 * travels inside SSH. The API port never has to be open to the internet.
 */
object SshTunnel {
    private var session: Session? = null
    private var localPort = 0
    private var signature = 0

    /** Base URL for [Api]. Blocking: call from a background thread. Reconnects when needed. */
    @Synchronized
    fun open(cfg: SshConfig): String {
        val s = session
        if (s != null && s.isConnected && signature == cfg.signature) return "http://127.0.0.1:$localPort"
        close()
        if (cfg.host.isBlank() || cfg.user.isBlank()) throw ApiException("Host dan username SSH belum diisi di Pengaturan")
        val jsch = JSch()
        jsch.hostKeyRepository = TrustOnFirstUse(cfg)
        if (!cfg.usePassword) {
            val key = cfg.privateKey ?: throw ApiException("Belum ada SSH key. Buat dulu di Pengaturan.")
            jsch.addIdentity("v2p-android", key, null, null)
        }
        val sess = jsch.getSession(cfg.user.trim(), cfg.host.trim(), cfg.port)
        sess.setConfig("StrictHostKeyChecking", "yes")
        if (cfg.usePassword) {
            val pw = cfg.password ?: throw ApiException("Password SSH belum diisi di Pengaturan")
            sess.setPassword(pw)
            sess.userInfo = PasswordInfo(pw)
            sess.setConfig("PreferredAuthentications", "password,keyboard-interactive")
        } else {
            sess.setConfig("PreferredAuthentications", "publickey")
        }
        sess.serverAliveInterval = cfg.keepaliveSec.coerceAtLeast(5) * 1000
        sess.serverAliveCountMax = 3
        try {
            sess.connect(cfg.timeoutSec.coerceAtLeast(5) * 1000)
            localPort = sess.setPortForwardingL("127.0.0.1", 0, "127.0.0.1", cfg.remotePort)
        } catch (e: JSchException) {
            sess.disconnect()
            throw friendly(e, cfg)
        }
        session = sess
        signature = cfg.signature
        return "http://127.0.0.1:$localPort"
    }

    @Synchronized
    fun close() {
        session?.disconnect()
        session = null
    }

    /** New RSA 3072 key pair: private key (PEM) + public key line for authorized_keys. */
    fun generateKey(comment: String): Pair<ByteArray, String> {
        val kp = KeyPair.genKeyPair(JSch(), KeyPair.RSA, 3072)
        val priv = ByteArrayOutputStream().also { kp.writePrivateKey(it) }.toByteArray()
        val pub = ByteArrayOutputStream().also { kp.writePublicKey(it, comment) }.toString().trim()
        kp.dispose()
        return priv to pub
    }

    /** "SHA256:..." like ssh-keygen -lf shows it. */
    fun fingerprint(hostKey: String): String {
        val blob = Base64.getDecoder().decode(hostKey.substringAfter(' '))
        val hash = MessageDigest.getInstance("SHA-256").digest(blob)
        return "SHA256:" + Base64.getEncoder().withoutPadding().encodeToString(hash)
    }

    private fun friendly(e: JSchException, cfg: SshConfig): Exception {
        val m = e.message.orEmpty()
        val cause = e.cause
        return when {
            m.contains("HostKey has been changed") || m.contains("reject HostKey") -> HostKeyChangedException()
            m.contains("Auth fail") || m.contains("Auth cancel") || m.contains("Too many authentication failures") ->
                ApiException(
                    if (cfg.usePassword) "Login SSH ditolak. Cek username dan password (login password mungkin sudah dimatikan di VPS)."
                    else "Login SSH ditolak. Pastikan public key dari aplikasi sudah dipasang di VPS untuk user ${cfg.user}.",
                )
            m.contains("PortForwardingL") -> ApiException("SSH tersambung, tapi port ${cfg.remotePort} tidak bisa dibuka.")
            cause is java.net.UnknownHostException -> ApiException("Host ${cfg.host} tidak ditemukan.")
            cause is java.net.ConnectException || cause is java.net.SocketTimeoutException || m.contains("timeout") ->
                ApiException("VPS tidak bisa dihubungi lewat SSH (${cfg.host}:${cfg.port}). Cek host, port dan internet.")
            else -> ApiException("SSH gagal: $m")
        }
    }

    /** Accepts the server's key the first time and remembers it; refuses a different key later. */
    private class TrustOnFirstUse(private val cfg: SshConfig) : HostKeyRepository {
        override fun check(host: String?, key: ByteArray): Int {
            val b64 = Base64.getEncoder().encodeToString(key)
            val known = cfg.knownHostKey
            if (known == null) {
                cfg.onNewHostKey("${keyType(key)} $b64")
                return HostKeyRepository.OK
            }
            return if (known.substringAfter(' ') == b64) HostKeyRepository.OK else HostKeyRepository.CHANGED
        }

        private fun keyType(key: ByteArray): String {
            val len = ((key[0].toInt() and 0xff) shl 24) or ((key[1].toInt() and 0xff) shl 16) or
                ((key[2].toInt() and 0xff) shl 8) or (key[3].toInt() and 0xff)
            return String(key, 4, len)
        }

        override fun add(hostkey: HostKey?, ui: UserInfo?) {}
        override fun remove(host: String?, type: String?) {}
        override fun remove(host: String?, type: String?, key: ByteArray?) {}
        override fun getKnownHostsRepositoryID() = "v2p"
        override fun getHostKey(): Array<HostKey> = emptyArray()
        override fun getHostKey(host: String?, type: String?): Array<HostKey> = emptyArray()
    }

    /** Answers keyboard-interactive password prompts (some servers only offer that). */
    private class PasswordInfo(private val pw: String) : UserInfo, UIKeyboardInteractive {
        private var tries = 0 // answer once, so a wrong password fails fast instead of looping
        override fun getPassphrase(): String? = null
        override fun getPassword() = pw
        override fun promptPassword(message: String?) = tries++ == 0
        override fun promptPassphrase(message: String?) = false
        override fun promptYesNo(message: String?) = false
        override fun showMessage(message: String?) {}
        override fun promptKeyboardInteractive(
            destination: String?, name: String?, instruction: String?, prompt: Array<out String>?, echo: BooleanArray?,
        ): Array<String>? = if (tries++ == 0) prompt?.map { pw }?.toTypedArray() else null
    }
}
