import { Prisma, PaymentProvider, PaymentStatus, PrismaClient } from '@prisma/client';
import { allocateStudentInvoices } from '../billing/invoice-allocation.util';

type Db = PrismaClient | Prisma.TransactionClient;

/**
 * O‘quvchining `paidAmount` (kartadagi "To‘langan") qiymatini COMPLETED to‘lov
 * yozuvlari yig‘indisiga tenglashtiradigan tuzatish yozuvini yaratadi.
 *
 * Nega kerak: naqd/Payme/Uzum to‘lovlaridan keyin `paidAmount` yozuvlar yig‘indisidan
 * qayta hisoblanadi. Qo‘lda kiritilgan yoki qo‘lda o‘zgartirilgan summa yozuvda
 * bo‘lmasa, keyingi to‘lovda yo‘qolardi (oshirilgani ham, kamaytirilgani ham).
 *
 * Farq musbat bo‘lsa — musbat, manfiy bo‘lsa — manfiy summali CASH yozuv yaratiladi.
 * `paidAmount`ning o‘zi o‘zgarmaydi.
 */
export async function recordStudentBalanceAdjustment(
    db: Db,
    params: {
        organizationId: string;
        studentId: string;
        /** Musbat farq uchun izoh (masalan "Boshlang‘ich balans"). */
        increaseLabel: string;
        /** Musbat farq qaysi sana bilan yozilsin (default: hozir). */
        increasePaidAt?: Date;
    },
): Promise<number> {
    const student = await db.student.findUnique({
        where: { id: params.studentId },
        select: { paidAmount: true },
    });
    if (!student)
        return 0;
    const agg = await db.payment.aggregate({
        where: { studentId: params.studentId, status: PaymentStatus.COMPLETED },
        _sum: { amount: true },
    });
    const recorded = Number(agg._sum.amount || 0);
    const diff = Math.round((Number(student.paidAmount) - recorded) * 100) / 100;
    if (Math.abs(diff) < 0.01) {
        await allocateStudentInvoices(db, params.studentId);
        return 0;
    }
    await db.payment.create({
        data: {
            organizationId: params.organizationId,
            studentId: params.studentId,
            amount: diff,
            provider: PaymentProvider.CASH,
            status: PaymentStatus.COMPLETED,
            paidAt: diff > 0 ? (params.increasePaidAt ?? new Date()) : new Date(),
            description: diff > 0
                ? params.increaseLabel
                : 'Balans tuzatish (qo‘lda kamaytirildi)',
        },
    });
    await allocateStudentInvoices(db, params.studentId);
    return diff;
}
