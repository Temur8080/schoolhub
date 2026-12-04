# SchoolHub

O'zbekistondagi xususiy maktablar uchun boshqaruv platformasi: o'quvchilar, ota-onalar, xodimlar,
to'lovlar, davomat, ish haqi, kameralar va maktab avtobuslari (GPS).

Moslashtirish rejasi va holati: [docs/SCHOOL_ADAPTATION_PLAN.md](docs/SCHOOL_ADAPTATION_PLAN.md).

## Tuzilma

```
apps/
  api/           NestJS + Prisma + PostgreSQL
  web-admin/     Next.js admin panel
  mobile/        Flutter (o'quvchi + hodimlar)
  camera-agent/  PC kamera agenti (Python / EXE)
packages/
  shared/        Umumiy tiplar va huquqlar
docs/            Qonuniy talablar, integratsiya, dizayn
infra/           Docker Compose (PostgreSQL)
```

## Tez boshlash

### 1. Bog'liqliklar

```bash
npm install
```

### 2. Ma'lumotlar bazasi

Docker/Homebrew kerak emas — lokal Postgres (port **5435**) o‘rnatiladi:

```bash
npm install --prefix .local/postgres embedded-postgres   # bir marta
npm run db:up                                            # Postgres ishga tushadi
npm run db:setup                                         # schema + seed (db:up bo‘lsa)
```

Yoki alohida:

```bash
npm run db:generate
npm run db:push
npm run db:seed
```

**Migratsiyalar:** `prisma/migrations/` da bitta `00000000000000_baseline` (butun sxema) va undan keyingilar.
Eski migratsiyalar faqat tarix uchun `prisma/migrations_archive/` da. Eski yoki `db push` bilan yaratilgan
bazani o‘tkazish (idempotent, deploy shuni ishlatadi): `npm run db:upgrade --workspace=@schoolhub/api`.
Yangi o‘zgarish: `npx prisma migrate dev --name <nom>` (`db push` emas).

`apps/api/.env` avtomatik `127.0.0.1:5435` ga moslashtiriladi. To‘xtatish: `npm run db:down`.

### 3. Ishga tushirish

```bash
npm run dev:api    # http://localhost:3001
npm run dev:admin  # http://localhost:3000
```

### 4. Mobil

```bash
cd apps/mobile
flutter pub get
flutter run
```

### Push bildirishnomalar (FCM)

Sozlanmasa push o‘chiq qoladi, qolgan hammasi ishlaydi.

1. [Firebase Console](https://console.firebase.google.com) → loyiha → Android (`uz.schoolhub.app`) va iOS ilova qo‘shing.
2. **Server:** Project settings → Service accounts → *Generate new private key* →
   `apps/api/.env` ga `FCM_SERVICE_ACCOUNT_FILE=/abs/path/key.json` (fayl git'ga tushmaydi).
3. **Mobil:** `apps/mobile/firebase-defines.example.json` → `firebase-defines.json` nusxa olib, qiymatlarni to‘ldiring:
   ```bash
   flutter build apk --release --dart-define-from-file=firebase-defines.json
   ```
4. **iOS (bir marta):** Xcode → Runner → *Signing & Capabilities* → **+ Push Notifications**;
   Firebase'ga APNs Auth Key (.p8) yuklang.

## Demo hisoblar (seed)

Panel / mobil login (parol):

| Rol | Login | Parol |
|-----|-------|-------|
| SuperAdmin | `superadmin` | `admin123` |
| Direktor | `demo-director` | `Director123!` |
| Guruh rahbari | `demo-group-leader` | `Staff123!` |
| O‘quvchi | `demo-student-aziz` | `Student123!` |
| Instruktor | `demo-instructor` | `Instructor123!` |
| Mexanik | `demo-mechanic` | `Instructor123!` |

OTP mock (agar yoqilgan bo‘lsa): `123456`

## Modullar

- Multi-tenant SaaS (organization / branch)
- RBAC (10 rol)
- O'quvchi qabul va CRM
- Guruh boshqaruvi (max 24)
- Jadval va davomat
- LMS va YHQ testlar
- To'lovlar (Payme/Click/Uzum)
- Avtopark GPS va marshrutlar
- e-avtota'lim.uz integratsiya
- SuperAdmin va analitika

## Hujjatlar

- [Qonuniy talablar](docs/compliance/legal-requirements.md)
- [e-avtota'lim.uz integratsiya](docs/integration/e-avtotalim.md)
- [UI spetsifikatsiyalari](docs/design/screen-specs.md)
