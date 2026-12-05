package app.v2p

import android.widget.MediaController
import android.widget.Toast
import android.widget.VideoView
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.Download
import androidx.compose.material.icons.filled.Error
import androidx.compose.material.icons.filled.HourglassTop
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.SaveAlt
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material.icons.filled.Share
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ExposedDropdownMenuBox
import androidx.compose.material3.ExposedDropdownMenuDefaults
import androidx.compose.material3.ExtendedFloatingActionButton
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.MenuAnchorType
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SegmentedButton
import androidx.compose.material3.SegmentedButtonDefaults
import androidx.compose.material3.SingleChoiceSegmentedButtonRow
import androidx.compose.material3.Slider
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlin.math.roundToInt

private fun Throwable.friendly(): String = when (this) {
    is ApiException -> message ?: "Gagal"
    is java.net.ConnectException, is java.net.SocketTimeoutException, is java.net.UnknownHostException ->
        "Server tidak bisa dihubungi. Cek alamat server dan pastikan VPS menyala."
    else -> message ?: javaClass.simpleName
}

private val languageNames = mapOf(
    "id" to "Indonesia", "ms" to "Melayu", "bn" to "Melayu Brunei", "en" to "English",
)

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun Bar(title: String, onBack: (() -> Unit)? = null, actions: @Composable () -> Unit = {}) {
    TopAppBar(
        title = { Text(title) },
        navigationIcon = {
            if (onBack != null) IconButton(onClick = onBack) { Icon(Icons.AutoMirrored.Filled.ArrowBack, "Kembali") }
        },
        actions = { actions() },
    )
}

// ---------------------------------------------------------------- Home

@Composable
fun HomeScreen(store: Store, refreshKey: Int, onCreate: () -> Unit, onOpen: (String) -> Unit, onSettings: () -> Unit) {
    var jobs by remember { mutableStateOf<List<Job>?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var reload by remember { mutableStateOf(0) }

    LaunchedEffect(refreshKey, reload) {
        // Keep refreshing while something is rendering.
        while (true) {
            try {
                jobs = store.api().jobs()
                error = null
            } catch (e: Exception) {
                error = e.friendly()
            }
            if (jobs?.any { it.active } != true) break
            delay(4000)
        }
    }

    Scaffold(
        topBar = {
            Bar("V2P") {
                IconButton(onClick = { reload++ }) { Icon(Icons.Default.Refresh, "Muat ulang") }
                IconButton(onClick = onSettings) { Icon(Icons.Default.Settings, "Pengaturan") }
            }
        },
        floatingActionButton = {
            ExtendedFloatingActionButton(onClick = onCreate, icon = { Icon(Icons.Default.Add, null) }, text = { Text("Buat video") })
        },
    ) { pad ->
        Box(Modifier.padding(pad).fillMaxSize()) {
            val list = jobs
            when {
                list == null && error == null -> CircularProgressIndicator(Modifier.align(Alignment.Center))
                list.isNullOrEmpty() -> Column(
                    Modifier.align(Alignment.Center).padding(32.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                ) {
                    Text(error ?: "Belum ada video. Tekan \"Buat video\" untuk mulai.", style = MaterialTheme.typography.bodyLarge)
                }
                else -> LazyColumn(
                    contentPadding = PaddingValues(16.dp, 8.dp, 16.dp, 96.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    if (error != null) item { Text(error!!, color = MaterialTheme.colorScheme.error) }
                    items(list, key = { it.id }) { job -> JobRow(job, store.hasVideo(job.id)) { onOpen(job.id) } }
                }
            }
        }
    }
}

@Composable
private fun JobRow(job: Job, downloaded: Boolean, onClick: () -> Unit) {
    Card(Modifier.fillMaxWidth().clickable(onClick = onClick)) {
        Row(Modifier.padding(16.dp), verticalAlignment = Alignment.CenterVertically) {
            StateIcon(job.state)
            Spacer(Modifier.size(12.dp))
            Column(Modifier.weight(1f)) {
                Text(job.label, style = MaterialTheme.typography.titleMedium, maxLines = 2, overflow = TextOverflow.Ellipsis)
                val sub = when (job.state) {
                    "done" -> (languageNames[job.language] ?: job.language) + if (downloaded) " · tersimpan di HP" else ""
                    "failed" -> "Gagal: ${job.error ?: ""}"
                    else -> "${job.step} · ${(job.progress * 100).roundToInt()}%"
                }
                Text(sub, style = MaterialTheme.typography.bodySmall, maxLines = 1, overflow = TextOverflow.Ellipsis)
                if (job.active) {
                    Spacer(Modifier.height(6.dp))
                    LinearProgressIndicator(progress = { job.progress }, modifier = Modifier.fillMaxWidth())
                }
            }
        }
    }
}

@Composable
private fun StateIcon(state: String) = when (state) {
    "done" -> Icon(Icons.Default.CheckCircle, "Selesai", tint = MaterialTheme.colorScheme.primary)
    "failed" -> Icon(Icons.Default.Error, "Gagal", tint = MaterialTheme.colorScheme.error)
    else -> Icon(Icons.Default.HourglassTop, "Diproses")
}

// ---------------------------------------------------------------- Create

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun CreateScreen(store: Store, onBack: () -> Unit, onCreated: (String) -> Unit) {
    val scope = rememberCoroutineScope()
    var languages by remember { mutableStateOf<List<Language>>(emptyList()) }
    var ownScript by rememberSaveable { mutableStateOf(false) }
    var topic by rememberSaveable { mutableStateOf("") }
    var script by rememberSaveable { mutableStateOf("") }
    var lang by rememberSaveable { mutableStateOf(store.lastLanguage) }
    var voice by rememberSaveable { mutableStateOf<String?>(null) }
    var duration by rememberSaveable { mutableStateOf(60f) }
    var music by rememberSaveable { mutableStateOf(true) }
    var style by rememberSaveable { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    LaunchedEffect(Unit) {
        try { languages = store.api().options() } catch (e: Exception) { error = e.friendly() }
    }

    val text = if (ownScript) script else topic
    val valid = if (ownScript) script.trim().length >= 20 else topic.trim().length >= 3

    Scaffold(topBar = { Bar("Buat video", onBack) }) { pad ->
        Column(
            Modifier.padding(pad).imePadding().verticalScroll(rememberScrollState()).padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            SingleChoiceSegmentedButtonRow(Modifier.fillMaxWidth()) {
                SegmentedButton(!ownScript, { ownScript = false }, SegmentedButtonDefaults.itemShape(0, 2)) { Text("AI tulis cerita") }
                SegmentedButton(ownScript, { ownScript = true }, SegmentedButtonDefaults.itemShape(1, 2)) { Text("Naskah sendiri") }
            }

            if (ownScript) {
                OutlinedTextField(
                    script, { script = it },
                    label = { Text("Naskah narasi") },
                    supportingText = { Text("AI akan memecahnya jadi adegan dan membuat gambarnya.") },
                    minLines = 8, modifier = Modifier.fillMaxWidth(),
                )
            } else {
                OutlinedTextField(
                    topic, { topic = it },
                    label = { Text("Topik") },
                    placeholder = { Text("Kenapa tukang parkir selalu muncul tiba-tiba") },
                    minLines = 2, modifier = Modifier.fillMaxWidth(),
                )
            }

            // Language
            var langOpen by remember { mutableStateOf(false) }
            val current = languages.firstOrNull { it.code == lang }
            ExposedDropdownMenuBox(langOpen, { langOpen = it }) {
                OutlinedTextField(
                    current?.label ?: languageNames[lang] ?: lang, {}, readOnly = true,
                    label = { Text("Bahasa") },
                    trailingIcon = { ExposedDropdownMenuDefaults.TrailingIcon(langOpen) },
                    modifier = Modifier.fillMaxWidth().menuAnchor(MenuAnchorType.PrimaryNotEditable),
                )
                ExposedDropdownMenu(langOpen, { langOpen = false }) {
                    languages.forEach { l ->
                        DropdownMenuItem(text = { Text(l.label) }, onClick = { lang = l.code; voice = null; langOpen = false })
                    }
                }
            }

            // Voice
            val voices = current?.voices.orEmpty()
            if (voices.isNotEmpty()) {
                var voiceOpen by remember { mutableStateOf(false) }
                ExposedDropdownMenuBox(voiceOpen, { voiceOpen = it }) {
                    OutlinedTextField(
                        voice?.let(::voiceLabel) ?: "Otomatis", {}, readOnly = true,
                        label = { Text("Suara") },
                        trailingIcon = { ExposedDropdownMenuDefaults.TrailingIcon(voiceOpen) },
                        modifier = Modifier.fillMaxWidth().menuAnchor(MenuAnchorType.PrimaryNotEditable),
                    )
                    ExposedDropdownMenu(voiceOpen, { voiceOpen = false }) {
                        DropdownMenuItem(text = { Text("Otomatis") }, onClick = { voice = null; voiceOpen = false })
                        voices.forEach { v ->
                            DropdownMenuItem(text = { Text(voiceLabel(v)) }, onClick = { voice = v; voiceOpen = false })
                        }
                    }
                }
            }

            if (!ownScript) {
                Column {
                    Text("Durasi sekitar ${duration.roundToInt()} detik")
                    Slider(duration, { duration = (it / 10).roundToInt() * 10f }, valueRange = 30f..180f, steps = 14)
                }
            }

            OutlinedTextField(
                style, { style = it },
                label = { Text("Gaya gambar (opsional)") },
                placeholder = { Text("mis. pixar, warna cerah, suasana malam") },
                singleLine = true, modifier = Modifier.fillMaxWidth(),
            )

            Row(verticalAlignment = Alignment.CenterVertically) {
                Text("Musik latar", Modifier.weight(1f))
                Switch(music, { music = it })
            }

            error?.let { Text(it, color = MaterialTheme.colorScheme.error) }

            Button(
                enabled = valid && !busy,
                modifier = Modifier.fillMaxWidth().height(52.dp),
                onClick = {
                    busy = true
                    error = null
                    store.lastLanguage = lang
                    scope.launch {
                        try {
                            val id = store.api().create(
                                JobRequest(
                                    topic = if (ownScript) null else text.trim(),
                                    script = if (ownScript) text.trim() else null,
                                    language = lang,
                                    voice = voice,
                                    durationSec = duration.roundToInt(),
                                    music = music,
                                    style = style.trim(),
                                ),
                            )
                            onCreated(id)
                        } catch (e: Exception) {
                            error = e.friendly()
                        } finally {
                            busy = false
                        }
                    }
                },
            ) { Text(if (busy) "Mengirim…" else "Buat video") }
        }
    }
}

/** "id-ID-ArdiNeural" -> "Ardi (id-ID)" */
private fun voiceLabel(v: String): String {
    val parts = v.split("-")
    if (parts.size < 3) return v
    val name = parts.drop(2).joinToString("-").removeSuffix("Neural").removeSuffix("Multilingual")
    return "$name (${parts[0]}-${parts[1]})"
}

// ---------------------------------------------------------------- Job

@Composable
fun JobScreen(store: Store, id: String, onBack: () -> Unit) {
    val ctx = LocalContext.current
    val scope = rememberCoroutineScope()
    var job by remember { mutableStateOf<Job?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var downloaded by remember { mutableStateOf(store.hasVideo(id)) }
    var downloading by remember { mutableStateOf<Float?>(null) }

    suspend fun download() {
        downloading = 0f
        try {
            store.api().download(id, store.videoFile(id)) { downloading = it }
            downloaded = true
        } catch (e: Exception) {
            error = e.friendly()
        } finally {
            downloading = null
        }
    }

    LaunchedEffect(id) {
        while (true) {
            try {
                job = store.api().job(id)
                error = null
            } catch (e: Exception) {
                error = e.friendly()
            }
            if (job?.active == false) break
            delay(3000)
        }
        // Fetch the video automatically once it is ready.
        if (job?.state == "done" && !downloaded) download()
    }

    val j = job
    Scaffold(topBar = { Bar(j?.label ?: "Video", onBack) }) { pad ->
        Column(
            Modifier.padding(pad).verticalScroll(rememberScrollState()).padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            error?.let { Text(it, color = MaterialTheme.colorScheme.error) }
            when {
                j == null -> CircularProgressIndicator()
                j.active -> {
                    Text(j.step, style = MaterialTheme.typography.titleMedium)
                    LinearProgressIndicator(progress = { j.progress }, modifier = Modifier.fillMaxWidth())
                    Text(
                        "${(j.progress * 100).roundToInt()}% · Proses berjalan di server. Aplikasi boleh ditutup, nanti buka lagi dari daftar.",
                        style = MaterialTheme.typography.bodySmall,
                    )
                }
                j.state == "failed" -> Text("Gagal: ${j.error ?: "tidak diketahui"}", color = MaterialTheme.colorScheme.error)
                else -> {
                    if (downloaded) {
                        VideoPlayer(store.videoFile(id).absolutePath)
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            FilledTonalButton(onClick = {
                                scope.launch {
                                    val msg = try {
                                        "Tersimpan di " + kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.IO) {
                                            store.saveToGallery(id, j.label)
                                        }
                                    } catch (e: Exception) { e.friendly() }
                                    Toast.makeText(ctx, msg, Toast.LENGTH_LONG).show()
                                }
                            }, modifier = Modifier.weight(1f)) {
                                Icon(Icons.Default.SaveAlt, null); Spacer(Modifier.size(8.dp)); Text("Galeri")
                            }
                            Button(
                                onClick = { ctx.startActivity(store.shareIntent(id, j.label)) },
                                modifier = Modifier.weight(1f),
                            ) {
                                Icon(Icons.Default.Share, null); Spacer(Modifier.size(8.dp)); Text("Bagikan")
                            }
                        }
                        Text(
                            "Bagikan langsung ke TikTok, YouTube, WhatsApp, dan lainnya.",
                            style = MaterialTheme.typography.bodySmall,
                        )
                    } else {
                        val p = downloading
                        if (p != null) {
                            Text("Mengunduh video…")
                            LinearProgressIndicator(progress = { p }, modifier = Modifier.fillMaxWidth())
                        } else {
                            OutlinedButton(onClick = { scope.launch { download() } }) {
                                Icon(Icons.Default.Download, null); Spacer(Modifier.size(8.dp)); Text("Unduh video")
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun VideoPlayer(path: String) {
    AndroidView(
        modifier = Modifier.fillMaxWidth(0.8f).aspectRatio(9f / 16f),
        factory = { c ->
            VideoView(c).apply {
                setMediaController(MediaController(c).also { it.setAnchorView(this) })
                setVideoPath(path)
                setOnPreparedListener { start() }
            }
        },
        onRelease = { it.stopPlayback() },
    )
}

// ---------------------------------------------------------------- Settings

@Composable
fun SettingsScreen(store: Store, onDone: () -> Unit) {
    val scope = rememberCoroutineScope()
    var url by rememberSaveable { mutableStateOf(store.serverUrl.ifEmpty { "http://" }) }
    var token by rememberSaveable { mutableStateOf(store.token) }
    var status by remember { mutableStateOf<String?>(null) }
    var testing by remember { mutableStateOf(false) }

    Scaffold(topBar = { Bar("Pengaturan", if (store.configured) onDone else null) }) { pad ->
        Column(
            Modifier.padding(pad).imePadding().verticalScroll(rememberScrollState()).padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            Text(
                "Isi alamat server V2P di VPS dan API token yang dicetak oleh skrip pemasangan (ada juga di /opt/v2p/server/.env).",
                style = MaterialTheme.typography.bodyMedium,
            )
            OutlinedTextField(
                url, { url = it },
                label = { Text("Alamat server") },
                placeholder = { Text("http://123.45.67.89:8080") },
                singleLine = true,
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Uri),
                modifier = Modifier.fillMaxWidth(),
            )
            OutlinedTextField(
                token, { token = it },
                label = { Text("API token") },
                singleLine = true,
                visualTransformation = PasswordVisualTransformation(),
                modifier = Modifier.fillMaxWidth(),
            )
            status?.let { Text(it) }
            Button(
                enabled = !testing && url.length > 8 && token.isNotBlank(),
                modifier = Modifier.fillMaxWidth().height(52.dp),
                onClick = {
                    testing = true
                    status = "Mengecek koneksi…"
                    scope.launch {
                        try {
                            Api(url, token).options() // checks address and token together
                            store.serverUrl = url
                            store.token = token
                            status = "Tersambung."
                            onDone()
                        } catch (e: Exception) {
                            status = e.friendly()
                        } finally {
                            testing = false
                        }
                    }
                },
            ) { Text(if (testing) "Mengecek…" else "Simpan dan sambungkan") }
        }
    }
}
