#!/usr/bin/env bash
# VPS hub da yangi agent peer qo‘shish (root @ 189.74.96.25).
# Usage: ./vps-add-peer.sh 10.66.0.4 avtomaktab2
# Chiqish: /etc/wireguard/clients/avtomaktab2.conf (private key shu yerda — ehtiyot)
set -euo pipefail

IP_CIDR="${1:?IP kerak: 10.66.0.N}"
NAME="${2:?nom kerak: avtomaktab2}"
IP="${IP_CIDR%/*}"
[[ "$IP_CIDR" == */* ]] || IP_CIDR="${IP}/32"

WG_DIR=/etc/wireguard
CLIENTS="$WG_DIR/clients"
mkdir -p "$CLIENTS"

if grep -q "$IP/32" "$WG_DIR/wg0.conf" 2>/dev/null; then
  echo "Allaqachon bor: $IP" >&2
  exit 1
fi

PRIV=$(wg genkey)
PUB=$(printf '%s' "$PRIV" | wg pubkey)
HUB_PUB=$(wg show wg0 public-key)
HUB_PORT=$(wg show wg0 listen-port)
# Endpoint host — odatda jamoat IP
ENDPOINT="${WG_ENDPOINT:-189.74.96.25}:${HUB_PORT}"

cat >> "$WG_DIR/wg0.conf" <<EOF

# ${NAME}
[Peer]
PublicKey = ${PUB}
AllowedIPs = ${IP}/32
EOF

wg syncconf wg0 <(wg-quick strip wg0) 2>/dev/null || {
  wg-quick down wg0 || true
  wg-quick up wg0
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
AllowedIPs = 10.66.0.0/24
PersistentKeepalive = 25
EOF

echo "OK: peer $NAME ($IP)"
echo "Client conf: $CLIENT_CONF"
echo "Agentga nusxa: scp $CLIENT_CONF root@AGENT:/etc/wireguard/wg0.conf"
wg show
