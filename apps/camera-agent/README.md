# Avtomaktab Kamera Agenti (PC)

Filial PC da ishlaydi. Mahalliy tarmoqda kameralarni avtomatik topadi va web admin ga kadrlarni (HLS/MJPEG) yuboradi.

## Ishga tushirish (Python)

```powershell
cd apps/camera-agent/python
copy config.example.json config.json
# config.json ga apiUrl va agentToken kiriting
python -m avtomaktab_camera_agent
```

**EXE yig‘ish va o‘rnatish:** `python/README.md` ni o‘qing.

## Umumiy sozlash

1. Web admin → **Kameralar** → **PC agent** → token yarating
2. `config.json` ga `apiUrl` va `agentToken` kiriting
3. **FFmpeg** o‘rnatilgan bo‘lishi kerak (`PATH` da `ffmpeg`)
4. Web admin → har bir kamera uchun login/parol kiriting
