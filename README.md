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

PostgreSQL ishga tushiring va `apps/api/.env` ni sozlang (`.env.example` dan nusxa oling).

```bash
npm run db:generate
npm run db:migrate
npm run db:seed
```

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

| Rol | Telefon | OTP |
|-----|---------|-----|
| SuperAdmin | +998901000001 | 123456 |
| Direktor | +998901000002 | 123456 |
| O'quvchi | +998901000010 | 123456 |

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
