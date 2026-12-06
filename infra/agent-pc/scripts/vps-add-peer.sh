#!/usr/bin/env bash
# VPS hub da yangi agent peer qo‘shish (root @ VPS_IP).
# Usage: ./vps-add-peer.sh 10.67.0.4 agent2
# Chiqish: /etc/wireguard/clients/agent2.conf (private key shu yerda — ehtiyot)
set -euo pipefail

IP_CIDR="${1:?IP kerak: 10.67.0.N}"
NAME="${2:?nom kerak: agent2}"
IP="${IP_CIDR%/*}"
[[ "$IP_CIDR" == */* ]] || IP_CIDR="${IP}/32"

WG_DIR=/etc/wireguard
# MControl hub wg0 (10.66.0.0/24) bilan aralashmasligi uchun alohida interfeys.
WG_IF="${WG_IF:-wgschool}"
CLIENTS="$WG_DIR/clients-$WG_IF"
mkdir -p "$CLIENTS"

if grep -q "$IP/32" "$WG_DIR/$WG_IF.conf" 2>/dev/null; then
  echo "Allaqachon bor: $IP" >&2
  exit 1
fi

PRIV=$(wg genkey)
PUB=$(printf '%s' "$PRIV" | wg pubkey)
HUB_PUB=$(wg show "$WG_IF" public-key)
HUB_PORT=$(wg show "$WG_IF" listen-port)
# Endpoint host — odatda jamoat IP
ENDPOINT="${WG_ENDPOINT:?WG_ENDPOINT kerak (VPS jamoat IP)}:${HUB_PORT}"

cat >> "$WG_DIR/$WG_IF.conf" <<EOF

# ${NAME}
[Peer]
PublicKey = ${PUB}
AllowedIPs = ${IP}/32
EOF

wg syncconf "$WG_IF" <(wg-quick strip "$WG_IF") 2>/dev/null || {
  wg-quick down "$WG_IF" || true
  wg-quick up "$WG_IF"
}

CLIENT_CONF="$CLIENTS/${NAME}.conf"
umask 077
cat > "$CLIENT_CONF" <<EOF
[Interface]
Address = ${IP_CIDR}
PrivateKey = ${PRIV}
ListenPort = 51820

[Peer]
PublicKey = ${HUB_PUB}
Endpoint = ${ENDPOINT}
AllowedIPs = 10.67.0.0/24
PersistentKeepalive = 25
EOF

echo "OK: peer $NAME ($IP)"
echo "Client conf: $CLIENT_CONF"
echo "Agentga nusxa: scp $CLIENT_CONF root@AGENT:/etc/wireguard/wg0.conf"
wg show "$WG_IF"
