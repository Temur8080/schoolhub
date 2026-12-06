#!/usr/bin/env bash
set -euo pipefail

APP_DIR=/opt/schoolhub
: "${DOMAIN:?DOMAIN kerak}"
: "${DB_NAME:=schoolhub}"
: "${DB_PASS:?DB_PASS kerak}"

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

# Postgres role/db (parol env dan, skriptda saqlanmaydi)
sudo -u postgres psql -tc "SELECT 1 FROM pg_roles WHERE rolname='${DB_NAME}'" | grep -q 1 || \
  sudo -u postgres psql -c "CREATE USER ${DB_NAME} WITH PASSWORD '${DB_PASS}';"
sudo -u postgres psql -tc "SELECT 1 FROM pg_database WHERE datname='${DB_NAME}'" | grep -q 1 || \
  sudo -u postgres psql -c "CREATE DATABASE ${DB_NAME} OWNER ${DB_NAME};"
sudo -u postgres psql -c "ALTER USER ${DB_NAME} WITH PASSWORD '${DB_PASS}';"
sudo -u postgres psql -c "GRANT ALL PRIVILEGES ON DATABASE ${DB_NAME} TO ${DB_NAME};"

mkdir -p /var/www/certbot
mkdir -p "$APP_DIR"

# Nginx site (HTTP template; re-apply cert immediately if already issued)
sed "s/__DOMAIN__/${DOMAIN}/g" "$APP_DIR/infra/deploy/nginx-schoolhub.conf" > /etc/nginx/sites-available/schoolhub
ln -sfn /etc/nginx/sites-available/schoolhub /etc/nginx/sites-enabled/schoolhub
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
