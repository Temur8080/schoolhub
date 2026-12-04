#!/usr/bin/env bash
# Yangi agent PC ga Mac + VPS SSH kalitlarini qo'yadi (user va root uchun).
# Parolni siz o'zingiz kiritasiz (avval `user` paroli, keyin root paroli `su` uchun).
# Usage: VPS=root@<vps-ip> ./bootstrap-ssh-keys.sh <lan-ip> [user] <jump>
#   jump misol: root@<vps-ip>,root@10.67.0.N  (shu LAN dagi agent orqali)
set -euo pipefail

HOST="${1:?LAN IP kerak, masalan 192.168.110.193}"
LOGIN="${2:-user}"
JUMP="${3:?jump kerak, masalan root@<vps-ip>,root@10.67.0.N}"
VPS="${VPS:?VPS=root@<vps-ip> kerak}"

KEYS="$(cat ~/.ssh/id_ed25519.pub; ssh -o BatchMode=yes "$VPS" cat /root/.ssh/id_ed25519.pub)"

ssh -t -o StrictHostKeyChecking=accept-new -J "$JUMP" "$LOGIN@$HOST" "
set -e
printf '%s\n' '$KEYS' > /tmp/mc_keys
mkdir -p ~/.ssh && chmod 700 ~/.ssh
cat /tmp/mc_keys >> ~/.ssh/authorized_keys && sort -u -o ~/.ssh/authorized_keys ~/.ssh/authorized_keys
chmod 600 ~/.ssh/authorized_keys
echo '>>> Endi ROOT parolini kiriting:'
su -c 'mkdir -p /root/.ssh && chmod 700 /root/.ssh && cat /tmp/mc_keys >> /root/.ssh/authorized_keys && sort -u -o /root/.ssh/authorized_keys /root/.ssh/authorized_keys && chmod 600 /root/.ssh/authorized_keys'
rm -f /tmp/mc_keys
echo '>>> OK: kalitlar qo‘yildi'
"
