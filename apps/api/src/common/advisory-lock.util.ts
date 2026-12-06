import { PrismaClient } from '@prisma/client';

/**
 * Bir nechta API nusxasi (PM2 cluster, bir nechta server) ishlaganda fon vazifasi
 * faqat bittasida bajarilishi uchun PostgreSQL transaction-level advisory lock.
 * Lock olinmasa (boshqa nusxa ishlayapti) — `null` qaytaradi, vazifa o‘tkazib yuboriladi.
 * Lock tranzaksiya tugashi bilan avtomatik bo‘shaydi (jarayon qulasa ham).
 */
export async function runWithAdvisoryLock<T>(
    prisma: PrismaClient,
    lockKey: number,
    timeoutMs: number,
    fn: () => Promise<T>,
): Promise<T | null> {
    return prisma.$transaction(
        async (tx) => {
            const rows = await tx.$queryRaw<{ locked: boolean }[]>`SELECT pg_try_advisory_xact_lock(${lockKey}::bigint) AS locked`;
            if (!rows[0]?.locked) return null;
            return fn();
        },
        { maxWait: 5_000, timeout: timeoutMs },
    );
}

/** Har bir fon vazifasi uchun barqaror lock kalitlari. */
export const ADVISORY_LOCK_KEYS = {
    LESSON_REMINDERS: 7_310_001,
    DISCIPLINE_SYNC: 7_310_002,
    BILLING_GENERATE: 7_310_003,
} as const;
