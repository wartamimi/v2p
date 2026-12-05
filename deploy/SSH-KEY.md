# Login VPS pakai SSH key (tanpa password)

Setelah ini, masuk ke VPS cukup `ssh user@IP-VPS` tanpa mengetik password, dan
orang lain tidak bisa lagi menebak password VPS kamu. Urutannya dibuat supaya
kamu **tidak terkunci**: login password baru dimatikan setelah login pakai key
terbukti berhasil.

## 1. Buat SSH key di komputer kamu (sekali saja)

Windows (PowerShell), Mac, atau Linux, perintahnya sama:

```
ssh-keygen -t ed25519 -C "laptop-saya"
```

Tekan Enter untuk lokasi default. Passphrase boleh diisi (lebih aman) atau
dikosongkan. Hasilnya dua file di folder `.ssh` di home kamu:

- `id_ed25519` = **private key**. Rahasia, jangan pernah dikirim ke siapa pun.
- `id_ed25519.pub` = **public key**. Ini yang dipasang di VPS.

Lihat isi public key:

```
# Windows PowerShell
Get-Content $env:USERPROFILE\.ssh\id_ed25519.pub
# Mac / Linux
cat ~/.ssh/id_ed25519.pub
```

Hasilnya satu baris, mulai dengan `ssh-ed25519 AAAA...`. Copy baris itu.

## 2. Pasang public key di VPS

Masuk ke VPS seperti biasa (pakai password), lalu:

```
curl -fsSL https://raw.githubusercontent.com/wartamimi/v2p/main/deploy/setup-ssh-key.sh -o setup-ssh-key.sh
sudo bash setup-ssh-key.sh add "ssh-ed25519 AAAA... laptop-saya"
```

Key dipasang untuk user yang menjalankan `sudo`. Kalau kamu login sebagai
`root`, key dipasang untuk `root`. Untuk user lain, tambahkan namanya di akhir:
`... add "ssh-ed25519 AAAA..." ubuntu`.

## 3. Tes login pakai key (JANGAN tutup sesi VPS yang lama)

Buka terminal **baru** di komputer kamu:

```
ssh root@IP-VPS
```

Kalau langsung masuk tanpa ditanya password VPS (passphrase key boleh
ditanya), berarti berhasil.

## 4. Matikan login password

Masih di VPS:

```
sudo bash setup-ssh-key.sh lock
```

Skrip menolak jalan kalau belum ada key terpasang, dan membatalkan diri kalau
konfigurasi SSH tidak valid. Tes sekali lagi dari terminal baru, baru tutup
sesi lama.

## Aplikasi V2P di HP: login pakai SSH

Aplikasi V2P bisa login ke VPS sendiri, seperti aplikasi SSH client. Server V2P
lalu dipakai **di dalam** sambungan SSH, jadi port 8080 tidak perlu dibuka ke
internet.

1. Buka aplikasi > **Pengaturan** > **Login SSH**.
2. Isi **Host** (IP VPS), **Username** (`ubuntu`), **Port** `22`.
3. Pilih **SSH key** > **Buat SSH key**. Private key dibuat dan disimpan di HP
   (terenkripsi Android Keystore), tidak pernah dikirim ke mana pun.
4. Tekan **Salin perintah VPS**, lalu jalankan perintah itu di VPS dari sesi
   yang sudah login (setelah mengunduh `setup-ssh-key.sh` seperti di langkah 2).
5. Isi **API token** (`API_TOKEN` di `/opt/v2p/server/.env`), lalu
   **Simpan dan sambungkan**.

Mode **Password** juga ada (disimpan terenkripsi), tapi tidak bisa dipakai lagi
setelah `setup-ssh-key.sh lock`.

Setelah aplikasi tersambung lewat SSH, port 8080 bisa ditutup: di
`/opt/v2p/server/.env` ubah `HOST=0.0.0.0` jadi `HOST=127.0.0.1` (tambahkan
barisnya kalau belum ada), lalu `sudo systemctl restart v2p`. Kalau pernah
menjalankan `ufw allow 8080/tcp`, hapus dengan `sudo ufw delete allow 8080/tcp`.

Pertama kali tersambung, aplikasi mengingat kunci server VPS. Kalau kunci itu
berubah, aplikasi menolak login (melindungi dari penyadapan). Kalau VPS memang
dipasang ulang, tekan **Lupakan kunci server** di Pengaturan.

## Opsional: singkatan `ssh v2p`

Tambahkan ke file `~/.ssh/config` di komputer kamu:

```
Host v2p
    HostName IP-VPS
    User root
    IdentityFile ~/.ssh/id_ed25519
```

Setelah itu cukup `ssh v2p`.

## Kalau terkunci

Buka **console web** di panel provider VPS (biasanya ada tombol "Console" /
"VNC"), login, lalu jalankan:

```
sudo bash setup-ssh-key.sh unlock
```

(Kalau file skripnya tidak ada, download dulu dengan perintah `curl` di
langkah 2.) Login password aktif lagi, ulangi dari langkah 2.

## Ganti komputer / tambah HP

Ulangi langkah 1 di perangkat baru, lalu langkah 2 dengan public key barunya
(boleh dijalankan walau sudah `lock`, dari sesi yang sudah masuk pakai key).
Di HP Android, aplikasi seperti Termux (`pkg install openssh`) atau JuiceSSH
bisa membuat key sendiri.
