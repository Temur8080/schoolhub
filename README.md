# Avtomaktab SaaS Platform

O'zbekistondagi avtomaktablar uchun to'liq raqamlashtirish platformasi.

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

Docker/Homebrew kerak emas — lokal Postgres (port **5433**) o‘rnatiladi:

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

`apps/api/.env` avtomatik `127.0.0.1:5433` ga moslashtiriladi. To‘xtatish: `npm run db:down`.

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
- [Benchmark](docs/benchmark/e-avtomaktab.md)
- [UI spetsifikatsiyalari](docs/design/screen-specs.md)
