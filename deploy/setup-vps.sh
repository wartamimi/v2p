#!/usr/bin/env bash
# One-time setup of the V2P video server on a fresh Ubuntu 22.04/24.04 VPS.
#
#   curl -fsSL https://raw.githubusercontent.com/wartamimi/v2p/main/deploy/setup-vps.sh -o setup-vps.sh
#   sudo bash setup-vps.sh
#
# (For a private repo, clone it first and run: sudo bash v2p/deploy/setup-vps.sh)
# Safe to run again: it updates the code and restarts the service.
set -euo pipefail

APP_DIR=/opt/v2p
REPO_URL=${REPO_URL:-https://github.com/wartamimi/v2p.git}
SERVICE_USER=v2p

if [ "$(id -u)" -ne 0 ]; then echo "Jalankan dengan sudo"; exit 1; fi

echo "==> Swap (Remotion + Chromium need it on small VPS)"
if ! swapon --show | grep -q /swapfile; then
  fallocate -l 3G /swapfile
  chmod 600 /swapfile
  mkswap /swapfile
  swapon /swapfile
  echo '/swapfile none swap sw 0 0' >> /etc/fstab
  sysctl -w vm.swappiness=20
  echo 'vm.swappiness=20' > /etc/sysctl.d/99-v2p.conf
fi

echo "==> System packages"
apt-get update -qq
ASOUND=$(apt-cache show libasound2t64 >/dev/null 2>&1 && echo libasound2t64 || echo libasound2)
apt-get install -y -qq ca-certificates curl git ffmpeg python3 python3-venv \
  fonts-noto-core fonts-noto-color-emoji \
  libnss3 libdbus-1-3 libatk1.0-0 libgbm1 "$ASOUND" libxrandr2 libxkbcommon0 \
  libxfixes3 libxcomposite1 libxdamage1 libatk-bridge2.0-0 libpango-1.0-0 libcairo2 libcups2 \
  > /dev/null

if ! command -v node >/dev/null || [ "$(node -v | cut -d. -f1 | tr -d v)" -lt 22 ]; then
  echo "==> Node.js 22"
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash - > /dev/null
  apt-get install -y -qq nodejs > /dev/null
fi

id -u "$SERVICE_USER" >/dev/null 2>&1 || useradd --system --create-home --shell /usr/sbin/nologin "$SERVICE_USER"

echo "==> Code"
if [ -d "$APP_DIR/.git" ]; then
  git -C "$APP_DIR" pull --ff-only
else
  SRC_DIR=$(cd "$(dirname "$0")/.." 2>/dev/null && pwd || true)
  if [ -n "$SRC_DIR" ] && [ -d "$SRC_DIR/.git" ] && [ "$SRC_DIR" != "$APP_DIR" ]; then
    cp -r "$SRC_DIR" "$APP_DIR"
  else
    git clone "$REPO_URL" "$APP_DIR"
  fi
fi
cd "$APP_DIR/server"

echo "==> Dependencies"
npm ci
python3 -m venv .venv
.venv/bin/pip install -q -r requirements.txt
npx remotion browser ensure

if [ ! -f .env ]; then
  cp .env.example .env
  TOKEN=$(head -c 32 /dev/urandom | base64 | tr -dc 'A-Za-z0-9' | head -c 40)
  sed -i "s|^API_TOKEN=.*|API_TOKEN=$TOKEN|" .env
  echo "PYTHON=$APP_DIR/server/.venv/bin/python" >> .env
  # Only reachable through the app's SSH login; set HOST=0.0.0.0 for direct http://IP:8080.
  sed -i "s|^HOST=.*|HOST=127.0.0.1|" .env
fi
chown -R "$SERVICE_USER":"$SERVICE_USER" "$APP_DIR"

echo "==> Service"
cat > /etc/systemd/system/v2p.service <<EOF
[Unit]
Description=V2P video server
After=network-online.target

[Service]
User=$SERVICE_USER
WorkingDirectory=$APP_DIR/server
ExecStart=/usr/bin/npx tsx src/server.ts
Restart=on-failure
RestartSec=5
Environment=NODE_ENV=production
# Keep the OS alive if a render eats too much memory.
MemoryMax=1800M

[Install]
WantedBy=multi-user.target
EOF
systemctl daemon-reload
systemctl enable --now v2p
systemctl restart v2p
sleep 3
systemctl --no-pager --lines=5 status v2p || true
echo
echo "Selesai. Cek: curl http://127.0.0.1:8080/health"
echo
echo "Langkah berikut:"
echo "  1. Isi key LLM:            sudo nano $APP_DIR/server/.env   (LLM_BASE_URL, LLM_API_KEY, LLM_MODEL)"
echo "  2. Restart server:         sudo systemctl restart v2p"
echo "  3. API token untuk aplikasi (Pengaturan > API token):"
grep '^API_TOKEN=' "$APP_DIR/server/.env" | cut -d= -f2-
echo
echo "Aplikasi login lewat SSH (Pengaturan > Login SSH), jadi port 8080 tidak perlu dibuka."
echo "Untuk alamat langsung http://IP:8080: set HOST=0.0.0.0 di .env, restart, lalu buka port 8080."
