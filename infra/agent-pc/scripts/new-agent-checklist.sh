#!/usr/bin/env bash
# Yangi agent PC uchun bosqichma-bosqich eslatma (Mac/laptop da ishga tushiring).
# Usage: ./new-agent-checklist.sh avtomaktab2 10.66.0.4
set -euo pipefail

NAME="${1:-avtomaktabN}"
WG_IP="${2:-10.66.0.N}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
REPO="$(cd "$ROOT/../.." && pwd)"

cat <<EOF
═══════════════════════════════════════════════════════════
 MControl Agent PC — $NAME ($WG_IP)
 Runbook: $ROOT/README.md
 Inventar: $ROOT/inventory.md
═══════════════════════════════════════════════════════════

0) Inventar
   → $ROOT/inventory.md ga qator qo‘shing: $NAME | $WG_IP | org | sana

1) VPS hub (189.74.96.25)
   ssh root@189.74.96.25
   cd /path/to/repo/infra/agent-pc/scripts   # yoki skriptni nusxalang
   ./vps-add-peer.sh ${WG_IP} ${NAME}
   → Client conf: /etc/wireguard/clients/${NAME}.conf

2) Agent PC (LAN yoki birinchi marta parol bilan)
   # SSH kalitlar, hostnamectl set-hostname ${NAME}
   scp .../install-base.sh root@AGENT:
   ssh root@AGENT 'bash install-base.sh'

3) Tarmoq brcam
   → templates/interfaces.brcam.example (IFACE_ETH ni moslang)
   → WiFi PSK ni faqat agentda yozing (git ga emas)

4) WireGuard agentda
   scp root@189.74.96.25:/etc/wireguard/clients/${NAME}.conf /tmp/wg0.conf
   scp /tmp/wg0.conf root@AGENT:/etc/wireguard/wg0.conf
   scp .../install-wireguard-agent.sh root@AGENT:
   ssh root@AGENT 'WG_CONF=/etc/wireguard/wg0.conf bash install-wireguard-agent.sh'
   # Keyin: ssh -J root@189.74.96.25 root@${WG_IP}

5) Camera agent
   rsync -az ${REPO}/apps/camera-agent/python/ root@${WG_IP}:/tmp/camera-agent-src/
   scp .../install-camera-agent.sh .../../templates/mcontrol-camera-agent.service root@${WG_IP}:/tmp/
   ssh root@${WG_IP} 'WG_IP=${WG_IP} SRC=/tmp/camera-agent-src bash /tmp/install-camera-agent.sh'

6) Admin UI
   https://mcontrol.uz → Kameralar → Agent qo‘shish
   wgIp=${WG_IP}  streamPort=9191  (to‘g‘ri organization!)

7) Jadval kiosk
   scp .../install-kiosk.sh root@${WG_IP}:
   ssh root@${WG_IP} 'bash install-kiosk.sh && systemctl reboot'
   → TV da bir marta login

8) Verify
   ssh root@${WG_IP} 'WG_IP=${WG_IP} bash verify-agent.sh'
   VPS: curl -fsS http://${WG_IP}:9191/health

9) Quvvat
   BIOS da AC Power Loss bo‘lmasa → UPS yoki Auto Power-On modul

EOF
