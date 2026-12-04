#!/usr/bin/env bash
# Agent PC health check (root yoki user).
set -euo pipefail

WG_IP="${WG_IP:-}"
PORT="${STREAM_PORT:-9191}"

echo "=== hostname ==="
hostname
echo "=== wireguard ==="
wg show 2>/dev/null || echo "wg yo‘q"
ping -c1 -W2 10.67.0.1 >/dev/null && echo "hub ping: OK" || echo "hub ping: FAIL"
echo "=== services ==="
systemctl is-active wg-quick@wg0 2>/dev/null || true
systemctl is-active schoolhub-camera-agent 2>/dev/null || true
echo "=== health ==="
if [[ -n "$WG_IP" ]]; then
  curl -fsS --connect-timeout 3 "http://${WG_IP}:${PORT}/health" && echo || echo "health FAIL $WG_IP"
else
  curl -fsS --connect-timeout 3 "http://127.0.0.1:${PORT}/health" && echo || echo "health FAIL localhost"
fi
echo "=== kiosk ==="
pgrep -a firefox | head -3 || echo "firefox yo‘q"
pgrep -a Xorg | head -1 || echo "Xorg yo‘q"
echo "=== config wgIp ==="
python3 - <<'PY' 2>/dev/null || true
import json
from pathlib import Path
p = Path("/opt/schoolhub/camera-agent/config.json")
if p.exists():
    c = json.loads(p.read_text())
    print({k: c.get(k) for k in ("apiUrl", "wgIp", "streamPublicHost", "streamPort")})
else:
    print("config.json yo‘q")
PY
echo "DONE"
