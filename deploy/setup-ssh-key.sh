#!/usr/bin/env bash
# Ganti login VPS dari password ke SSH key, tanpa risiko terkunci.
# Panduan lengkap: deploy/SSH-KEY.md
#
# Langkah 1 - pasang public key (login password MASIH aktif):
#   sudo bash setup-ssh-key.sh add "ssh-ed25519 AAAA... nama@laptop"   [user]
# Langkah 2 - setelah login pakai key BERHASIL di terminal lain, matikan password:
#   sudo bash setup-ssh-key.sh lock
# Darurat (lewat console web provider VPS) - nyalakan lagi login password:
#   sudo bash setup-ssh-key.sh unlock
set -euo pipefail

DROPIN=/etc/ssh/sshd_config.d/00-v2p-keys-only.conf

die() { echo "!! $*" >&2; exit 1; }
[ "$(id -u)" -eq 0 ] || die "Jalankan dengan sudo"

# Cek konfigurasi efektif (output disimpan dulu: grep -q + pipefail bisa salah baca).
sshd_has() { local cfg; cfg=$(sshd -T 2>/dev/null) || return 1; grep -qi "^$1\$" <<<"$cfg"; }

home_of() { getent passwd "$1" | cut -d: -f6; }

reload_ssh() {
  sshd -t || die "Konfigurasi SSH tidak valid, tidak di-reload"
  systemctl reload ssh 2>/dev/null || systemctl reload sshd 2>/dev/null \
    || systemctl restart ssh 2>/dev/null || systemctl restart sshd
}

ensure_include() {
  # Ubuntu 22.04+ sudah punya baris Include ini; versi lama mungkin belum.
  mkdir -p /etc/ssh/sshd_config.d
  if ! grep -Eq '^\s*Include\s+/etc/ssh/sshd_config\.d/\*\.conf' /etc/ssh/sshd_config; then
    sed -i '1i Include /etc/ssh/sshd_config.d/*.conf' /etc/ssh/sshd_config
  fi
}

cmd_add() {
  local key="${1:-}" user="${2:-${SUDO_USER:-root}}"
  [ -n "$key" ] || die "Pakai: sudo bash $0 add \"<isi file .pub>\" [user]"
  case "$key" in *PRIVATE*) die "Itu PRIVATE key. Yang dipasang di VPS hanya public key (.pub)";; esac
  id -u "$user" >/dev/null 2>&1 || die "User '$user' tidak ada"

  local tmp; tmp=$(mktemp)
  printf '%s\n' "$key" > "$tmp"
  ssh-keygen -l -f "$tmp" >/dev/null 2>&1 || { rm -f "$tmp"; die "Bukan public key SSH yang valid"; }
  rm -f "$tmp"

  local home dir file
  home=$(home_of "$user"); dir="$home/.ssh"; file="$dir/authorized_keys"
  install -d -m 700 -o "$user" -g "$(id -gn "$user")" "$dir"
  touch "$file"
  if grep -qF "$key" "$file"; then
    echo "==> Key sudah terpasang untuk $user"
  else
    printf '%s\n' "$key" >> "$file"
    echo "==> Key dipasang untuk user $user ($file)"
  fi
  chown "$user":"$(id -gn "$user")" "$file"
  chmod 600 "$file"

  # Pastikan login pakai key diizinkan (default Ubuntu sudah yes).
  ensure_include
  sshd_has 'pubkeyauthentication yes' || {
    echo "PubkeyAuthentication yes" > /etc/ssh/sshd_config.d/01-v2p-pubkey.conf
    reload_ssh
  }

  # Public IP as the internet sees it (cloud VPS often only know their internal 10.x / 172.x address).
  local ip; ip=$(curl -fsS -4 --max-time 5 https://api.ipify.org 2>/dev/null || true)
  echo
  echo "Sekarang tes login pakai key (JANGAN tutup sesi ini dulu):"
  echo "  - Aplikasi V2P: Pengaturan > Login SSH, Host ${ip:-<IP publik VPS>}, user $user."
  echo "  - Atau terminal baru: ssh $user@${ip:-<IP publik VPS>}"
  echo "Pakai IP publik yang sama dengan yang kamu pakai untuk login sekarang, bukan alamat 10.x / 172.x."
  echo "Kalau masuk tanpa ditanya password VPS, lanjut: sudo bash $0 lock"
}

cmd_lock() {
  local found=0 f
  for f in /root/.ssh/authorized_keys /home/*/.ssh/authorized_keys; do
    [ -s "$f" ] && found=1
  done
  [ "$found" -eq 1 ] || die "Belum ada public key terpasang. Jalankan 'add' dulu, kalau tidak kamu akan terkunci"

  ensure_include
  cat > "$DROPIN" <<'EOF'
# Dibuat oleh v2p deploy/setup-ssh-key.sh - hanya login pakai SSH key.
# File 00- dibaca paling awal, jadi menang atas 50-cloud-init.conf.
PasswordAuthentication no
KbdInteractiveAuthentication no
ChallengeResponseAuthentication no
PermitRootLogin prohibit-password
PubkeyAuthentication yes
EOF
  sshd -t || { rm -f "$DROPIN"; die "Konfigurasi SSH tidak valid, dibatalkan (tidak ada yang berubah)"; }
  reload_ssh
  if sshd_has 'passwordauthentication no'; then
    echo "==> Login password DIMATIKAN. Sekarang hanya bisa masuk pakai SSH key."
    echo "    Jangan tutup sesi ini sebelum kamu cek sekali lagi login pakai key di terminal baru."
  else
    die "Masih ada konfigurasi lain yang menyalakan password. Cek: sshd -T | grep -i password"
  fi
}

cmd_unlock() {
  rm -f "$DROPIN"
  reload_ssh
  echo "==> Login password dinyalakan lagi (aturan default sistem berlaku)."
}

case "${1:-}" in
  add)    shift; cmd_add "$@" ;;
  lock)   cmd_lock ;;
  unlock) cmd_unlock ;;
  *) sed -n '2,10p' "$0"; exit 1 ;;
esac
