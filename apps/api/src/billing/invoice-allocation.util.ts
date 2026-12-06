import { InvoiceStatus, Prisma, PrismaClient } from '@prisma/client';

type Db = PrismaClient | Prisma.TransactionClient;
const ZERO = new Prisma.Decimal(0);

/**
 * O‘quvchining to‘lovlarini oylik hisoblarga taqsimlaydi va keshlarni yangilaydi.
 *
 * - `Student.paidAmount` (COMPLETED to‘lovlar yig‘indisi) eng eski hisobdan boshlab (FIFO, period bo‘yicha)
 *   taqsimlanadi → har bir hisobning `paidAmount` va `status`i (UNPAID / PARTIAL / PAID).
 * - `Student.totalFee` = bekor qilinmagan hisoblar summasi. Demak qarz = totalFee − paidAmount.
 * - Ortiqcha to‘lov avans bo‘lib qoladi va keyingi yaratilgan hisobga avtomatik tushadi.
 *
 * Idempotent: istalgan payt (to‘lovdan, bekor qilishdan, hisob yaratilgandan keyin) chaqirish xavfsiz.
 * Provayder callbacklari ichida `tx` bilan chaqiriladi.
 */
export async function allocateStudentInvoices(db: Db, studentId: string): Promise<void> {
    const student = await db.student.findUnique({
        where: { id: studentId },
        select: { paidAmount: true, totalFee: true },
    });
    if (!student) return;
    const invoices = await db.invoice.findMany({
        where: { studentId, status: { not: InvoiceStatus.CANCELLED } },
        orderBy: [{ period: 'asc' }, { createdAt: 'asc' }],
        select: { id: true, amount: true, paidAmount: true, status: true, paidAt: true },
    });
    let remaining = Prisma.Decimal.max(new Prisma.Decimal(student.paidAmount), ZERO);
    let total = ZERO;
    const now = new Date();
    for (const inv of invoices) {
        const amount = new Prisma.Decimal(inv.amount);
        total = total.plus(amount);
        const alloc = Prisma.Decimal.min(remaining, amount);
        remaining = remaining.minus(alloc);
        const status = alloc.gte(amount)
            ? InvoiceStatus.PAID
            : alloc.gt(0) ? InvoiceStatus.PARTIAL : InvoiceStatus.UNPAID;
        if (!alloc.eq(inv.paidAmount) || status !== inv.status) {
            await db.invoice.update({
                where: { id: inv.id },
                data: {
                    paidAmount: alloc,
                    status,
                    paidAt: status === InvoiceStatus.PAID ? (inv.paidAt ?? now) : null,
                },
            });
        }
    }
    if (!total.eq(student.totalFee)) {
        await db.student.update({ where: { id: studentId }, data: { totalFee: total } });
    }
}
