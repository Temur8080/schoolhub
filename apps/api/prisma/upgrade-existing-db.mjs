#!/usr/bin/env node
/**
 * Mavjud (eski migratsiyalar yoki `db push` bilan yaratilgan) bazani yangi
 * `00000000000000_baseline` migratsiyasiga o'tkazadi. Idempotent — har deployda
 * ishlatish xavfsiz: baseline allaqachon qayd etilgan bo'lsa hech narsa qilmaydi.
 *
 * Qadamlar:
 *  1. Bo'sh baza → hech narsa (keyin `prisma migrate deploy` baseline'ni qo'llaydi).
 *  2. prisma/migrations_archive/ dan faqat SAFE_REPLAY ro'yxatidagi (idempotent) va bazada
 *     qayd etilmagan migratsiyalar tranzaksiyada ishlatiladi (masalan payToken backfill).
 *     Boshqa ma'lumot o'zgartiruvchi migratsiyalar faqat ogohlantirish sifatida chiqadi.
 *  3. Bazani schema.prisma bilan solishtiradi. Farq bo'lsa `prisma db push`
 *     (ma'lumot yo'qotmasdan). Push bajarilmasa — SQL farqni chiqarib, 1 kod bilan to'xtaydi.
 *  4. Baseline'ni "applied" deb belgilaydi.
 *
 * Ishlatish (apps/api ichida):  node prisma/upgrade-existing-db.mjs && npx prisma migrate deploy
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PrismaClient } from '@prisma/client';

const BASELINE = '00000000000000_baseline';
const here = dirname(fileURLToPath(import.meta.url));
const apiDir = join(here, '..');
const schemaPath = join(here, 'schema.prisma');
const archiveDir = join(here, 'migrations_archive');
/**
 * Qayta ishga tushirish xavfsiz (idempotent) eski migratsiyalar: faqat IF NOT EXISTS DDL va
 * `WHERE ... IS NULL` backfill. `db push` qila olmaydigan ishni bajaradi (NOT NULL ustunni
 * mavjud qatorlar uchun to'ldirish). Yangi qo'shishdan oldin SQL'ni albatta tekshiring.
 */
const SAFE_REPLAY = new Set([
    '20261104170000_public_pay_qr_click', // Student/PracticalWalkIn.payToken — NULL bo'lsa uuid
    '20261109120000_otp_attempts',
]);
const DATA_STMT = /^\s*(UPDATE|DELETE|INSERT)\b/im;

// Prisma CLI .env ni o'zi o'qiydi, lekin `--from-url` uchun DATABASE_URL shu jarayonda kerak.
if (!process.env.DATABASE_URL && existsSync(join(apiDir, '.env'))) {
    process.loadEnvFile(join(apiDir, '.env'));
}
if (!process.env.DATABASE_URL) {
    console.error('[upgrade-db] DATABASE_URL topilmadi');
    process.exit(1);
}

function prisma(args, { capture = false } = {}) {
    return execFileSync('npx', ['prisma', ...args], {
        cwd: apiDir,
        stdio: capture ? ['ignore', 'pipe', 'pipe'] : 'inherit',
        encoding: 'utf8',
        env: process.env,
    });
}

function log(msg) {
    console.log(`[upgrade-db] ${msg}`);
}

const db = new PrismaClient();
try {
    const [{ has_user }] = await db.$queryRawUnsafe(
        `SELECT to_regclass('public."User"') IS NOT NULL AS has_user`,
    );
    if (!has_user) {
        log('Bo‘sh baza — baseline migrate deploy orqali qo‘llanadi.');
        process.exit(0);
    }

    const [{ has_mig }] = await db.$queryRawUnsafe(
        `SELECT to_regclass('public."_prisma_migrations"') IS NOT NULL AS has_mig`,
    );
    const applied = new Set();
    if (has_mig) {
        const rows = await db.$queryRawUnsafe(
            `SELECT migration_name FROM "_prisma_migrations" WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL`,
        );
        rows.forEach((r) => applied.add(r.migration_name));
        if (applied.has(BASELINE)) {
            log('Baseline allaqachon qayd etilgan — o‘tkazib yuborildi.');
            process.exit(0);
        }
        // Eski "failed" yozuvlar migrate deploy'ni bloklaydi (P3009) — rolled back deb belgilaymiz.
        const failed = await db.$executeRawUnsafe(
            `UPDATE "_prisma_migrations" SET rolled_back_at = now() WHERE finished_at IS NULL AND rolled_back_at IS NULL`,
        );
        if (failed) log(`${failed} ta tugallanmagan eski migratsiya yozuvi rolled back deb belgilandi.`);
    }

    // 2) Eski migratsiyalar. Ma'lumotni o'zgartiruvchi (UPDATE/DELETE/INSERT) migratsiyalarni
    //    qayta ishga tushirish XAVFLI (masalan reytingni *2 qiladi, shakllanayotgan guruhlarni
    //    tasdiqlaydi). Shuning uchun faqat qayta ishlatish xavfsizligi tekshirilgan ro'yxat
    //    ijro etiladi; qolgan DDL'ni 3-qadamdagi db push qiladi.
    const tmp = mkdtempSync(join(tmpdir(), 'mig-'));
    const dirs = existsSync(archiveDir)
        ? readdirSync(archiveDir).filter((d) => existsSync(join(archiveDir, d, 'migration.sql'))).sort()
        : [];
    const notApplied = dirs.filter((name) => !applied.has(name));
    for (const name of notApplied) {
        const sql = readFileSync(join(archiveDir, name, 'migration.sql'), 'utf8');
        if (!SAFE_REPLAY.has(name)) {
            if (DATA_STMT.test(sql)) {
                log(`⚠ ${name}: bazada qayd etilmagan, ma'lumot backfill'i bor — avtomatik ishlatilmadi. Kerak bo'lsa qo'lda ko'rib chiqing.`);
            }
            continue;
        }
        const file = join(tmp, `${name}.sql`);
        writeFileSync(file, `BEGIN;\n${sql}\nCOMMIT;\n`);
        try {
            prisma(['db', 'execute', '--file', file, '--schema', schemaPath], { capture: true });
            log(`✔ ${name} qo'llandi`);
        } catch (e) {
            const msg = String(e.stderr || e.message).match(/ERROR: [^\n]*/)?.[0] ?? 'xato';
            log(`– ${name} o'tkazildi (${msg})`);
        }
    }

    // 3) Drift tekshiruvi
    const inSync = () => {
        try {
            prisma(['migrate', 'diff', '--from-url', process.env.DATABASE_URL, '--to-schema-datamodel', schemaPath, '--exit-code'], { capture: true });
            return true;
        } catch (e) {
            if (e.status === 2) return false;
            throw e;
        }
    };
    if (!inSync()) {
        log('Baza schema.prisma dan farq qiladi — db push (ma’lumot yo‘qotmasdan)...');
        try {
            prisma(['db', 'push', '--skip-generate']);
        } catch {
            const diff = prisma(['migrate', 'diff', '--from-url', process.env.DATABASE_URL, '--to-schema-datamodel', schemaPath, '--script'], { capture: true });
            console.error('[upgrade-db] db push bajarilmadi. Qo‘lda ko‘rib chiqing — kerakli SQL:\n' + diff);
            process.exit(1);
        }
        if (!inSync()) {
            console.error('[upgrade-db] db push dan keyin ham farq bor — to‘xtatildi.');
            process.exit(1);
        }
    }

    // 4) Baseline'ni qayd etish
    prisma(['migrate', 'resolve', '--applied', BASELINE]);
    log('Tayyor: baza baseline’ga o‘tkazildi.');
} finally {
    await db.$disconnect();
}
