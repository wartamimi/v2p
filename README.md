# V2P

Aplikasi pribadi untuk membuat video cerita animasi (gaya kartun 3D + motion graphic) untuk YouTube Shorts dan TikTok, lengkap dengan suara narator, subtitle per kata, musik, dan sound effect.

## Isi repo

| Folder | Isi |
|---|---|
| `server/` | Mesin pembuat video (Node + Remotion). Jalan di VPS atau GitHub Actions. |
| `server/remotion/` | Desain video: gerakan kamera, judul pembuka, subtitle gaya TikTok, label penekanan, progress bar. |
| `deploy/` | Skrip pemasangan VPS sekali jalan. |
| `android/` | Aplikasi Android (Kotlin + Jetpack Compose). APK debug dibuat oleh GitHub Actions. |

## Alur kerja mesin

1. **Cerita**: DeepSeek/GPT (API apa pun yang kompatibel OpenAI) menulis cerita dengan pola pembuka yang memancing rasa penasaran → kejadian makin seru → twist, lalu memecahnya jadi 8–12 adegan.
2. **Suara**: Microsoft Edge TTS (gratis). Bahasa: Indonesia, Melayu, Melayu Brunei (naskah gaya Brunei, suara Melayu), Inggris. Timing per kata dipakai untuk subtitle.
3. **Gambar**: satu gambar kartun 3D per adegan, tokoh utama dideskripsikan sama di tiap adegan supaya konsisten. Default Pollinations (gratis, tanpa key), bisa diganti API gambar lain.
4. **Render**: Remotion menyusun semuanya jadi MP4 1080×1920, 30 fps.

## Mencoba tanpa VPS (GitHub Actions)

Tab **Actions → Render video → Run workflow**. Kosongkan topik untuk merender contoh bawaan, atau isi topik agar AI menulis cerita baru. Videonya ada di bagian **Artifacts** di halaman hasil run.

Untuk topik baru, isi dulu **Settings → Secrets and variables → Actions → New repository secret**:

| Secret | Contoh |
|---|---|
| `LLM_BASE_URL` | `https://api.deepseek.com` |
| `LLM_API_KEY` | key DeepSeek Anda |
| `LLM_MODEL` | `deepseek-chat` |
| `LLM2_BASE_URL`, `LLM2_API_KEY`, `LLM2_MODEL` | opsional, cadangan bila yang pertama gagal |

## Memasang di VPS (Ubuntu 22.04 / 24.04)

```bash
git clone https://github.com/wartamimi/v2p.git
sudo bash v2p/deploy/setup-vps.sh
sudo nano /opt/v2p/server/.env      # isi LLM_API_KEY dll
sudo systemctl restart v2p
curl http://localhost:8080/health
```

Mau login VPS pakai SSH key, bukan password? Ikuti [deploy/SSH-KEY.md](deploy/SSH-KEY.md).

Skrip itu menambah swap 3 GB, memasang Node 22, FFmpeg, Python (edge-tts), font Noto, Chromium untuk Remotion, lalu menjalankan server sebagai service `v2p`. API token untuk aplikasi Android dicetak di akhir dan tersimpan di `.env`.

Membuat satu video langsung dari terminal VPS:

```bash
cd /opt/v2p/server
sudo -u v2p npx tsx src/cli.ts --topic "Kenapa tukang parkir selalu muncul tiba-tiba" --lang id --out out/video.mp4
```

## API untuk aplikasi Android

Semua butuh header `Authorization: Bearer <API_TOKEN>`.

| | |
|---|---|
| `POST /api/jobs` | `{"topic": "...", "language": "id", "durationSec": 60}` atau `{"script": "...", ...}` → `{"id"}` |
| `GET /api/jobs/:id` | status, langkah, progres 0–1 |
| `GET /api/jobs/:id/video` | file MP4 |
| `GET /api/options` | daftar bahasa dan suara |

## Aplikasi Android

APK dibuat otomatis oleh workflow **Android APK** setiap ada perubahan di `android/`.

- Setelah masuk `main`: buka halaman **Releases → APK Android terbaru** di HP, unduh `V2P-debug.apk`, lalu pasang (izinkan "pasang dari sumber tak dikenal").
- Dari branch lain: APK ada di bagian **Artifacts** pada hasil run (berbentuk zip).

Saat pertama dibuka, isi **alamat server** (mis. `http://IP-VPS:8080`) dan **API token** dari `.env`. Setelah itu:

1. **Buat video**: tulis topik (AI menulis cerita) atau tempel naskah sendiri, pilih bahasa, suara, durasi, gaya gambar, dan musik.
2. Progres tampil langsung; aplikasi boleh ditutup karena proses berjalan di server.
3. Setelah selesai, video otomatis diunduh ke HP. Putar, simpan ke galeri (`Movies/V2P`), atau **Bagikan** ke TikTok/YouTube/WhatsApp.

APK ditandatangani dengan kunci debug tetap (`android/app/debug.keystore`), jadi APK baru bisa dipasang menimpa yang lama tanpa menghapus aplikasi.

## Sound effect dan musik

Saat pertama jalan, mesin membuat SFX dasar (whoosh, pop, ding, boom, tick) dan musik latar sederhana dengan FFmpeg. Untuk hasil lebih bagus, taruh file `.mp3` bebas royalti Anda sendiri di `server/assets/music/` (dipilih acak) dan ganti file di `server/assets/sfx/` dengan nama yang sama.

## Lisensi Remotion

Remotion gratis untuk perorangan dan tim kecil. Lihat https://www.remotion.dev/license.
