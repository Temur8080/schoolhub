#!/usr/bin/env bash
# Agent PC: install/update camera agent under /opt/schoolhub/camera-agent
# Usage:
#   WG_IP=10.67.0.4 SRC=/path/to/apps/camera-agent/python ./install-camera-agent.sh
# SRC ichida schoolhub_camera_agent/ va requirements*.txt bo‘lishi kerak.
set -euo pipefail

WG_IP="${WG_IP:?WG_IP majburiy (masalan 10.67.0.4)}"
SRC="${SRC:?SRC majburiy (camera-agent/python papkasi)}"
DEST=/opt/schoolhub/camera-agent
PORT="${STREAM_PORT:-9191}"
API_URL="${API_URL:?API_URL kerak, masalan https://<domen>/api/v1}"
# ALLOWED_CLIENTS (JSON ro‘yxat, masalan '["10.67.0.1","10.67.0.3"]') — agent HLS portiga faqat shu manzillar kira oladi.
# AGENT_TOKEN ixtiyoriy: bo‘lmasa config.json da qo‘lda to‘ldiring (Admin → Kameralar → Agent).

mkdir -p "$DEST"
# Agent root bilan emas, cheklangan tizim foydalanuvchisi bilan ishlaydi.
id schoolhub-agent >/dev/null 2>&1 || useradd --system --no-create-home --shell /usr/sbin/nologin schoolhub-agent
rsync -a --delete \
  --exclude '.venv' --exclude '__pycache__' --exclude 'config.json' --exclude 'release' \
  "$SRC"/ "$DEST"/

if [[ ! -d "$DEST/.venv" ]]; then
  python3 -m venv "$DEST/.venv"
fi
# shellcheck disable=SC1091
source "$DEST/.venv/bin/activate"
pip install -U pip wheel
if [[ -f "$DEST/requirements.txt" ]]; then
  pip install -r "$DEST/requirements.txt"
elif [[ -f "$DEST/requirements-build.txt" ]]; then
  pip install -r "$DEST/requirements-build.txt"
else
  pip install requests
fi
deactivate

if [[ ! -f "$DEST/config.json" ]]; then
  cat > "$DEST/config.json" <<EOF
{
  "apiUrl": "${API_URL}",
  "agentToken": "${AGENT_TOKEN:-PASTE_TOKEN_FROM_ADMIN}",
  "wgIp": "${WG_IP}",
  "streamPort": ${PORT},
  "streamPublicHost": "${WG_IP}",
  "heartbeatIntervalMs": 30000,
  "discoveryIntervalMs": 120000,
  "configPollIntervalMs": 15000,
  "discoveryTimeoutMs": 4000,
  "maxScanIps": 128,
  "streamWidth": 1280,
  "hlsSegmentSec": 2,
  "hlsListSize": 6,
  "enableThumbnails": true,
  "thumbnailIntervalSec": 15,
  "ffmpegPath": "ffmpeg",
  "hlsDir": "/run/schoolhub-agent/hls",
  "allowedClients": ${ALLOWED_CLIENTS:-[]},
  "verifyAllowedCallers": ${ALLOWED_CLIENTS:-["10.67.0.1"]}
}
EOF
else
  python3 - <<PY
import json
from pathlib import Path
p = Path("$DEST/config.json")
c = json.loads(p.read_text())
c["wgIp"] = "$WG_IP"
c["streamPublicHost"] = "$WG_IP"
c["streamPort"] = int("$PORT")
c["apiUrl"] = c.get("apiUrl") or "$API_URL"
p.write_text(json.dumps(c, indent=2) + "\n")
print("updated", p)
PY
fi

chown -R root:root "$DEST"
chown root:schoolhub-agent "$DEST/config.json"   # agentToken ichida — boshqalar o'qimasin
chmod 640 "$DEST/config.json"

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
UNIT_SRC="$SCRIPT_DIR/../templates/schoolhub-camera-agent.service"
install -m 644 "$UNIT_SRC" /etc/systemd/system/schoolhub-camera-agent.service
systemctl daemon-reload
systemctl enable schoolhub-camera-agent
systemctl restart schoolhub-camera-agent
sleep 2
systemctl --no-pager --full status schoolhub-camera-agent | head -20
curl -fsS "http://127.0.0.1:${PORT}/health" || curl -fsS "http://${WG_IP}:${PORT}/health" || echo "health hali tayyor emas"
echo "OK: camera-agent @ $DEST (wgIp=$WG_IP)"
