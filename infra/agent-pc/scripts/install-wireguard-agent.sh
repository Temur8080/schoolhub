#!/usr/bin/env bash
# Agent PC: install WireGuard from a prepared conf file.
# Usage: WG_CONF=/path/to/wg0.conf ./install-wireguard-agent.sh
set -euo pipefail

CONF="${WG_CONF:-/etc/wireguard/wg0.conf}"
if [[ ! -f "$CONF" ]]; then
  echo "WG conf yo‘q: $CONF" >&2
  echo "Avval templates/wg0.conf.example ni to‘ldirib /etc/wireguard/wg0.conf ga qo‘ying" >&2
  exit 1
fi

install -m 600 "$CONF" /etc/wireguard/wg0.conf
# Wait for network before bringing tunnel up at boot
mkdir -p /etc/systemd/system/wg-quick@wg0.service.d
cat > /etc/systemd/system/wg-quick@wg0.service.d/override.conf <<'EOF'
[Unit]
After=network-online.target
Wants=network-online.target
EOF

systemctl daemon-reload
systemctl enable wg-quick@wg0
systemctl restart wg-quick@wg0
sleep 1
wg show
ping -c2 -W3 10.66.0.1 || echo "WARNING: hub 10.66.0.1 yetarli emas (Endpoint/firewall?)"
echo "OK: WireGuard"
