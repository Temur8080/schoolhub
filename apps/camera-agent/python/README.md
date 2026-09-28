# Avtomaktab Kamera Agenti (Python / Windows EXE)

Filial PC da ishlaydi. Mahalliy tarmoqda kameralarni avtomatik topadi (ONVIF + IP skaner) va web admin ga kadrlarni yuboradi.

**Linux Agent PC (WireGuard + HLS + jadval kiosk):** qarang [`infra/agent-pc/README.md`](../../../infra/agent-pc/README.md).

## Talablar

- **Windows 10/11**
- **FFmpeg** — [ffmpeg.org](https://ffmpeg.org/download.html) dan o'rnating va `PATH` ga qo'shing
- Web admin dan **agent token**

## Tez boshlash (Python)

```powershell
cd apps/camera-agent/python
copy config.example.json config.json
# config.json ga apiUrl va agentToken kiriting
python -m avtomaktab_camera_agent
```

## EXE yig'ish

```powershell
cd apps/camera-agent/python
build.bat
```

Natija: `release/AvtomaktabCameraAgent.exe`

## PC ga o'rnatish

1. `build.bat` bilan EXE yarating
2. `release` papkasini filial PC ga ko'chiring
3. `install.bat` ni **Administrator** sifatida ishga tushiring
4. `C:\Program Files\Avtomaktab\CameraAgent\config.json` ga token kiriting
5. Desktop shortcut orqali yoki to'g'ridan-to'g'ri EXE ni ishga tushiring

## config.json

```json
{
  "apiUrl": "http://192.168.1.16:3001/api/v1",
  "agentToken": "web_admindan_olgan_token",
  "ffmpegPath": "ffmpeg"
}
```

`config.json` EXE bilan bir papkada bo'lishi kerak.

## Avtomatik ishga tushirish (Task Scheduler)

1. **Task Scheduler** → Create Task
2. Trigger: **At startup** yoki **At log on**
3. Action: `C:\Program Files\Avtomaktab\CameraAgent\AvtomaktabCameraAgent.exe`
4. Start in: `C:\Program Files\Avtomaktab\CameraAgent`

## Ishlash tartibi

1. Agent tarmoqni skanerlaydi (ONVIF + RTSP 554 + Hikvision)
2. Topilgan kameralar API ga yuboriladi
3. Web admin → **Kameralar** → har bir kamera uchun login/parol
4. Agent RTSP orqali kadr oladi va serverga yuboradi

