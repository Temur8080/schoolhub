#!/usr/bin/env bash
# Agent PC: Xorg + Openbox + Firefox kiosk → https://DOMAIN/jadval
# Run as root. User account: user (uid 1000).
set -euo pipefail
export DEBIAN_FRONTEND=noninteractive

KIOSK_URL="${KIOSK_URL:?KIOSK_URL kerak, masalan https://<domen>/jadval}"
KUSER="${KUSER:-user}"
KHOME="$(getent passwd "$KUSER" | cut -d: -f6)"
if [[ -z "$KHOME" ]]; then
  echo "User topilmadi: $KUSER" >&2
  exit 1
fi

apt-get update -qq
apt-get install -y --no-install-recommends \
  xserver-xorg xserver-xorg-video-all xserver-xorg-input-all \
  xinit x11-xserver-utils openbox \
  firefox-esr unclutter xdotool wmctrl \
  fonts-noto-core fonts-liberation curl ca-certificates

mkdir -p /etc/X11
if [[ -f /etc/X11/Xwrapper.config ]]; then
  grep -q '^allowed_users=' /etc/X11/Xwrapper.config \
    && sed -i 's/^allowed_users=.*/allowed_users=anybody/' /etc/X11/Xwrapper.config \
    || echo 'allowed_users=anybody' >> /etc/X11/Xwrapper.config
else
  printf 'allowed_users=anybody\nneeds_root_rights=yes\n' > /etc/X11/Xwrapper.config
fi

mkdir -p /etc/systemd/system/getty@tty1.service.d
cat > /etc/systemd/system/getty@tty1.service.d/autologin.conf <<EOF
[Service]
ExecStart=
ExecStart=-/sbin/agetty --autologin ${KUSER} --noclear %I \$TERM
EOF

install -d -o "$KUSER" -g "$KUSER" "$KHOME/.config/openbox" "$KHOME/.config/schoolhub-kiosk-ff" /run/user/"$(id -u "$KUSER")"

cat > "$KHOME/.xinitrc" <<'EOF'
#!/bin/bash
export HOME=/home/user
export USER=user
export XDG_RUNTIME_DIR=/run/user/1000
export XDG_CONFIG_HOME=/home/user/.config
mkdir -p "$XDG_RUNTIME_DIR"

xset s off
xset -dpms
xset s noblank

if command -v xrandr >/dev/null; then
  sleep 1
  if xrandr | grep -qE "HDMI-1 connected|HDMI-A-1 connected"; then
    OUT=$(xrandr | awk '/^HDMI-.* connected/{print $1; exit}')
    xrandr --output "$OUT" --auto --primary
    xrandr --output eDP-1 --off 2>/dev/null || true
  else
    xrandr --output eDP-1 --mode 1366x768 --primary || xrandr --auto || true
  fi
fi

unclutter -idle 0.3 -root &

for i in $(seq 1 60); do
  if curl -fsS --connect-timeout 2 "${KIOSK_URL%/jadval}/" >/dev/null 2>&1; then
    break
  fi
  sleep 1
done

exec openbox-session
EOF
# Fix HOME if KUSER != user
sed -i "s|/home/user|${KHOME}|g; s|USER=user|USER=${KUSER}|g; s|/run/user/1000|/run/user/$(id -u "$KUSER")|g" "$KHOME/.xinitrc"
chmod +x "$KHOME/.xinitrc"
chown "$KUSER:$KUSER" "$KHOME/.xinitrc"

cat > "$KHOME/.config/openbox/rc.xml" <<'EOF'
<?xml version="1.0" encoding="UTF-8"?>
<openbox_config xmlns="http://openbox.org/3.4/rc">
  <desktops><number>1</number><firstdesk>1</firstdesk></desktops>
  <applications>
    <application class="*">
      <decor>no</decor>
      <maximized>yes</maximized>
      <fullscreen>yes</fullscreen>
    </application>
  </applications>
  <keyboard><keybind key="A-F4"><action name="Close"/></keybind></keyboard>
  <mouse/><menu/>
</openbox_config>
EOF

cat > "$KHOME/.config/openbox/autostart" <<EOF
#!/bin/bash
URL="${KIOSK_URL}"
PROFILE="${KHOME}/.config/schoolhub-kiosk-ff"
LOG="\$PROFILE/browser.log"
mkdir -p "\$PROFILE"

export HOME="${KHOME}"
export USER="${KUSER}"
export XDG_RUNTIME_DIR="/run/user/$(id -u "$KUSER")"
export XDG_CONFIG_HOME="${KHOME}/.config"
mkdir -p "\$XDG_RUNTIME_DIR"

# Bitta autostart — parallel ishga tushish profilni lock qilib Firefox ni
# har 1–2 soniyada yopib/ochib login sahifasiga qaytarardi.
exec 9>"\$PROFILE/kiosk.lock"
if ! flock -n 9; then
  echo "\$(date -Is) autostart already running" >> "\$LOG"
  exit 0
fi

sleep 2
(
  for i in \$(seq 1 90); do
    WID=\$(xdotool search --onlyvisible --classname Navigator 2>/dev/null | head -1)
    if [ -n "\$WID" ]; then
      GEOM=\$(xdpyinfo 2>/dev/null | awk '/dimensions:/ {print \$2}')
      W=\${GEOM%x*}; H=\${GEOM#*x}
      xdotool windowmove "\$WID" 0 0
      xdotool windowsize "\$WID" "\${W:-1920}" "\${H:-1080}"
      wmctrl -i -r "\$WID" -b add,fullscreen 2>/dev/null || true
      echo "\$(date -Is) fullscreen \$WID \${W}x\${H}" >> "\$LOG"
      break
    fi
    sleep 1
  done
) &

while true; do
  if pgrep -u "\$USER" -f "firefox-esr .*--profile \$PROFILE" >/dev/null 2>&1; then
    sleep 10
    continue
  fi
  rm -f "\$PROFILE/.parentlock" "\$PROFILE/lock" 2>/dev/null || true
  echo "\$(date -Is) starting firefox-esr" >> "\$LOG"
  firefox-esr --kiosk --no-remote --profile "\$PROFILE" "\$URL" >>"\$LOG" 2>&1
  echo "\$(date -Is) firefox exited code=\$?" >> "\$LOG"
  sleep 5
done
EOF
chmod +x "$KHOME/.config/openbox/autostart"

cat > "$KHOME/.config/schoolhub-kiosk-ff/user.js" <<'EOF'
user_pref("browser.shell.checkDefaultBrowser", false);
user_pref("browser.startup.homepage_override.mstone", "ignore");
user_pref("datareporting.policy.dataSubmissionEnabled", false);
user_pref("toolkit.telemetry.enabled", false);
user_pref("browser.tabs.warnOnClose", false);
user_pref("browser.sessionstore.resume_from_crash", false);
user_pref("browser.startup.page", 0);
user_pref("full-screen-api.ignore-widgets", true);
user_pref("media.autoplay.default", 0);
user_pref("signon.rememberSignons", false);
user_pref("signon.autofillForms", false);
EOF

MARKER='# schoolhub-kiosk-startx'
if ! grep -q "$MARKER" "$KHOME/.profile" 2>/dev/null; then
  cat >> "$KHOME/.profile" <<EOF

$MARKER
if [ -z "\$DISPLAY" ] && [ "\$(tty)" = "/dev/tty1" ]; then
  exec startx
fi
EOF
fi

chown -R "$KUSER:$KUSER" "$KHOME/.config" "$KHOME/.profile"
systemctl set-default graphical.target
systemctl daemon-reload

GUARD_SRC="$(cd "$(dirname "$0")" && pwd)/kiosk-guard.sh"
if [[ -f "$GUARD_SRC" ]]; then
  install -m 755 "$GUARD_SRC" /usr/local/sbin/schoolhub-kiosk-guard.sh
  cat > /etc/systemd/system/schoolhub-kiosk-guard.service <<EOF
[Unit]
Description=SchoolHub TV kiosk login guard
After=graphical.target

[Service]
Type=simple
ExecStart=/usr/local/sbin/schoolhub-kiosk-guard.sh
Restart=always
RestartSec=5

[Install]
WantedBy=graphical.target
EOF
  systemctl daemon-reload
  if [[ -f /etc/schoolhub/kiosk-login ]]; then
    systemctl enable --now schoolhub-kiosk-guard.service
  fi
fi

echo "OK: kiosk → $KIOSK_URL"
echo "  Hisob: /etc/schoolhub/kiosk-login (login= / password=), keyin systemctl reboot"
