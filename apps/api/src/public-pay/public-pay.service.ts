import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PaymentProvider, PaymentStatus, Prisma } from '@prisma/client';
import { toDataURL as qrToDataUrl } from 'qrcode';
import { PrismaService } from '../prisma/prisma.service';
import { PlatformSettingsService } from '../platform/platform-settings.service';
import { ClickPaymentService } from '../payments/providers/click.service';
import { PaynetPaymentService } from '../payments/providers/paynet.service';
import { normalizePhone } from '@avtomaktab/shared';

@Injectable()
export class PublicPayService {
    constructor(
        private prisma: PrismaService,
        private settings: PlatformSettingsService,
        private click: ClickPaymentService,
        private paynet: PaynetPaymentService,
    ) {}

    async publicBaseUrl(): Promise<string> {
        return ((await this.settings.get('APP_PUBLIC_URL')) || '').replace(/\/$/, '');
    }

    studentPayUrl(token: string, base?: string) {
        const b = (base || '').replace(/\/$/, '');
        return b ? `${b}/pay/s/${token}` : `/pay/s/${token}`;
    }

    async qrDataUrlFor(url: string) {
        return qrToDataUrl(url, {
            errorCorrectionLevel: 'M',
            margin: 1,
            width: 240,
            color: { dark: '#111111', light: '#ffffff' },
        });
    }

    async getStudentByToken(token: string) {
        const student = await this.prisma.student.findUnique({
            where: { payToken: token },
            select: {
                id: true,
                firstName: true,
                lastName: true,
                middleName: true,
                phone: true,
                totalFee: true,
                paidAmount: true,
                status: true,
                payToken: true,
                organizationId: true,
                organization: {
                    select: {
                        id: true,
                        name: true,
                        slug: true,
                        isActive: true,
                        primaryColor: true,
                    },
                },
            },
        });
        if (!student || !student.organization.isActive) {
            throw new NotFoundException('O‘quvchi topilmadi');
        }
        const totalFee = Number(student.totalFee);
        const paidAmount = Number(student.paidAmount);
        const debt = Math.max(0, totalFee - paidAmount);
        const click = await this.click.resolveOrg(student.organization.slug);
        const paynetCreds = await this.paynet.resolveOrg(student.organization.slug);
        const base = await this.publicBaseUrl();
        const payUrl = this.studentPayUrl(student.payToken, base);
        // Paynet o'quvchini telefon raqami bo'yicha topadi: terminal/ilovada shu raqam kiritiladi
        let paynetClientId: string | null = null;
        if (paynetCreds && student.phone) {
            try {
                paynetClientId = normalizePhone(student.phone);
            } catch {
                paynetClientId = student.phone;
            }
        }
        return {
            kind: 'student' as const,
            payToken: student.payToken,
            payUrl,
            firstName: student.firstName,
            lastName: student.lastName,
            middleName: student.middleName,
            fullName: [student.lastName, student.firstName, student.middleName].filter(Boolean).join(' '),
            totalFee,
            paidAmount,
            debt,
            canPay: debt > 0 && Boolean(click),
            clickEnabled: Boolean(click),
            paynetEnabled: Boolean(paynetCreds),
            paynetClientId,
            paynetAppUrl: paynetCreds?.appUrl ?? null,
            organization: {
                name: student.organization.name,
                slug: student.organization.slug,
                primaryColor: student.organization.primaryColor,
            },
        };
    }

    async initiateStudentClick(token: string, amountRaw?: number) {
        const student = await this.prisma.student.findUnique({
            where: { payToken: token },
            select: {
                id: true,
                phone: true,
                totalFee: true,
                paidAmount: true,
                organizationId: true,
                organization: { select: { slug: true, isActive: true, name: true } },
            },
        });
        if (!student || !student.organization.isActive) {
            throw new NotFoundException('O‘quvchi topilmadi');
        }
        const debt = Math.max(0, Number(student.totalFee) - Number(student.paidAmount));
        if (debt <= 0) throw new BadRequestException("Qarz yo'q");

        const pending = await this.prisma.payment.aggregate({
            where: {
                studentId: student.id,
                status: PaymentStatus.PENDING,
                provider: PaymentProvider.CLICK,
            },
            _sum: { amount: true },
        });
        const pendingSum = Number(pending._sum.amount || 0);
        const available = Math.max(0, debt - pendingSum);
        if (available <= 0) {
            throw new BadRequestException('Jarayondagi Click to‘lov bor. Biroz kutib qayta urinib ko‘ring.');
        }
        const amount = amountRaw != null ? Number(amountRaw) : available;
        if (!Number.isFinite(amount) || amount <= 0) {
            throw new BadRequestException("Summa noto'g'ri");
        }
        if (amount > available + 0.01) {
            throw new BadRequestException(`Maksimal summa ${available.toLocaleString('uz-UZ')} so‘m`);
        }

        const creds = await this.click.resolveOrg(student.organization.slug);
        if (!creds) {
            throw new BadRequestException('Click sozlanmagan');
        }

        const payment = await this.prisma.payment.create({
            data: {
                organizationId: student.organizationId,
                studentId: student.id,
                amount,
                provider: PaymentProvider.CLICK,
                description: 'QR orqali Click to‘lov',
                status: PaymentStatus.PENDING,
            },
        });

        const base = await this.publicBaseUrl();
        const returnUrl = base ? `${base}/api/v1/payments/return?paymentId=${payment.id}` : undefined;
        const paymentUrl = this.click.buildCheckoutUrl(creds, payment.id, amount, returnUrl);
        return {
            paymentId: payment.id,
            amount,
            paymentUrl,
        };
    }

    async studentPayCard(organizationId: string, studentId: string) {
        const student = await this.prisma.student.findFirst({
            where: { id: studentId, organizationId },
            select: {
                id: true,
                firstName: true,
                lastName: true,
                middleName: true,
                payToken: true,
                totalFee: true,
                paidAmount: true,
            },
        });
        if (!student) throw new NotFoundException("O'quvchi topilmadi");
        const base = await this.publicBaseUrl();
        const payUrl = this.studentPayUrl(student.payToken, base);
        const qrDataUrl = await this.qrDataUrlFor(payUrl);
        const totalFee = Number(student.totalFee);
        const paidAmount = Number(student.paidAmount);
        return {
            studentId: student.id,
            payToken: student.payToken,
            payUrl,
            qrDataUrl,
            fullName: [student.lastName, student.firstName, student.middleName].filter(Boolean).join(' '),
            debt: Math.max(0, totalFee - paidAmount),
        };
    }
}
