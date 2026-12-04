#!/bin/bash
# TV kiosk: login kartasi chiqsa, saqlangan xato loginni yozmasdan o'zi kiradi.
# Hisob: /etc/schoolhub/kiosk-login (root:root 600)
#   login=...
#   password=...
set -u

CRED=/etc/schoolhub/kiosk-login
LOG=/var/log/schoolhub-kiosk-guard.log
KUSER="${KUSER:-user}"

log() { echo "$(date -Is) $*" >>"$LOG"; }

if [[ ! -f "$CRED" ]]; then
  log "credentials yo'q: $CRED"
  sleep 3600
  exit 0
fi

login=$(sed -n 's/^login=//p' "$CRED" | head -1)
password=$(sed -n 's/^password=//p' "$CRED" | head -1)
if [[ -z "$login" || -z "$password" ]]; then
  log "credentials bo'sh"
  exit 0
fi

pixel() {
  # $1=x $2=y → "R G B"
  ffmpeg -loglevel error -f x11grab -video_size 1x1 -i ":0.0+$1,$2" -frames:v 1 -f rawvideo -pix_fmt rgb24 - 2>/dev/null \
    | od -An -tu1 | awk '{print $1,$2,$3}'
}

is_login_screen() {
  local geom w h cx cy bg btn
  geom=$(xdpyinfo 2>/dev/null | awk '/dimensions:/ {print $2; exit}')
  w=${geom%x*}
  h=${geom#*x}
  [[ -n "$w" && -n "$h" ]] || return 1
  cx=$((w / 2))
  cy=$((h / 2))
  bg=$(pixel 80 80)
  # Tugma matni oq — yuqori chetidagi to'q ko'k pikselni olamiz
  btn=$(pixel "$cx" $((cy + 142)))
  local br bgc bb rr rb
  read -r br bgc bb <<<"$bg"
  read -r rr _ rb <<<"$btn"
  [[ -n "${br:-}" && -n "${rr:-}" ]] || return 1
  # Fon ~19,24,55 ; tugma ~34,83,207
  if (( br < 40 && bgc < 50 && bb > 40 && bb < 100 && bb > br && rr < 80 && rb > 170 && rb > rr + 80 )); then
    echo "$cx $cy"
    return 0
  fi
  return 1
}

submit_login() {
  local cx=$1 cy=$2
  local lx=$cx ly=$((cy + 18))
  local px=$cx py=$((cy + 98))
  local bx=$cx by=$((cy + 154))
  local wid
  wid=$(xdotool search --onlyvisible --classname Navigator 2>/dev/null | head -1 || true)
  if [[ -n "$wid" ]]; then
    xdotool windowactivate --sync "$wid" >/dev/null 2>&1 || true
  fi
  xdotool mousemove --sync "$lx" "$ly" click 1
  sleep 0.2
  xdotool key --clearmodifiers ctrl+a
  sleep 0.1
  xdotool key --clearmodifiers BackSpace
  sleep 0.1
  xdotool type --delay 25 "$login"
  sleep 0.2
  xdotool mousemove --sync "$px" "$py" click 1
  sleep 0.2
  xdotool key --clearmodifiers ctrl+a
  sleep 0.1
  xdotool key --clearmodifiers BackSpace
  sleep 0.15
  # parol argv da ko'rinmasin
  printf '%s' "$password" | xdotool type --delay 25 --file -
  sleep 0.25
  xdotool mousemove --sync "$bx" "$by" click 1
}

export DISPLAY="${DISPLAY:-:0}"
if [[ -z "${XAUTHORITY:-}" || ! -r "$XAUTHORITY" ]]; then
  auth=$(ls -t /tmp/serverauth.* 2>/dev/null | head -1 || true)
  if [[ -n "$auth" ]]; then
    export XAUTHORITY="$auth"
  elif [[ -r "/home/${KUSER}/.Xauthority" ]]; then
    export XAUTHORITY="/home/${KUSER}/.Xauthority"
  fi
fi

exec 9>/run/schoolhub-kiosk-guard.lock
if ! flock -n 9; then
  exit 0
fi

log "guard started"
fails=0
while true; do
  if ! pgrep -u "$KUSER" -f firefox-esr >/dev/null 2>&1; then
    sleep 5
    continue
  fi
  if pos=$(is_login_screen); then
    sleep 2
    if pos2=$(is_login_screen); then
      read -r cx cy <<<"$pos2"
      log "login ekrani — avtomatik kirish"
      submit_login "$cx" "$cy"
      sleep 8
      if is_login_screen >/dev/null; then
        fails=$((fails + 1))
        log "hali login ekrani (urinish $fails)"
        if (( fails >= 3 )); then
          log "3 marta bo'lmadi — 10 daqiqa kutish"
          sleep 600
          fails=0
        fi
      else
        fails=0
        log "jadval ochildi"
      fi
    fi
  else
    fails=0
  fi
  sleep 5
done
