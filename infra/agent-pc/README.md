# MControl — Agent PC tayyorlash

Filialdagi Linux PC: kameralar (HLS), WireGuard orqali VPS, TV da [jadval](https://mcontrol.uz/jadval).

**Referens:** `avtomaktab1` · WG `10.66.0.2` · VPS hub `189.74.96.25` (`10.66.0.1`)

## Tezkor start (yangi PC)

```bash
# Mac da eslatma chiqarish:
./infra/agent-pc/scripts/new-agent-checklist.sh avtomaktab2 10.66.0.4

# Keyin tartib: inventory → vps-add-peer → install-base → brcam → WG
# → install-camera-agent → Admin UI → install-kiosk → verify
```

Cursor agent uchun skill: `.cursor/skills/mcontrol-agent-pc/SKILL.md`

## Kerakli input (har yangi PC)

| # | Narsa | Misol |
|---|--------|--------|
| 1 | Filial / org | demo yoki real maktab |
| 2 | Hostname | `avtomaktab2` |
| 3 | Bo‘sh WG IP | `10.66.0.4` (bandlarni `inventory.md` dan ko‘ring) |
| 4 | LAN ethernet ifomi | `enp1s0f1` (yoki `ip -br link`) |
| 5 | WiFi (ixtiyoriy fallback) | SSID + PSK — **repo ga yozilmasin** |
| 6 | HDMI TV | jadval kiosk uchun |

## IP sxema (10.66.0.0/24)

| IP | Rol |
|----|-----|
| `10.66.0.1` | VPS WireGuard hub |
| `10.66.0.2` | Agent #1 (`avtomaktab1`) |
| `10.66.0.3` | Laptop peer (masofadan) |
| `10.66.0.4+` | Keyingi agent PC lar |

## Arxitektura

```
[Kameralar LAN] ──► brcam (ethernet, DHCP) ──► Agent PC
                         │
                    camera-agent :9191 (HLS)
                         │
                    wg0 10.66.0.N ◄──► VPS 10.66.0.1
                         │                    │
                    Firefox kiosk      API https://mcontrol.uz
                    → /jadval                 │
                                         web-admin / mobile
```

- VPN faqat hub–spoke: agent ↔ VPS (va laptop peer).
- Internet odatda WiFi yoki LAN gateway orqali.
- Agent identifikatsiya: `config.json` dagi **`wgIp`** (token ixtiyoriy/legacy).

## Checklist (tartib)

### 0) Inventar
- [ ] `inventory.md` ga yangi qator: hostname, WG IP, org, sana
- [ ] VPS da bo‘sh IP tanlang (`wg show` + inventory)

### 1) OS / SSH
- [ ] Debian (minimal OK). User: `user`
- [ ] SSH: Mac + VPS ed25519 → `/home/user/.ssh/authorized_keys` va `/root/.ssh/authorized_keys`
- [ ] `PermitRootLogin prohibit-password` (kalit bilan)
- [ ] Zaif parollarni almashtiring

### 2) Tarmoq (`brcam`)
- [ ] Ethernet ni bridge `brcam` ga ulang (DHCP) — kabel uzilganda boshqa router/LAN ga ko‘chirish oson
- [ ] WiFi STA ni bridge qilmang (faqat fallback internet)
- [ ] Shablon: `templates/interfaces.brcam.example`

### 3) WireGuard
**VPS (hub):**
```bash
# yangi peer uchun kalit juftligi
wg genkey | tee /tmp/agentN.key | wg pubkey > /tmp/agentN.pub
# /etc/wireguard/wg0.conf ga Peer qo‘shing:
#   PublicKey = <agentN.pub>
#   AllowedIPs = 10.66.0.N/32
wg syncconf wg0 <(wg-quick strip wg0)   # yoki wg-quick down/up wg0
```

**Agent:**
```bash
# templates/wg0.conf.example → /etc/wireguard/wg0.conf
# Address = 10.66.0.N/32
# PrivateKey = agent private
# Peer PublicKey = VPS pub, Endpoint = 189.74.96.25:51820, AllowedIPs = 10.66.0.0/24
systemctl enable --now wg-quick@wg0
ping -c2 10.66.0.1
```

Skript: `scripts/install-wireguard-agent.sh`

### 4) Camera agent
```bash
# paketlar
apt-get install -y python3 python3-venv ffmpeg curl ca-certificates

# kod: /opt/mcontrol/camera-agent (venv + requirements)
# config: templates/config.json.example → config.json (wgIp = 10.66.0.N)
systemctl enable --now mcontrol-camera-agent
curl -fsS http://10.66.0.N:9191/health
```

Skript: `scripts/install-camera-agent.sh`  
Unit: `templates/mcontrol-camera-agent.service`

**Admin UI:** Kameralar → Agent qo‘shish → WireGuard IP = `10.66.0.N`, port `9191`.  
To‘g‘ri **organization** ni tanlang (demo emas, agar real maktab bo‘lsa).

### 5) Jadval kiosk (TV)
```bash
scripts/install-kiosk.sh
# Autologin user @ tty1 → startx → openbox → Firefox --kiosk https://mcontrol.uz/jadval
# HDMI ulangan bo‘lsa eDP o‘chiriladi; reboot da yangi monitor o‘lchamiga moslashadi
```

- [ ] TV da **bir marta** login (jadval auth talab qiladi) — sessiyasi profile da saqlanadi
- Chromium bu Iron Atom noutbuklarda yiqilishi mumkin → **Firefox ESR** ishlatiladi

### 6) Tekshiruv
```bash
scripts/verify-agent.sh
```
- [ ] `ping 10.66.0.1`
- [ ] VPS dan `curl http://10.66.0.N:9191/health`
- [ ] `systemctl is-active mcontrol-camera-agent wg-quick@wg0`
- [ ] Firefox kiosk + jadval
- [ ] Admin da agent online

### 7) Quvvat (svet)
Ko‘p Clevo/AMI noutbuk BIOS da **Restore AC Power Loss** yo‘q.
- UPS (qisqa uzilishlar)
- yoki Auto Power-On modul (power button kabeliga)

## SSH qulaylik

```bash
# Mac → VPS jump → agent
ssh -J root@189.74.96.25 root@10.66.0.N
# yoki VPS ichidan
ssh root@10.66.0.N
```

## Fayllar

| Path | Vazifa |
|------|--------|
| `inventory.md` | Agentlar ro‘yxati |
| `templates/` | conf / systemd / interfaces / kiosk |
| `scripts/install-*.sh` | Agent PC da root bilan ishga tushirish |
| `scripts/verify-agent.sh` | Health check |
| `scripts/vps-add-peer.sh` | VPS da yangi WG peer (qo‘lda kalitlar) |

## Xavfsizlik

- WiFi PSK, WG private key, agent token — **git ga commit qilinmasin**
- `config.json` faqat agentda; misol: `templates/config.json.example`
