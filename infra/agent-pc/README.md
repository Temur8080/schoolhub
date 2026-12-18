# SchoolHub — Agent PC tayyorlash

Filialdagi Linux PC: kameralar (HLS), WireGuard orqali VPS, TV da [jadval](https://DOMAIN/jadval).

**Referens:** `agent1` · WG `10.67.0.2` · VPS hub `VPS_IP` (`10.67.0.1`)

## Tezkor start (yangi PC)

```bash
# Mac da eslatma chiqarish:
./infra/agent-pc/scripts/new-agent-checklist.sh agent2 10.67.0.4

# Keyin tartib: inventory → vps-add-peer → install-base → brcam → WG
# → install-camera-agent → Admin UI → install-kiosk → verify
```

Cursor agent uchun skill: `.cursor/skills/schoolhub-agent-pc/SKILL.md`

## Kerakli input (har yangi PC)

| # | Narsa | Misol |
|---|--------|--------|
| 1 | Filial / org | demo yoki real maktab |
| 2 | Hostname | `agent2` |
| 3 | Bo‘sh WG IP | `10.67.0.4` (bandlarni `inventory.md` dan ko‘ring) |
| 4 | LAN ethernet ifomi | `enp1s0f1` (yoki `ip -br link`) |
| 5 | WiFi (ixtiyoriy fallback) | SSID + PSK — **repo ga yozilmasin** |
| 6 | HDMI TV | jadval kiosk uchun |

## IP sxema (10.67.0.0/24)

| IP | Rol |
|----|-----|
| `10.67.0.1` | VPS WireGuard hub |
| `10.67.0.2` | Agent #1 (`agent1`) |
| `10.67.0.3` | Laptop peer (masofadan) |
| `10.67.0.4+` | Keyingi agent PC lar |

## Arxitektura

```
[Kameralar LAN] ──► brcam (ethernet, DHCP) ──► Agent PC
                         │
                    camera-agent :9191 (HLS)
                         │
                    wg0 10.67.0.N ◄──► VPS 10.67.0.1
                         │                    │
                    Firefox kiosk      API https://DOMAIN
                    → /jadval                 │
                                         web-admin / mobile
```

- VPN faqat hub–spoke: agent ↔ VPS (va laptop peer).
- Internet odatda WiFi yoki LAN gateway orqali.
- Agent identifikatsiya: `config.json` dagi **`agentToken`** (Admin → Kameralar → Agent qo‘shish / «Yangi token»). `wgIp` faqat VPS agentga ulanadigan manzil — identifikatsiya uchun ishlatilmaydi (sarlavhani soxtalashtirish mumkin).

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
#   AllowedIPs = 10.67.0.N/32
wg syncconf wg0 <(wg-quick strip wg0)   # yoki wg-quick down/up wg0
```

**Agent:**
```bash
# templates/wg0.conf.example → /etc/wireguard/wg0.conf
# Address = 10.67.0.N/32
# PrivateKey = agent private
# Peer PublicKey = VPS pub, Endpoint = VPS_IP:51820, AllowedIPs = 10.67.0.0/24
systemctl enable --now wg-quick@wg0
ping -c2 10.67.0.1
```

Skript: `scripts/install-wireguard-agent.sh`

### 4) Camera agent
```bash
# paketlar
apt-get install -y python3 python3-venv ffmpeg curl ca-certificates

# kod: /opt/schoolhub/camera-agent (venv + requirements)
# config: templates/config.json.example → config.json (wgIp = 10.67.0.N)
systemctl enable --now schoolhub-camera-agent
curl -fsS http://10.67.0.N:9191/health
```

Skript: `scripts/install-camera-agent.sh`  
Unit: `templates/schoolhub-camera-agent.service`

**Admin UI:** Kameralar → Agent qo‘shish → WireGuard IP = `10.67.0.N`, port `9191`.  
To‘g‘ri **organization** ni tanlang (demo emas, agar real maktab bo‘lsa).

### 5) Jadval kiosk (TV)
```bash
scripts/install-kiosk.sh
# Autologin user @ tty1 → startx → openbox → Firefox --kiosk https://DOMAIN/jadval
# HDMI ulangan bo‘lsa eDP o‘chiriladi; reboot da yangi monitor o‘lchamiga moslashadi
```

- [ ] TV da **bir marta** login (jadval auth talab qiladi) — sessiyasi profile da saqlanadi
- Chromium bu Iron Atom noutbuklarda yiqilishi mumkin → **Firefox ESR** ishlatiladi

### 6) Tekshiruv
```bash
scripts/verify-agent.sh
```
- [ ] `ping 10.67.0.1`
- [ ] VPS dan `curl http://10.67.0.N:9191/health`
- [ ] `systemctl is-active schoolhub-camera-agent wg-quick@wg0`
- [ ] Firefox kiosk + jadval
- [ ] Admin da agent online

### 7) Quvvat (svet)
Ko‘p Clevo/AMI noutbuk BIOS da **Restore AC Power Loss** yo‘q.
- UPS (qisqa uzilishlar)
- yoki Auto Power-On modul (power button kabeliga)

## SSH qulaylik

```bash
# Mac → VPS jump → agent
ssh -J root@VPS_IP root@10.67.0.N
# yoki VPS ichidan
ssh root@10.67.0.N
```

## Fayllar

| Path | Vazifa |
|------|--------|
| `inventory.md` | Agentlar ro‘yxati |
| `templates/` | conf / systemd / interfaces / kiosk |
| `scripts/install-*.sh` | Agent PC da root bilan ishga tushirish |
| `scripts/verify-agent.sh` | Health check |
| `scripts/vps-add-peer.sh` | VPS da yangi WG peer (qo‘lda kalitlar) |

## Agentni haqiqiy saytga (schoolhub.uz) ulash

Agent PC → sayt: `https://<domen>/api/v1` (internet orqali, token bilan). Sayt → agent: WireGuard hub orqali
`http://<agent WG IP>:9191` (HLS). Shuning uchun ikkala yo‘nalish ham kerak.

1. **Saytda kodni yangilang** (token bilan autentifikatsiya, sub-oqim, HLS himoyasi). Eski versiyada agent faqat
   `X-Camera-Agent-Wg-Ip` sarlavhasi bilan taniladi — uni internetdan soxtalashtirish mumkin.
   `infra/deploy/deploy.py` + `infra/deploy/nginx-schoolhub.conf` (jonli oqim uchun alohida `location`) ni qo‘llang.
2. **Admin → Kameralar → PC agent → Yangi agent**: nom, **WireGuard IP** = agentning `wg` interfeysidagi manzil
   (`ip -br addr show | grep wg`, masalan `10.8.0.19`). Chiqqan **tokenni** nusxalang (faqat bir marta ko‘rsatiladi;
   yo‘qolsa «Yangi token»).
3. **Agent PC da** `/etc/schoolhub-camera-agent/config.json` (yoki `/opt/schoolhub/camera-agent/config.json`):
   ```json
   "apiUrl": "https://schoolhub.uz/api/v1",
   "agentToken": "<token>",
   "wgIp": "10.8.0.19",
   "streamPublicHost": "10.8.0.19",
   "allowedClients": ["10.8.0.1"],
   "verifyAllowedCallers": ["10.8.0.1"]
   ```
   `allowedClients` — agent HLS portiga faqat hub (sayt serveri) kira oladi. Sayt serveri agentga qaysi WG IP dan
   murojaat qilishini PC da tekshiring: `ss -tn '( sport = :9191 )'` (hozirgi hub: `10.8.0.1`). Keyin
   `systemctl restart schoolhub-camera-agent`.
4. **Admin → Kameralar**: agent «Jonli» bo‘ladi, topilgan kameralar «Qurilmalar» ro‘yxatida chiqadi. Har bir kamera
   uchun login/parol kiriting — saqlashdan oldin agent kameraga ulanib tekshiradi. Shundan keyin «Jonli ko‘rish»da
   hammasi ko‘rinadi.
5. Tekshiruv: PC dan `curl -s https://schoolhub.uz/api/v1/camera-agent/heartbeat -X POST -H 'X-Camera-Agent-Token: noto‘g‘ri'`
   → `401` bo‘lishi kerak.

> Eslatma: bitta agent bir vaqtda faqat bitta API ga hisobot yuboradi (`apiUrl`).

## Xavfsizlik

- WiFi PSK, WG private key, agent token — **git ga commit qilinmasin**
- `config.json` faqat agentda; misol: `templates/config.json.example`
