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
