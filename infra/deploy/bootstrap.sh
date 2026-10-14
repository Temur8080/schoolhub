#!/usr/bin/env bash
set -euo pipefail

APP_DIR=/opt/mcontrol
DOMAIN=mcontrol.uz

export DEBIAN_FRONTEND=noninteractive

if ! swapon --show | grep -q .; then
  fallocate -l 2G /swapfile || dd if=/dev/zero of=/swapfile bs=1M count=2048
  chmod 600 /swapfile
  mkswap /swapfile
  swapon /swapfile
  grep -q '/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

apt-get update -y
apt-get install -y curl ca-certificates gnupg ufw nginx certbot python3-certbot-nginx postgresql postgresql-contrib build-essential python3 git

if ! command -v node >/dev/null 2>&1; then
  curl -fsSL https://deb.nodesource.com/setup_20.x | bash -
  apt-get install -y nodejs
fi

npm install -g pm2

# Postgres role/db
sudo -u postgres psql -tc "SELECT 1 FROM pg_roles WHERE rolname='mcontrol'" | grep -q 1 || \
  sudo -u postgres psql -c "CREATE USER mcontrol WITH PASSWORD 'MControlDb_2026!Secure';"
sudo -u postgres psql -tc "SELECT 1 FROM pg_database WHERE datname='mcontrol'" | grep -q 1 || \
  sudo -u postgres psql -c "CREATE DATABASE mcontrol OWNER mcontrol;"
sudo -u postgres psql -c "ALTER USER mcontrol WITH PASSWORD 'MControlDb_2026!Secure';"
sudo -u postgres psql -c "GRANT ALL PRIVILEGES ON DATABASE mcontrol TO mcontrol;"

mkdir -p /var/www/certbot
mkdir -p "$APP_DIR"

# Nginx site (HTTP template; re-apply cert immediately if already issued)
cp "$APP_DIR/infra/deploy/nginx-mcontrol.conf" /etc/nginx/sites-available/mcontrol
ln -sfn /etc/nginx/sites-available/mcontrol /etc/nginx/sites-enabled/mcontrol
rm -f /etc/nginx/sites-enabled/default
nginx -t
systemctl enable nginx
systemctl reload nginx
if [ -f "/etc/letsencrypt/live/${DOMAIN}/fullchain.pem" ]; then
  certbot --nginx -d "$DOMAIN" -d "www.${DOMAIN}" --non-interactive --agree-tos \
    --register-unsafely-without-email --redirect || true
  nginx -t && systemctl reload nginx || true
fi

ufw allow OpenSSH || true
ufw allow 'Nginx Full' || true
ufw --force enable || true

echo "BOOTSTRAP_OK"
