#!/usr/bin/env bash
# Agent PC: base packages + dirs. Run as root.
set -euo pipefail
export DEBIAN_FRONTEND=noninteractive

apt-get update -qq
apt-get install -y --no-install-recommends \
  sudo curl wget openssh-server ca-certificates \
  wireguard wireguard-tools \
  python3 python3-venv python3-pip \
  ffmpeg bridge-utils \
  iproute2 iputils-ping

mkdir -p /opt/schoolhub/camera-agent /etc/wireguard
echo "OK: base packages installed"
