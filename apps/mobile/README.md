# Avtomaktab Mobile

Flutter ilovasi — o'quvchi va hodimlar (instruktor, direktor, moderator va boshqalar).

## Ishga tushirish

```bash
flutter pub get
flutter run
```

API ulanishi standart holatda avtomatik aniqlanadi:

- Android emulator: `10.0.2.2:3001`
- Wi-Fi telefon: `192.168.1.14:3001`
- USB: avval `scripts/usb-api.ps1` ni ishga tushiring

Boshqa server uchun:

```bash
flutter run --dart-define=API_HOST=192.168.1.14
# yoki to'liq manzil:
flutter run --dart-define=API_URL=https://api.example.uz/api/v1
```
