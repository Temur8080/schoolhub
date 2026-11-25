import {
    BadRequestException,
    ForbiddenException,
    Injectable,
    NotFoundException,
} from '@nestjs/common';
import { LessonType, PracticalWalkInStatus, Prisma, UserRole, WalkInBillingMode, WalkInPaymentMethod } from '@prisma/client';
import { normalizeLicenseCategory, normalizePhone } from '@avtomaktab/shared';
import { toDataURL as qrToDataUrl } from 'qrcode';
import { PrismaService } from '../prisma/prisma.service';
import { PlatformSettingsService } from '../platform/platform-settings.service';
import { JwtPayload } from '../common/current-user.decorator';
import { CheckoutWalkInDto, SetWalkInHourlyPriceDto, UpdateWalkInDto } from './walk-ins.dto';

/**
 * Mijoz telefoni: bo'sh bo'lsa null, aks holda +998XXXXXXXXX (12 raqam) ko'rinishida saqlanadi.
 * Paynet mijozni shu 12 xonali telefon bo'yicha topadi, shuning uchun noto'g'ri raqam qabul qilinmaydi.
 */
function normalizeCustomerPhone(raw: string | null | undefined): string | null {
    const trimmed = raw?.trim();
    if (!trimmed) return null;
    try {
        return normalizePhone(trimmed);
    } catch {
        throw new BadRequestException('Telefon raqami noto‘g‘ri. Format: +998901234567 (12 ta raqam)');
    }
}

function parseHourlyPrices(raw: unknown): Record<string, number> {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
    const out: Record<string, number> = {};
    for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
        const cat = normalizeLicenseCategory(key);
        const n = typeof value === 'number' ? value : Number(value);
        if (!cat || !Number.isFinite(n) || n <= 0) continue;
        out[cat] = Math.round(n);
    }
    return out;
}

function parseCategories(raw: unknown): string[] {
    if (!Array.isArray(raw)) return ['B'];
    const list = raw
        .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
        .map((item) => normalizeLicenseCategory(item))
        .filter(Boolean);
    return [...new Set(list)];
}

function money(v: Prisma.Decimal | number | string): number {
    return Math.round(Number(v));
}

function escapeHtml(s: string) {
    return s
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

const WALK_IN_INCLUDE = {
    instructor: { select: { id: true, firstName: true, lastName: true } },
    vehicle: { select: { id: true, plateNumber: true, brand: true, model: true } },
    createdBy: { select: { id: true, firstName: true, lastName: true } },
    schedule: { select: { id: true, startAt: true, endAt: true, title: true, location: true, practiceAreaId: true } },
    branch: { select: { id: true, name: true } },
} as const;

@Injectable()
export class WalkInsService {
    constructor(private prisma: PrismaService, private settings: PlatformSettingsService) {}

    /**
     * Telefon o‘quvchiga tegishli bo‘lsa — rad etiladi: Paynet telefon bo‘yicha o‘quvchini topadi,
     * to‘lov esa tashqi amaliy chekiga emas, o‘quvchi hisobiga tushib ketardi.
     * Istisno: shu telefon bilan tashqi amaliyda oldin ro‘yxatga olingan bo‘lsa, qayta kiritish mumkin.
     */
    private async assertPhoneNotStudent(organizationId: string, phone: string | null) {
        if (!phone) return;
        const student = await this.prisma.student.findFirst({
            where: { organizationId, phone },
            select: { firstName: true, lastName: true, middleName: true },
        });
        if (!student) return;
        const digits = phone.replace(/\D/g, ''); // 998XXXXXXXXX
        const local = digits.slice(3); // XXXXXXXXX (bazada qisqa ko‘rinishda ham bo‘lishi mumkin)
        const prior = await this.prisma.$queryRaw<{ n: number }[]>(Prisma.sql`
            SELECT 1 AS n FROM "PracticalWalkIn"
            WHERE "organizationId" = ${organizationId}
              AND regexp_replace(coalesce("customerPhone", ''), '[^0-9]', '', 'g') IN (${digits}, ${local})
            LIMIT 1`);
        if (prior.length > 0) return;
        const fullName = [student.lastName, student.firstName, student.middleName].filter(Boolean).join(' ');
        throw new BadRequestException(
            `Bu telefon raqami (${phone}) o‘quvchiga tegishli: ${fullName}. ` +
                'Tashqi amaliyga o‘quvchining raqamini kiritib bo‘lmaydi — boshqa raqam kiriting. ' +
                '(Faqat shu raqam bilan tashqi amaliyda oldin ro‘yxatga olingan bo‘lsa, qayta kiritish mumkin.)',
        );
    }

    private async publicBaseUrl() {
        return ((await this.settings.get('APP_PUBLIC_URL')) || '').replace(/\/$/, '');
    }

    walkInPayUrl(payToken: string, base?: string) {
        const b = (base || '').replace(/\/$/, '');
        return b ? `${b}/pay/w/${payToken}` : `/pay/w/${payToken}`;
    }

    assertCanAccessOrg(user: JwtPayload, organizationId: string) {
        if (user.organizationId && user.organizationId !== organizationId) {
            throw new ForbiddenException('Tashkilotga ruxsat yo‘q');
        }
    }

    async getPricing(organizationId: string) {
        const org = await this.prisma.organization.findUnique({
            where: { id: organizationId },
            select: {
                name: true,
                licenseCategories: true,
                walkInPracticalHourlyPrices: true,
                walkInPracticalLapPrices: true,
            },
        });
        if (!org) throw new NotFoundException('Tashkilot topilmadi');
        return {
            categories: parseCategories(org.licenseCategories),
            hourlyPrices: parseHourlyPrices(org.walkInPracticalHourlyPrices),
            lapPrices: parseHourlyPrices(org.walkInPracticalLapPrices),
            organizationName: org.name,
        };
    }

    async setHourlyPrice(organizationId: string, dto: SetWalkInHourlyPriceDto) {
        const category = normalizeLicenseCategory(dto.category);
        if (!category) throw new BadRequestException('Kategoriya bo‘sh');
        const unit = dto.unit === 'lap' ? 'lap' : 'hourly';
        const org = await this.prisma.organization.findUnique({
            where: { id: organizationId },
            select: {
                licenseCategories: true,
                walkInPracticalHourlyPrices: true,
                walkInPracticalLapPrices: true,
            },
        });
        if (!org) throw new NotFoundException('Tashkilot topilmadi');
        const categories = parseCategories(org.licenseCategories);
        if (!categories.includes(category)) {
            throw new BadRequestException('Avval toifani qo‘shing (Avtopark / sozlamalar)');
        }
        const hourlyPrices = parseHourlyPrices(org.walkInPracticalHourlyPrices);
        const lapPrices = parseHourlyPrices(org.walkInPracticalLapPrices);
        const target = unit === 'lap' ? lapPrices : hourlyPrices;
        const price = dto.price == null || Number(dto.price) <= 0 ? null : Math.round(Number(dto.price));
        if (price == null) delete target[category];
        else target[category] = price;
        await this.prisma.organization.update({
            where: { id: organizationId },
            data: unit === 'lap'
                ? { walkInPracticalLapPrices: lapPrices }
                : { walkInPracticalHourlyPrices: hourlyPrices },
        });
        return { categories, hourlyPrices, lapPrices, category, price, unit };
    }

    async list(
        organizationId: string,
        opts: { from?: string; to?: string; branchId?: string; status?: string },
    ) {
        const where: Prisma.PracticalWalkInWhereInput = { organizationId };
        if (opts.branchId) where.branchId = opts.branchId;
        if (opts.status && Object.values(PracticalWalkInStatus).includes(opts.status as PracticalWalkInStatus)) {
            where.status = opts.status as PracticalWalkInStatus;
        }
        if (opts.from || opts.to) {
            where.schedule = {
                is: {
                    ...(opts.to ? { startAt: { lte: new Date(opts.to) } } : {}),
                    ...(opts.from ? { endAt: { gte: new Date(opts.from) } } : {}),
                },
            };
        }
        const items = await this.prisma.practicalWalkIn.findMany({
            where,
            include: WALK_IN_INCLUDE,
            orderBy: [{ schedule: { startAt: 'asc' } }, { paidAt: 'desc' }],
            take: 200,
        });
        const base = await this.publicBaseUrl();
        return items.map((row) => this.serialize(row, base));
    }

    /** Narx/summani qo‘lda belgilash huquqi (web `canSetWalkInPrice` bilan bir xil). */
    static canOverrideAmount(user: JwtPayload) {
        return user.role === UserRole.DIRECTOR
            || user.role === UserRole.MODERATOR
            || user.role === UserRole.SUPER_ADMIN;
    }

    async checkout(organizationId: string, dto: CheckoutWalkInDto, user: JwtPayload) {
        const category = normalizeLicenseCategory(dto.category);
        if (!category) throw new BadRequestException('Kategoriya bo‘sh');

        const org = await this.prisma.organization.findUnique({
            where: { id: organizationId },
            select: {
                id: true,
                name: true,
                address: true,
                phone: true,
                inn: true,
                licenseCategories: true,
                walkInPracticalHourlyPrices: true,
                walkInPracticalLapPrices: true,
            },
        });
        if (!org) throw new NotFoundException('Tashkilot topilmadi');

        const categories = parseCategories(org.licenseCategories);
        if (!categories.includes(category)) {
            throw new BadRequestException(`Toifa ${category} tashkilotda yo‘q`);
        }
        const billingMode = dto.billingMode === 'LAP' ? WalkInBillingMode.LAP : WalkInBillingMode.HOURLY;
        const hourlyPrices = parseHourlyPrices(org.walkInPracticalHourlyPrices);
        const lapPrices = parseHourlyPrices(org.walkInPracticalLapPrices);

        const instructor = await this.prisma.user.findFirst({
            where: {
                id: dto.instructorId,
                organizationId,
                role: UserRole.INSTRUCTOR,
                isActive: true,
            },
            select: { id: true, firstName: true, lastName: true },
        });
        if (!instructor) throw new BadRequestException('Instruktor topilmadi');

        let vehicle: { id: string; plateNumber: string; brand: string | null; model: string | null } | null = null;
        if (dto.vehicleId) {
            vehicle = await this.prisma.vehicle.findFirst({
                where: { id: dto.vehicleId, organizationId },
                select: { id: true, plateNumber: true, brand: true, model: true },
            });
            if (!vehicle) throw new BadRequestException('Avtomobil topilmadi');
        }

        let practiceAreaName: string | null = null;
        if (dto.practiceAreaId) {
            const area = await this.prisma.practiceArea.findFirst({
                where: { id: dto.practiceAreaId, organizationId, isActive: true },
                select: { id: true, name: true },
            });
            if (!area) throw new BadRequestException('Poligon topilmadi');
            practiceAreaName = area.name;
        }

        const branchId = dto.branchId || user.branchId || null;
        if (branchId) {
            const branch = await this.prisma.branch.findFirst({
                where: { id: branchId, organizationId },
                select: { id: true },
            });
            if (!branch) throw new BadRequestException('Filial topilmadi');
        }

        const durationMinutes = Math.round(dto.durationMinutes);
        // Qo‘lda summa — faqat Direktor/Moderator (narx jadvalini chetlab o‘tadi)
        const manualAmount = dto.amount != null ? Math.round(Number(dto.amount)) : null;
        if (manualAmount != null && !WalkInsService.canOverrideAmount(user)) {
            throw new ForbiddenException('Summani qo‘lda faqat direktor yoki moderator kiritishi mumkin');
        }
        let hourlyRate = 0;
        let lapRate = 0;
        let laps = 0;
        let amount = 0;
        if (billingMode === WalkInBillingMode.LAP) {
            laps = Math.round(Number(dto.laps));
            if (!Number.isFinite(laps) || laps < 1) {
                throw new BadRequestException('Krug sonini kiriting');
            }
            lapRate = lapPrices[category] ?? 0;
            if (manualAmount != null) {
                // Chekda «laps × narx» to‘g‘ri chiqishi uchun 1 krug narxi summadan
                lapRate = Math.round(manualAmount / laps);
            } else if (!lapRate) {
                throw new BadRequestException(
                    `${category} toifasi uchun 1 krug narxi belgilanmagan (Direktor/Moderator)`,
                );
            }
            amount = manualAmount ?? lapRate * laps;
        } else {
            hourlyRate = hourlyPrices[category] ?? 0;
            if (manualAmount != null) {
                hourlyRate = Math.round((manualAmount * 60) / Math.max(durationMinutes, 1));
            } else if (!hourlyRate) {
                throw new BadRequestException(
                    `${category} toifasi uchun soatlik narx belgilanmagan (Direktor/Moderator)`,
                );
            }
            amount = manualAmount ?? Math.round((hourlyRate * durationMinutes) / 60);
        }
        if (amount <= 0) throw new BadRequestException('Summa noto‘g‘ri');

        // Chek yaratishda faqat Naqd yoki Click. Paynet faqat QR to‘lov sahifasida (public-pay) ishlaydi.
        const paymentMethod =
            dto.paymentMethod === 'CLICK' ? WalkInPaymentMethod.CLICK : WalkInPaymentMethod.CASH;

        const startAt = dto.startAt ? new Date(dto.startAt) : new Date();
        if (Number.isNaN(startAt.getTime())) throw new BadRequestException('startAt noto‘g‘ri');
        const endAt = new Date(startAt.getTime() + durationMinutes * 60_000);

        const customerName = dto.customerName.trim();
        const customerPhone = normalizeCustomerPhone(dto.customerPhone);
        await this.assertPhoneNotStudent(organizationId, customerPhone);
        const title = billingMode === WalkInBillingMode.LAP
            ? `Tashqi amaliy · ${category} · ${laps} krug · ${customerName}`
            : `Tashqi amaliy · ${category} · ${customerName}`;

        let result: Awaited<ReturnType<WalkInsService['createCheckout']>> | undefined;
        for (let attempt = 0; attempt < 4; attempt++) {
            try {
                result = await this.createCheckout(organizationId, {
                    branchId,
                    instructorId: instructor.id,
                    vehicleId: vehicle?.id ?? null,
                    practiceAreaId: dto.practiceAreaId || null,
                    practiceAreaName,
                    title,
                    startAt,
                    endAt,
                    customerName,
                    customerPhone,
                    category,
                    billingMode,
                    durationMinutes,
                    laps,
                    hourlyRate,
                    lapRate,
                    amount,
                    paymentMethod,
                    notes: dto.notes?.trim() || null,
                    createdById: user.sub || null,
                });
                break;
            } catch (err) {
                const retry = err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002' && attempt < 3;
                if (!retry) throw err;
            }
        }
        if (!result) throw new BadRequestException('Chek raqami band. Qayta urinib ko‘ring');

        const base = await this.publicBaseUrl();
        const serialized = this.serialize(result, base);
        return {
            ...serialized,
            receiptHtml: await this.buildReceiptHtml({
                orgName: org.name,
                orgAddress: org.address,
                orgPhone: org.phone,
                orgInn: org.inn,
                walkIn: serialized,
                payUrl: serialized.payUrl,
            }),
        };
    }

    private async createCheckout(
        organizationId: string,
        input: {
            branchId: string | null;
            instructorId: string;
            vehicleId: string | null;
            practiceAreaId: string | null;
            practiceAreaName: string | null;
            title: string;
            startAt: Date;
            endAt: Date;
            customerName: string;
            customerPhone: string | null;
            category: string;
            billingMode: WalkInBillingMode;
            durationMinutes: number;
            laps: number;
            hourlyRate: number;
            lapRate: number;
            amount: number;
            paymentMethod: WalkInPaymentMethod;
            notes: string | null;
            createdById: string | null;
        },
    ) {
        const isClick = input.paymentMethod === WalkInPaymentMethod.CLICK;
        return this.prisma.$transaction(async (tx) => {
            await this.assertSlotFree(tx, organizationId, input.startAt, input.endAt, input.instructorId, input.vehicleId);
            const year = input.startAt.getFullYear();
            const receiptNumber = await this.nextReceiptNumber(tx, organizationId, year);

            const schedule = await tx.schedule.create({
                data: {
                    branchId: input.branchId,
                    instructorId: input.instructorId,
                    vehicleId: input.vehicleId,
                    practiceAreaId: input.practiceAreaId,
                    lessonType: LessonType.PRACTICAL,
                    title: input.title,
                    startAt: input.startAt,
                    endAt: input.endAt,
                    location: input.practiceAreaName || 'Poligon',
                    bookingStatus: 'CONFIRMED',
                },
            });

            return tx.practicalWalkIn.create({
                data: {
                    organizationId,
                    branchId: input.branchId,
                    customerName: input.customerName,
                    customerPhone: input.customerPhone,
                    category: input.category,
                    billingMode: input.billingMode,
                    durationMinutes: input.durationMinutes,
                    laps: input.laps,
                    hourlyRate: input.hourlyRate,
                    lapRate: input.lapRate,
                    amount: input.amount,
                    instructorId: input.instructorId,
                    vehicleId: input.vehicleId,
                    scheduleId: schedule.id,
                    receiptNumber,
                    paymentMethod: input.paymentMethod,
                    paidAt: isClick ? null : new Date(),
                    status: isClick ? PracticalWalkInStatus.PENDING_PAYMENT : PracticalWalkInStatus.PAID,
                    notes: input.notes,
                    createdById: input.createdById,
                },
                include: WALK_IN_INCLUDE,
            });
        });
    }

    /** O‘chirilgan cheklar tufayli count() band raqam qaytarmasligi uchun oxirgi raqamdan keyingisi. */
    private async nextReceiptNumber(
        tx: Prisma.TransactionClient,
        organizationId: string,
        year: number,
    ) {
        const prefix = `WI-${year}-`;
        const latest = await tx.practicalWalkIn.findFirst({
            where: { organizationId, receiptNumber: { startsWith: prefix } },
            orderBy: { receiptNumber: 'desc' },
            select: { receiptNumber: true },
        });
        const tail = latest?.receiptNumber.slice(prefix.length) ?? '';
        const seq = /^\d+$/.test(tail) ? Number(tail) : 0;
        return `${prefix}${String(seq + 1).padStart(5, '0')}`;
    }

    async getReceiptHtml(organizationId: string, id: string) {
        const org = await this.prisma.organization.findUnique({
            where: { id: organizationId },
            select: { name: true, address: true, phone: true, inn: true },
        });
        if (!org) throw new NotFoundException('Tashkilot topilmadi');
        const walkIn = await this.prisma.practicalWalkIn.findFirst({
            where: { id, organizationId },
            include: WALK_IN_INCLUDE,
        });
        if (!walkIn) throw new NotFoundException('Yozuv topilmadi');
        const base = await this.publicBaseUrl();
        const serialized = this.serialize(walkIn, base);
        return await this.buildReceiptHtml({
            orgName: org.name,
            orgAddress: org.address,
            orgPhone: org.phone,
            orgInn: org.inn,
            walkIn: serialized,
            payUrl: serialized.payUrl,
        });
    }

    async update(organizationId: string, id: string, dto: UpdateWalkInDto) {
        const existing = await this.prisma.practicalWalkIn.findFirst({
            where: { id, organizationId },
            include: { schedule: { select: { id: true, startAt: true, practiceAreaId: true, location: true } } },
        });
        if (!existing) throw new NotFoundException('Yozuv topilmadi');
        if (existing.status === PracticalWalkInStatus.CANCELLED) {
            throw new BadRequestException('Bekor qilingan yozuvni tahrirlab bo‘lmaydi');
        }

        const instructorId = dto.instructorId || existing.instructorId;
        const instructor = await this.prisma.user.findFirst({
            where: { id: instructorId, organizationId, role: UserRole.INSTRUCTOR, isActive: true },
            select: { id: true },
        });
        if (!instructor) throw new BadRequestException('Instruktor topilmadi');

        const vehicleId = dto.vehicleId === undefined ? existing.vehicleId : dto.vehicleId || null;
        if (vehicleId) {
            const vehicle = await this.prisma.vehicle.findFirst({
                where: { id: vehicleId, organizationId },
                select: { id: true },
            });
            if (!vehicle) throw new BadRequestException('Avtomobil topilmadi');
        }

        const practiceAreaId = dto.practiceAreaId === undefined
            ? existing.schedule?.practiceAreaId ?? null
            : dto.practiceAreaId || null;
        let practiceAreaName = existing.schedule?.location || 'Poligon';
        if (practiceAreaId) {
            const area = await this.prisma.practiceArea.findFirst({
                where: { id: practiceAreaId, organizationId, isActive: true },
                select: { name: true },
            });
            if (!area) throw new BadRequestException('Poligon topilmadi');
            practiceAreaName = area.name;
        } else if (dto.practiceAreaId === null || dto.practiceAreaId === '') {
            practiceAreaName = 'Poligon';
        }

        const durationMinutes = dto.durationMinutes != null
            ? Math.round(dto.durationMinutes)
            : existing.durationMinutes;
        const startAt = dto.startAt
            ? new Date(dto.startAt)
            : existing.schedule?.startAt ?? existing.paidAt ?? existing.createdAt;
        if (Number.isNaN(startAt.getTime())) throw new BadRequestException('startAt noto‘g‘ri');
        const endAt = new Date(startAt.getTime() + durationMinutes * 60_000);
        const customerName = dto.customerName?.trim() || existing.customerName;
        const customerPhone = dto.customerPhone === undefined
            ? existing.customerPhone
            : normalizeCustomerPhone(dto.customerPhone);
        if (dto.customerPhone !== undefined) await this.assertPhoneNotStudent(organizationId, customerPhone);
        const title = existing.billingMode === WalkInBillingMode.LAP
            ? `Tashqi amaliy · ${existing.category} · ${existing.laps} krug · ${customerName}`
            : `Tashqi amaliy · ${existing.category} · ${customerName}`;

        const updated = await this.prisma.$transaction(async (tx) => {
            await this.assertSlotFree(
                tx,
                organizationId,
                startAt,
                endAt,
                instructorId,
                vehicleId,
                id,
            );
            let scheduleId = existing.scheduleId;
            if (scheduleId) {
                await tx.schedule.update({
                    where: { id: scheduleId },
                    data: {
                        instructorId,
                        vehicleId,
                        practiceAreaId,
                        title,
                        startAt,
                        endAt,
                        location: practiceAreaName,
                        bookingStatus: 'CONFIRMED',
                    },
                });
            } else {
                const schedule = await tx.schedule.create({
                    data: {
                        branchId: existing.branchId,
                        instructorId,
                        vehicleId,
                        practiceAreaId,
                        lessonType: LessonType.PRACTICAL,
                        title,
                        startAt,
                        endAt,
                        location: practiceAreaName,
                        bookingStatus: 'CONFIRMED',
                    },
                });
                scheduleId = schedule.id;
            }
            return tx.practicalWalkIn.update({
                where: { id },
                data: {
                    customerName,
                    customerPhone,
                    instructorId,
                    vehicleId,
                    durationMinutes,
                    scheduleId,
                    notes: dto.notes === undefined ? existing.notes : dto.notes?.trim() || null,
                },
                include: WALK_IN_INCLUDE,
            });
        });
        return this.serialize(updated);
    }

    async complete(organizationId: string, id: string) {
        const existing = await this.prisma.practicalWalkIn.findFirst({
            where: { id, organizationId },
        });
        if (!existing) throw new NotFoundException('Yozuv topilmadi');
        if (existing.status === PracticalWalkInStatus.CANCELLED) {
            throw new BadRequestException('Bekor qilingan yozuvni yakunlab bo‘lmaydi');
        }
        if (existing.status === PracticalWalkInStatus.PENDING_PAYMENT) {
            throw new BadRequestException('Avval Click to‘lovini yakunlang');
        }
        const updated = await this.prisma.practicalWalkIn.update({
            where: { id },
            data: { status: PracticalWalkInStatus.COMPLETED },
            include: WALK_IN_INCLUDE,
        });
        return this.serialize(updated);
    }

    async cancel(organizationId: string, id: string) {
        const existing = await this.prisma.practicalWalkIn.findFirst({
            where: { id, organizationId },
        });
        if (!existing) throw new NotFoundException('Yozuv topilmadi');
        if (existing.status === PracticalWalkInStatus.CANCELLED) {
            return this.serialize(
                await this.prisma.practicalWalkIn.findFirstOrThrow({
                    where: { id },
                    include: WALK_IN_INCLUDE,
                }),
            );
        }
        const updated = await this.prisma.$transaction(async (tx) => {
            if (existing.scheduleId) {
                await tx.schedule.update({
                    where: { id: existing.scheduleId },
                    data: { bookingStatus: 'CANCELLED' },
                });
            }
            return tx.practicalWalkIn.update({
                where: { id },
                data: { status: PracticalWalkInStatus.CANCELLED },
                include: WALK_IN_INCLUDE,
            });
        });
        return this.serialize(updated);
    }

    async remove(organizationId: string, id: string) {
        const existing = await this.prisma.practicalWalkIn.findFirst({
            where: { id, organizationId },
        });
        if (!existing) throw new NotFoundException('Yozuv topilmadi');
        const scheduleId = existing.scheduleId;
        await this.prisma.$transaction(async (tx) => {
            await tx.practicalWalkIn.delete({ where: { id } });
            if (scheduleId) {
                await tx.schedule.delete({ where: { id: scheduleId } }).catch(() => undefined);
            }
        });
        return { deleted: true, id };
    }

    private async assertSlotFree(
        tx: Prisma.TransactionClient,
        organizationId: string,
        startAt: Date,
        endAt: Date,
        instructorId: string,
        vehicleId: string | null,
        excludeWalkInId?: string,
    ) {
        const resource: Prisma.LessonBookingWhereInput[] = [{ instructorId }];
        if (vehicleId)
            resource.push({ vehicleId });
        const booking = await tx.lessonBooking.findFirst({
            where: {
                organizationId,
                status: { in: ['PENDING', 'CONFIRMED'] },
                startAt: { lt: endAt },
                endAt: { gt: startAt },
                OR: resource,
            },
            select: { instructorId: true, vehicleId: true },
        });
        if (booking) {
            const vehicleBusy = Boolean(vehicleId) && booking.vehicleId === vehicleId;
            const instructorBusy = booking.instructorId === instructorId;
            if (instructorBusy && vehicleBusy) {
                throw new BadRequestException('Bu vaqtda instruktor va mashina amaliy darsga band');
            }
            if (vehicleBusy) {
                throw new BadRequestException('Bu mashina shu vaqtda amaliy darsga band');
            }
            throw new BadRequestException('Bu vaqtda instruktor amaliy darsga band');
        }
        const other = await tx.practicalWalkIn.findFirst({
            where: {
                organizationId,
                status: { not: 'CANCELLED' },
                ...(excludeWalkInId ? { id: { not: excludeWalkInId } } : {}),
                schedule: {
                    is: {
                        startAt: { lt: endAt },
                        endAt: { gt: startAt },
                    },
                },
                OR: [
                    { instructorId },
                    ...(vehicleId ? [{ vehicleId }] : []),
                ],
            },
            select: { instructorId: true, vehicleId: true },
        });
        if (!other)
            return;
        const vehicleBusy = Boolean(vehicleId) && other.vehicleId === vehicleId;
        const instructorBusy = other.instructorId === instructorId;
        if (instructorBusy && vehicleBusy) {
            throw new BadRequestException('Bu vaqtda instruktor va mashina boshqa tashqi amaliyotga band');
        }
        if (vehicleBusy) {
            throw new BadRequestException('Bu mashina shu vaqtda boshqa tashqi amaliyotga band');
        }
        throw new BadRequestException('Bu vaqtda instruktor boshqa tashqi amaliyotga band');
    }

    private serialize(
        row: {
            id: string;
            organizationId: string;
            branchId: string | null;
            customerName: string;
            customerPhone: string | null;
            category: string;
            billingMode: WalkInBillingMode;
            durationMinutes: number;
            laps: number;
            hourlyRate: Prisma.Decimal | number;
            lapRate: Prisma.Decimal | number;
            amount: Prisma.Decimal | number;
            instructorId: string;
            vehicleId: string | null;
            scheduleId: string | null;
            receiptNumber: string;
            payToken?: string;
            paymentMethod?: WalkInPaymentMethod;
            paidAt: Date | null;
            status: PracticalWalkInStatus;
            notes: string | null;
            createdById: string | null;
            createdAt: Date;
            instructor?: { id: string; firstName: string; lastName: string };
            vehicle?: { id: string; plateNumber: string; brand: string | null; model: string | null } | null;
            createdBy?: { id: string; firstName: string; lastName: string } | null;
            schedule?: { id: string; startAt: Date; endAt: Date; title: string | null; location: string | null; practiceAreaId: string | null } | null;
            branch?: { id: string; name: string } | null;
        },
        publicBase?: string,
    ) {
        const payToken = row.payToken || '';
        const payUrl = payToken ? this.walkInPayUrl(payToken, publicBase) : '';
        return {
            id: row.id,
            organizationId: row.organizationId,
            branchId: row.branchId,
            customerName: row.customerName,
            customerPhone: row.customerPhone,
            category: row.category,
            billingMode: row.billingMode,
            durationMinutes: row.durationMinutes,
            laps: row.laps,
            hourlyRate: money(row.hourlyRate),
            lapRate: money(row.lapRate),
            amount: money(row.amount),
            instructorId: row.instructorId,
            vehicleId: row.vehicleId,
            scheduleId: row.scheduleId,
            receiptNumber: row.receiptNumber,
            payToken,
            payUrl,
            paymentMethod: row.paymentMethod ?? WalkInPaymentMethod.CASH,
            paidAt: row.paidAt ? row.paidAt.toISOString() : null,
            status: row.status,
            notes: row.notes,
            createdById: row.createdById,
            createdAt: row.createdAt.toISOString(),
            instructor: row.instructor,
            vehicle: row.vehicle ?? null,
            createdBy: row.createdBy ?? null,
            schedule: row.schedule
                ? {
                      id: row.schedule.id,
                      startAt: row.schedule.startAt.toISOString(),
                      endAt: row.schedule.endAt.toISOString(),
                      title: row.schedule.title,
                      location: row.schedule.location,
                      practiceAreaId: row.schedule.practiceAreaId,
                  }
                : null,
            branch: row.branch ?? null,
        };
    }

    private async buildReceiptHtml(opts: {
        orgName: string;
        orgAddress: string | null;
        orgPhone: string | null;
        orgInn: string | null;
        walkIn: ReturnType<WalkInsService['serialize']>;
        payUrl?: string;
    }) {
        const w = opts.walkIn;
        const slotStart = w.schedule?.startAt
            ? new Date(w.schedule.startAt)
            : new Date(w.paidAt || w.createdAt);
        const slotEnd = w.schedule?.endAt
            ? new Date(w.schedule.endAt)
            : new Date(slotStart.getTime() + w.durationMinutes * 60_000);
        const bookingWhen = `${formatTashkent(slotStart)}–${formatTashkentTime(slotEnd)}`;
        const isPending = w.status === PracticalWalkInStatus.PENDING_PAYMENT;
        const paidWhen = w.paidAt
            ? formatTashkent(new Date(w.paidAt))
            : isPending
              ? 'Click orqali (kutilmoqda)'
              : '—';
        const instructorName = w.instructor
            ? `${w.instructor.lastName} ${w.instructor.firstName}`
            : '—';
        const vehicleLabel = w.vehicle
            ? `${w.vehicle.plateNumber}${w.vehicle.brand || w.vehicle.model ? ` · ${[w.vehicle.brand, w.vehicle.model].filter(Boolean).join(' ')}` : ''}`
            : 'Faqat instruktor';
        const operator = w.createdBy
            ? `${w.createdBy.lastName} ${w.createdBy.firstName}`
            : '—';
        const hours = (w.durationMinutes / 60).toFixed(w.durationMinutes % 60 === 0 ? 0 : 1);
        const isLap = w.billingMode === 'LAP';
        const payUrl = opts.payUrl || w.payUrl;
        const qrDataUrl = payUrl
            ? await qrToDataUrl(payUrl, {
                  errorCorrectionLevel: 'M',
                  margin: 1,
                  width: 160,
                  color: { dark: '#111111', light: '#ffffff' },
              })
            : '';
        // To‘lov usuli chekda ko‘rinadi: naqd / Click / Paynet
        const payLabel =
            w.paymentMethod === WalkInPaymentMethod.CLICK
                ? isPending
                    ? 'Jami (Click — to‘lanmagan)'
                    : 'Jami (Click)'
                : w.paymentMethod === WalkInPaymentMethod.PAYNET
                  ? 'Jami (Paynet)'
                  : 'Jami (naqd)';
        const qrCaption = isPending
            ? 'Click orqali to‘lash uchun skanerlang'
            : 'Chek / to‘lov sahifasi';

        return `<!DOCTYPE html>
<html lang="uz">
<head>
<meta charset="utf-8"/>
<title>Chek ${escapeHtml(w.receiptNumber)}</title>
<style>
  @page { size: 80mm auto; margin: 6mm; }
  body { font-family: system-ui, -apple-system, sans-serif; font-size: 13px; color: #111; max-width: 320px; margin: 0 auto; padding: 12px; }
  h1 { font-size: 16px; margin: 0 0 4px; text-align: center; }
  .sub { text-align: center; color: #555; font-size: 11px; margin-bottom: 12px; }
  .row { display: flex; justify-content: space-between; gap: 8px; margin: 4px 0; }
  .label { color: #555; }
  .val { font-weight: 600; text-align: right; }
  .hr { border: none; border-top: 1px dashed #999; margin: 10px 0; }
  .total { font-size: 18px; font-weight: 700; }
  .qr { margin-top: 14px; text-align: center; }
  .qr img { width: 140px; height: 140px; image-rendering: pixelated; }
  .qr-caption { margin-top: 4px; font-size: 10px; color: #666; }
  .actions { margin-top: 16px; text-align: center; }
  @media print { .actions { display: none; } body { padding: 0; } }
</style>
</head>
<body>
  <h1>${escapeHtml(opts.orgName)}</h1>
  <div class="sub">
    ${opts.orgAddress ? escapeHtml(opts.orgAddress) + '<br/>' : ''}
    ${opts.orgPhone ? 'Tel: ' + escapeHtml(opts.orgPhone) + '<br/>' : ''}
    ${opts.orgInn ? 'STIR: ' + escapeHtml(opts.orgInn) + '<br/>' : ''}
    Tashqi amaliy mashg‘ulot cheki
  </div>
  <hr class="hr"/>
  <div class="row"><span class="label">Chek №</span><span class="val">${escapeHtml(w.receiptNumber)}</span></div>
  <div class="row"><span class="label">Bron</span><span class="val">${escapeHtml(bookingWhen)}</span></div>
  <div class="row"><span class="label">To‘lov</span><span class="val">${escapeHtml(paidWhen)}</span></div>
  <div class="row"><span class="label">Mijoz</span><span class="val">${escapeHtml(w.customerName)}</span></div>
  ${w.customerPhone ? `<div class="row"><span class="label">Telefon</span><span class="val">${escapeHtml(w.customerPhone)}</span></div>` : ''}
  <hr class="hr"/>
  <div class="row"><span class="label">Toifa</span><span class="val">${escapeHtml(w.category)}</span></div>
  ${isLap
        ? `<div class="row"><span class="label">Krug</span><span class="val">${w.laps} × ${hourlyFmt(w.lapRate)} so‘m</span></div>
  <div class="row"><span class="label">Jadval</span><span class="val">${hours} soat (${w.durationMinutes} daq)</span></div>`
        : `<div class="row"><span class="label">Davomiylik</span><span class="val">${hours} soat (${w.durationMinutes} daq)</span></div>
  <div class="row"><span class="label">Soatlik</span><span class="val">${hourlyFmt(w.hourlyRate)} so‘m</span></div>`}
  <div class="row"><span class="label">Instruktor</span><span class="val">${escapeHtml(instructorName)}</span></div>
  <div class="row"><span class="label">Avtomobil</span><span class="val">${escapeHtml(vehicleLabel)}</span></div>
  <hr class="hr"/>
  <div class="row total"><span>${escapeHtml(payLabel)}</span><span>${hourlyFmt(w.amount)} so‘m</span></div>
  <div class="row"><span class="label">Operator</span><span class="val">${escapeHtml(operator)}</span></div>
  ${qrDataUrl ? `<div class="qr"><img src="${qrDataUrl}" alt="QR"/><div class="qr-caption">${escapeHtml(qrCaption)}<br/>${escapeHtml(w.receiptNumber)}</div></div>` : ''}
  <div class="actions">
    <button onclick="window.print()">Chop etish / PDF</button>
  </div>
</body>
</html>`;
    }
}

const TASHKENT: Intl.DateTimeFormatOptions = { timeZone: 'Asia/Tashkent' };

function formatTashkent(value: Date) {
    return value.toLocaleString('uz-UZ', {
        ...TASHKENT,
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
    });
}

function formatTashkentTime(value: Date) {
    return value.toLocaleTimeString('uz-UZ', {
        ...TASHKENT,
        hour: '2-digit',
        minute: '2-digit',
    });
}

function hourlyFmt(n: number) {
    return n.toLocaleString('uz-UZ');
}
