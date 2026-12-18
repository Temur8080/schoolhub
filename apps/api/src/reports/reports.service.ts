import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { isCameraOnline } from '../cameras/camera-online.util';
import { tashkentParts } from '../common/geo.util';
import { ExpensesService } from '../expenses/expenses.service';
@Injectable()
export class ReportsService {
    constructor(private prisma: PrismaService, private expenses: ExpensesService) { }
    /**
     * Oylar kesimida moliya: hisoblangan (oylik hisoblar), kassaga tushgan kirim, chiqim va sof natija.
     * `toMonth` (YYYY-MM) bilan tugaydigan `months` oy.
     */
    /** `period` (YYYY-MM-DD) berilsa, o'sha kunlar uchun aniq yig'indi ham qaytadi; hisoblar oylik — davr tegib o'tgan oylar olinadi. */
    async getFinanceTrend(organizationId: string, toMonth?: string, months = 6, branchId?: string, period?: { from?: string; to?: string }) {
        const n = Math.min(24, Math.max(1, months));
        const now = new Date();
        const m = /^(\d{4})-(\d{2})$/.exec(toMonth ?? '');
        const endY = m ? Number(m[1]) : now.getFullYear();
        const endM = m ? Number(m[2]) - 1 : now.getMonth();
        const list = Array.from({ length: n }, (_, i) => {
            const d = new Date(endY, endM - (n - 1 - i), 1);
            const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
            return { key, from: d, to: new Date(d.getFullYear(), d.getMonth() + 1, 0, 23, 59, 59, 999) };
        });
        const day = (v: string | undefined, end: boolean) => {
            const dm = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v ?? '');
            return dm ? (end ? new Date(+dm[1], +dm[2] - 1, +dm[3], 23, 59, 59, 999) : new Date(+dm[1], +dm[2] - 1, +dm[3])) : null;
        };
        const pFrom = day(period?.from, false);
        const pTo = day(period?.to, true);
        const hasPeriod = !!(pFrom && pTo && pFrom <= pTo);
        const periodKeys: string[] = [];
        if (hasPeriod) {
            for (let d = new Date(pFrom!.getFullYear(), pFrom!.getMonth(), 1); d <= pTo! && periodKeys.length < 60; d = new Date(d.getFullYear(), d.getMonth() + 1, 1)) {
                periodKeys.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
            }
        }
        const rangeFrom = hasPeriod && pFrom! < list[0].from ? pFrom! : list[0].from;
        const rangeTo = hasPeriod && pTo! > list[n - 1].to ? pTo! : list[n - 1].to;
        const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        const studentFilter = branchId ? { student: { OR: [{ branchId }, { branchId: null }] } } : {};
        const [payments, invoices, feed] = await Promise.all([
            this.prisma.payment.findMany({
                where: { organizationId, status: 'COMPLETED', OR: [{ paidAt: { gte: rangeFrom, lte: rangeTo } }, { paidAt: null, createdAt: { gte: rangeFrom, lte: rangeTo } }], ...studentFilter },
                select: { amount: true, paidAt: true, createdAt: true, provider: true },
            }),
            this.prisma.invoice.groupBy({
                by: ['period'],
                where: { organizationId, period: { in: [...new Set([...list.map((x) => x.key), ...periodKeys])] }, status: { not: 'CANCELLED' }, ...(branchId ? { group: { branchId } } : {}) },
                _sum: { amount: true, paidAmount: true },
            }),
            this.expenses.collectFeed(organizationId, { from: ymd(rangeFrom), to: ymd(rangeTo), branchId }),
        ]);
        const monthKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        const rows = new Map(list.map((x) => [x.key, {
            month: x.key, billed: 0, collected: 0, income: 0, expenses: 0, net: 0,
            byProvider: {} as Record<string, number>, byCategory: {} as Record<string, number>,
        }]));
        for (const p of payments) {
            const r = rows.get(monthKey(p.paidAt ?? p.createdAt));
            if (!r) continue;
            const amt = Number(p.amount);
            r.income += amt;
            r.byProvider[p.provider] = (r.byProvider[p.provider] ?? 0) + amt;
        }
        for (const inv of invoices) {
            const r = rows.get(inv.period);
            if (!r) continue;
            r.billed = Number(inv._sum.amount ?? 0);
            r.collected = Number(inv._sum.paidAmount ?? 0);
        }
        for (const e of feed) {
            const r = rows.get(monthKey(new Date(e.spentAt)));
            if (!r) continue;
            r.expenses += e.amount;
            r.byCategory[String(e.category)] = (r.byCategory[String(e.category)] ?? 0) + e.amount;
        }
        const months_ = [...rows.values()].map((r) => ({ ...r, net: r.income - r.expenses }));
        if (!hasPeriod) return { months: months_, period: null };
        const inP = (d: Date) => d >= pFrom! && d <= pTo!;
        const sum = { from: period!.from!, to: period!.to!, months: periodKeys, billed: 0, collected: 0, income: 0, expenses: 0, net: 0, byProvider: {} as Record<string, number>, byCategory: {} as Record<string, number> };
        for (const p of payments) {
            if (!inP(p.paidAt ?? p.createdAt)) continue;
            const amt = Number(p.amount);
            sum.income += amt;
            sum.byProvider[p.provider] = (sum.byProvider[p.provider] ?? 0) + amt;
        }
        for (const inv of invoices) {
            if (!periodKeys.includes(inv.period)) continue;
            sum.billed += Number(inv._sum.amount ?? 0);
            sum.collected += Number(inv._sum.paidAmount ?? 0);
        }
        for (const e of feed) {
            if (!inP(new Date(e.spentAt))) continue;
            sum.expenses += e.amount;
            sum.byCategory[String(e.category)] = (sum.byCategory[String(e.category)] ?? 0) + e.amount;
        }
        sum.net = sum.income - sum.expenses;
        return { months: months_, period: sum };
    }
    async getDashboard(organizationId: string) {
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        const tomorrow = new Date(today);
        tomorrow.setDate(tomorrow.getDate() + 1);
        const gpsOnlineSince = new Date(Date.now() - 15 * 60 * 1000);
        const lessonDay = this.lessonDate();
        const [totalStudents, activeStudents, totalGroups, monthlyRevenue, recentEnrollments, vehiclesActive, gpsOnline, camerasOnline, camerasTotal, openLeads, lessonsToday, attendanceToday, alertsOpen,] = await Promise.all([
            // Ro‘yxatdagi qoida bilan bir xil: chiqib ketgan (DROPPED) o‘quvchilar hisobga olinmaydi
            this.prisma.student.count({ where: { organizationId, status: { not: 'DROPPED' } } }),
            this.prisma.student.count({ where: { organizationId, status: { in: ['ENROLLED', 'ACTIVE'] } } }),
            this.prisma.group.count({ where: { organizationId, isActive: true } }),
            this.getMonthlyRevenue(organizationId),
            this.prisma.student.count({
                where: {
                    organizationId,
                    status: { not: 'DROPPED' },
                    enrolledAt: { gte: new Date(new Date().getFullYear(), new Date().getMonth(), 1) },
                },
            }),
            this.prisma.vehicle.count({ where: { organizationId, status: 'ACTIVE' } }),
            this.prisma.gpsDevice.count({
                where: { organizationId, isActive: true, lastSeenAt: { gte: gpsOnlineSince } },
            }),
            this.prisma.securityCamera.findMany({
                where: { organizationId, isActive: true },
                select: {
                    status: true,
                    lastSeenAt: true,
                    credentialsSet: true,
                    agent: { select: { lastSeenAt: true, isActive: true } },
                },
            }).then((cams) => cams.filter((c) => isCameraOnline(c)).length),
            this.prisma.securityCamera.count({ where: { organizationId, isActive: true } }),
            this.prisma.crmLead.count({ where: { organizationId, status: 'LEAD' } }),
            this.timetableToday(organizationId).then((rows) => rows.length),
            this.prisma.lessonAttendance.groupBy({
                by: ['status'],
                where: { lesson: { organizationId, date: lessonDay } },
                _count: { _all: true },
            }),
            this.prisma.gpsAlert.count({
                where: {
                    resolved: false,
                    createdAt: { gte: today, lt: tomorrow },
                    device: { organizationId },
                },
            }),
        ]);
        const att = (st: string) => attendanceToday.find((r) => r.status === st)?._count._all ?? 0;
        const present = att('PRESENT') + att('LATE');
        const absent = att('ABSENT');
        return {
            totalStudents,
            activeStudents,
            totalGroups,
            monthlyRevenue,
            recentEnrollments,
            ops: {
                vehiclesActive,
                gpsOnline,
                camerasOnline,
                camerasTotal,
                openLeads,
                lessonsToday,
                presentToday: present,
                absentToday: absent,
                attendanceRateToday: present + absent > 0 ? Math.round((present / (present + absent)) * 100) : null,
                alertsOpen,
            },
        };
    }
    /** Bugungi mahalliy sana (Lesson.date bilan solishtirish uchun, UTC yarim tun). */
    private lessonDate(at = new Date()) {
        const p = tashkentParts(at);
        return new Date(Date.UTC(p.year, p.month - 1, p.day));
    }
    /** Joriy o‘quv yilining bugungi darslari (jadval bo‘yicha). */
    private async timetableToday(organizationId: string) {
        const p = tashkentParts();
        if (p.dayOfWeek === 0)
            return [];
        const year = await this.prisma.academicYear.findFirst({ where: { organizationId, isCurrent: true }, select: { id: true } });
        if (!year)
            return [];
        return this.prisma.timetableEntry.findMany({
            where: { organizationId, academicYearId: year.id, dayOfWeek: p.dayOfWeek, group: { isActive: true } },
            select: {
                id: true,
                periodNumber: true,
                group: { select: { id: true, name: true } },
                subject: { select: { name: true } },
                teacher: { select: { firstName: true, lastName: true } },
                room: { select: { name: true } },
            },
            orderBy: [{ periodNumber: 'asc' }],
        });
    }
    /**
     * Dashboard uchun qo'shimcha ma'lumot: daromad dinamikasi, qarzdorlik, bugungi darslar,
     * oxirgi to'lovlar va "e'tibor talab qiladi" ro'yxati. Bitta so'rovda.
     */
    async getDashboardOverview(organizationId: string) {
        const now = new Date();
        const today = new Date(now);
        today.setHours(0, 0, 0, 0);
        const tomorrow = new Date(today);
        tomorrow.setDate(tomorrow.getDate() + 1);
        const months = 6;
        const monthStarts = Array.from({ length: months + 1 }, (_, i) => new Date(now.getFullYear(), now.getMonth() - months + 1 + i, 1));
        const gpsOnlineSince = new Date(Date.now() - 15 * 60 * 1000);
        const monthKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        const [revenueByMonth, prevMonthRevenue, debtRows, pendingPayments, todayLessons, recentPayments, overdueGroups, camerasNeedAuth, staffWithoutRate, gpsDevices, studentsNoGroup,] = await Promise.all([
            Promise.all(monthStarts.slice(0, months).map((start, i) => this.prisma.payment.aggregate({
                where: { organizationId, status: 'COMPLETED', paidAt: { gte: start, lt: monthStarts[i + 1] } },
                _sum: { amount: true },
                _count: true,
            }).then((r) => ({ month: monthKey(start), amount: Number(r._sum.amount || 0), count: r._count })))),
            this.prisma.payment.aggregate({
                where: {
                    organizationId,
                    status: 'COMPLETED',
                    paidAt: {
                        gte: new Date(now.getFullYear(), now.getMonth() - 1, 1),
                        lt: new Date(now.getFullYear(), now.getMonth() - 1, now.getDate() + 1),
                    },
                },
                _sum: { amount: true },
            }).then((r) => Number(r._sum.amount || 0)),
            this.prisma.student.findMany({
                where: { organizationId, status: { in: ['ENROLLED', 'ACTIVE'] } },
                select: { totalFee: true, paidAmount: true },
            }),
            this.prisma.payment.count({ where: { organizationId, status: 'PENDING' } }),
            this.timetableToday(organizationId),
            this.prisma.payment.findMany({
                where: { organizationId, status: 'COMPLETED' },
                orderBy: { paidAt: 'desc' },
                take: 6,
                select: {
                    id: true,
                    amount: true,
                    provider: true,
                    paidAt: true,
                    student: { select: { firstName: true, lastName: true } },
                },
            }),
            this.prisma.group.count({ where: { organizationId, isActive: true, endDate: { lt: today } } }),
            this.prisma.securityCamera.count({ where: { organizationId, isActive: true, credentialsSet: false } }),
            this.prisma.user.count({
                where: {
                    organizationId,
                    isActive: true,
                    baseSalary: 0,
                    role: { notIn: ['DIRECTOR', 'SUPER_ADMIN', 'SUPPORT'] },
                },
            }),
            this.prisma.gpsDevice.findMany({
                where: { organizationId, isActive: true },
                select: { lastSeenAt: true },
            }),
            this.prisma.student.count({ where: { organizationId, status: { in: ['ENROLLED', 'ACTIVE'] }, groupId: null } }),
        ]);
        let debtTotal = 0;
        let debtors = 0;
        for (const r of debtRows) {
            const left = Number(r.totalFee) - Number(r.paidAmount);
            if (left > 0.5) {
                debtTotal += left;
                debtors += 1;
            }
        }
        const person = (p?: { firstName: string; lastName: string } | null) => (p ? `${p.lastName} ${p.firstName}`.trim() : null);
        return {
            revenueTrend: revenueByMonth,
            revenuePrevMonthSamePeriod: prevMonthRevenue,
            debt: { total: Math.round(debtTotal), debtors },
            pendingPayments,
            todayLessons: await (async () => {
                const periods = new Map((await this.prisma.lessonPeriod.findMany({ where: { organizationId } })).map((p) => [p.number, p]));
                return todayLessons.slice(0, 12).map((l) => ({
                    id: l.id,
                    periodNumber: l.periodNumber,
                    startTime: periods.get(l.periodNumber)?.startTime ?? null,
                    endTime: periods.get(l.periodNumber)?.endTime ?? null,
                    groupName: l.group.name,
                    subjectName: l.subject.name,
                    teacherName: person(l.teacher),
                    roomName: l.room?.name ?? null,
                }));
            })(),
            recentPayments: recentPayments.map((p) => ({
                id: p.id,
                amount: Number(p.amount),
                provider: p.provider,
                paidAt: p.paidAt?.toISOString() ?? null,
                studentName: person(p.student),
            })),
            attention: {
                overdueGroups,
                camerasNeedAuth,
                staffWithoutRate,
                gpsOffline: gpsDevices.filter((d) => !d.lastSeenAt || d.lastSeenAt < gpsOnlineSince).length,
                gpsTotal: gpsDevices.length,
                studentsNoGroup,
                pendingPayments,
            },
        };
    }
    async getEnrollmentTrend(organizationId: string, months = 6) {
        const trends = [];
        const now = new Date();
        for (let i = months - 1; i >= 0; i--) {
            const start = new Date(now.getFullYear(), now.getMonth() - i, 1);
            const end = new Date(now.getFullYear(), now.getMonth() - i + 1, 1);
            const count = await this.prisma.student.count({
                where: { organizationId, status: { not: 'DROPPED' }, enrolledAt: { gte: start, lt: end } },
            });
            trends.push({
                // toISOString() UTC ga o'tkazadi: Toshkentda 1-sana 00:00 = oldingi oy. Mahalliy yil/oyni olamiz.
                month: `${start.getFullYear()}-${String(start.getMonth() + 1).padStart(2, '0')}`,
                enrollments: count,
            });
        }
        return trends;
    }
    /** O‘qituvchilar: haftalik jadval yuklamasi, o‘tilgan darslar (30 kun), belgilangan davomat. */
    async getTeacherPerformance(organizationId: string) {
        const since = new Date(Date.now() - 30 * 86400000);
        const year = await this.prisma.academicYear.findFirst({ where: { organizationId, isCurrent: true }, select: { id: true } });
        const teachers = await this.prisma.user.findMany({
            where: { organizationId, role: { in: ['TEACHER', 'CLASS_TEACHER', 'HEAD_TEACHER'] }, isActive: true },
            select: { id: true, firstName: true, lastName: true, role: true },
            orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
        });
        const ids = teachers.map((t) => t.id);
        const [weekly, held, marked] = await Promise.all([
            year
                ? this.prisma.timetableEntry.groupBy({ by: ['teacherId'], where: { academicYearId: year.id, teacherId: { in: ids } }, _count: { _all: true } })
                : Promise.resolve([] as Array<{ teacherId: string | null; _count: { _all: number } }>),
            this.prisma.lesson.groupBy({ by: ['teacherId'], where: { teacherId: { in: ids }, createdAt: { gte: since } }, _count: { _all: true } }),
            this.prisma.lessonAttendance.groupBy({ by: ['markedById'], where: { markedById: { in: ids }, markedAt: { gte: since } }, _count: { _all: true } }),
        ]);
        const weeklyMap = new Map(weekly.map((r) => [r.teacherId, r._count._all]));
        const heldMap = new Map(held.map((r) => [r.teacherId, r._count._all]));
        const markedMap = new Map(marked.map((r) => [r.markedById, r._count._all]));
        return teachers
            .map((t) => ({
                ...t,
                weeklyLessons: weeklyMap.get(t.id) ?? 0,
                lessonsHeld30d: heldMap.get(t.id) ?? 0,
                attendanceMarked30d: markedMap.get(t.id) ?? 0,
            }))
            .sort((a, b) => b.weeklyLessons - a.weeklyLessons);
    }
    /** Bugungi va haftalik yuklama: o‘qituvchilar (jadval) va avtobuslar (GPS). */
    async getWorkload(organizationId: string) {
        const p = tashkentParts();
        const year = await this.prisma.academicYear.findFirst({ where: { organizationId, isCurrent: true }, select: { id: true } });
        const [teachers, vehicles, weekByTeacher, gpsDevices] = await Promise.all([
            this.prisma.user.findMany({
                where: { organizationId, role: { in: ['TEACHER', 'CLASS_TEACHER', 'HEAD_TEACHER'] }, isActive: true },
                select: { id: true, firstName: true, lastName: true },
            }),
            this.prisma.vehicle.findMany({
                where: { organizationId, status: 'ACTIVE' },
                select: { id: true, plateNumber: true },
            }),
            year
                ? this.prisma.timetableEntry.findMany({ where: { academicYearId: year.id, teacherId: { not: null } }, select: { teacherId: true, dayOfWeek: true } })
                : Promise.resolve([] as Array<{ teacherId: string | null; dayOfWeek: number }>),
            this.prisma.gpsDevice.findMany({
                where: { organizationId },
                select: { vehicleId: true, lastLat: true, lastLng: true, lastSeenAt: true, isActive: true },
            }),
        ]);
        const gpsMap = new Map(gpsDevices.map((g) => [g.vehicleId, g]));
        const teacherLoad = teachers.map((t) => {
            const mine = weekByTeacher.filter((e) => e.teacherId === t.id);
            const weekLessons = mine.length;
            return {
                ...t,
                todayLessons: mine.filter((e) => e.dayOfWeek === p.dayOfWeek).length,
                weekLessons,
                /** Haftasiga 30 soat — to‘liq yuklama */
                utilizationPct: Math.min(100, Math.round((weekLessons / 30) * 100)),
            };
        }).sort((a, b) => b.weekLessons - a.weekLessons);
        const vehicleLoad = vehicles.map((v) => {
            const gps = gpsMap.get(v.id);
            return {
                ...v,
                gps: gps
                    ? { lastLat: gps.lastLat, lastLng: gps.lastLng, lastSeenAt: gps.lastSeenAt, isActive: gps.isActive }
                    : null,
            };
        });
        return { teachers: teacherLoad, vehicles: vehicleLoad, generatedAt: new Date().toISOString() };
    }
    async getGpsSummary(organizationId: string, opts?: {
        date?: string;
        from?: string;
        to?: string;
    } | string) {
        const params = typeof opts === 'string' ? { date: opts } : (opts ?? {});
        let from: Date;
        let to: Date;
        if (params.from || params.to) {
            const period = this.defaultPeriod(params.from, params.to);
            from = period.from;
            to = period.to;
        }
        else {
            from = this.parseDay(params.date);
            to = this.parseDay(params.date, true);
        }
        const fromDay = this.parseDay(this.formatDay(from));
        const toDay = this.parseDay(this.formatDay(to));
        const toEnd = this.parseDay(this.formatDay(to), true);
        const formatDay = (d: Date) => this.formatDay(d);
        const [activities, alerts, devicesOnline, vehicles] = await Promise.all([
            this.prisma.staffDailyActivity.findMany({
                where: {
                    organizationId,
                    date: { gte: fromDay, lte: toDay },
                },
                include: {
                    user: { select: { id: true, firstName: true, lastName: true, role: true } },
                },
                orderBy: { distanceM: 'desc' },
                take: 2000,
            }),
            this.prisma.gpsAlert.findMany({
                where: {
                    createdAt: { gte: fromDay, lte: toEnd },
                    device: { organizationId },
                },
                select: { id: true, alertType: true, resolved: true },
            }),
            this.prisma.gpsDevice.count({
                where: {
                    organizationId,
                    isActive: true,
                    lastSeenAt: { gte: new Date(Date.now() - 15 * 60 * 1000) },
                },
            }),
            this.prisma.vehicle.count({
                where: { organizationId, status: 'ACTIVE' },
            }),
        ]);
        const byUser = new Map<string, {
            id: string;
            firstName: string;
            lastName: string;
            role: string;
            distanceM: number;
            inVehicleDistanceM: number;
            inVehicleSeconds: number;
            maxSpeedKmh: number;
            avgSpeedSum: number;
            avgSpeedN: number;
            speedingCount: number;
            offRouteCount: number;
            fuelVisitCount: number;
            inVehicleNow: boolean;
            routes: Set<string>;
            days: number;
        }>();
        for (const a of activities) {
            const prev = byUser.get(a.user.id);
            const routes = new Set<string>(prev?.routes ?? []);
            for (const name of ((a.routeNames as string[]) ?? [])) {
                if (name)
                    routes.add(name);
            }
            byUser.set(a.user.id, {
                id: a.user.id,
                firstName: a.user.firstName,
                lastName: a.user.lastName,
                role: a.user.role,
                distanceM: (prev?.distanceM ?? 0) + a.distanceM,
                inVehicleDistanceM: (prev?.inVehicleDistanceM ?? 0) + a.inVehicleDistanceM,
                inVehicleSeconds: (prev?.inVehicleSeconds ?? 0) + a.inVehicleSeconds,
                maxSpeedKmh: Math.max(prev?.maxSpeedKmh ?? 0, a.maxSpeedKmh ?? 0),
                avgSpeedSum: (prev?.avgSpeedSum ?? 0) + (a.avgSpeedKmh ?? 0),
                avgSpeedN: (prev?.avgSpeedN ?? 0) + (a.avgSpeedKmh != null ? 1 : 0),
                speedingCount: (prev?.speedingCount ?? 0) + a.speedingCount,
                offRouteCount: (prev?.offRouteCount ?? 0) + a.offRouteCount,
                fuelVisitCount: (prev?.fuelVisitCount ?? 0) + a.fuelVisitCount,
                inVehicleNow: a.inVehicleNow || (prev?.inVehicleNow ?? false),
                routes,
                days: (prev?.days ?? 0) + 1,
            });
        }
        const staff = [...byUser.values()]
            .sort((a, b) => b.distanceM - a.distanceM)
            .slice(0, 100)
            .map((a) => ({
            id: a.id,
            firstName: a.firstName,
            lastName: a.lastName,
            role: a.role,
            distanceKm: Math.round((a.distanceM / 1000) * 100) / 100,
            inVehicleDistanceKm: Math.round((a.inVehicleDistanceM / 1000) * 100) / 100,
            maxSpeedKmh: a.maxSpeedKmh,
            avgSpeedKmh: a.avgSpeedN > 0
                ? Math.round((a.avgSpeedSum / a.avgSpeedN) * 10) / 10
                : null,
            inVehicleMinutes: Math.round(a.inVehicleSeconds / 60),
            speedingCount: a.speedingCount,
            offRouteCount: a.offRouteCount,
            fuelVisitCount: a.fuelVisitCount,
            inVehicleNow: a.inVehicleNow,
            activeDays: a.days,
            routes: [...a.routes],
        }));
        const totalDistanceM = staff.reduce((s, a) => s + a.distanceKm * 1000, 0);
        const totalInVehicleM = staff.reduce((s, a) => s + a.inVehicleDistanceKm * 1000, 0);
        const openAlerts = alerts.filter((a) => !a.resolved).length;
        const sameDay = formatDay(fromDay) === formatDay(toDay);
        return {
            date: sameDay ? formatDay(fromDay) : `${formatDay(fromDay)} — ${formatDay(toDay)}`,
            period: { from: formatDay(fromDay), to: formatDay(toDay) },
            summary: {
                activeStaff: staff.length,
                totalDistanceKm: Math.round((totalDistanceM / 1000) * 100) / 100,
                inVehicleDistanceKm: Math.round((totalInVehicleM / 1000) * 100) / 100,
                gpsOnline: devicesOnline,
                vehiclesActive: vehicles,
                alertsTotal: alerts.length,
                alertsOpen: openAlerts,
                speedingEvents: staff.reduce((s, a) => s + a.speedingCount, 0),
                offRouteEvents: staff.reduce((s, a) => s + a.offRouteCount, 0),
                fuelVisits: staff.reduce((s, a) => s + a.fuelVisitCount, 0),
            },
            staff,
            generatedAt: new Date().toISOString(),
        };
    }
    private async getMonthlyRevenue(organizationId: string) {
        const start = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
        const result = await this.prisma.payment.aggregate({
            where: {
                organizationId,
                status: 'COMPLETED',
                paidAt: { gte: start },
            },
            _sum: { amount: true },
        });
        return Number(result._sum.amount || 0);
    }
    private parseDay(dateStr?: string, endOfDay = false): Date {
        const n = new Date();
        let d: Date;
        if (!dateStr) {
            d = new Date(n.getFullYear(), n.getMonth(), n.getDate());
        }
        else {
            const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
            if (m)
                d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
            else {
                const parsed = new Date(dateStr);
                d = new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate());
            }
        }
        if (endOfDay)
            d.setHours(23, 59, 59, 999);
        else
            d.setHours(0, 0, 0, 0);
        return d;
    }

    /** Mahalliy sana → Postgres DATE (UTC yarim tun). */
    private utcDay(d: Date) {
        return new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
    }

    private formatDay(d: Date) {
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    }

    private defaultPeriod(fromStr?: string, toStr?: string) {
        const now = new Date();
        const from = this.parseDay(fromStr ?? `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`);
        const to = this.parseDay(toStr, true);
        if (from > to) {
            return { from: this.parseDay(this.formatDay(to)), to };
        }
        return { from, to };
    }

    async getFullPack(organizationId: string, fromStr?: string, toStr?: string) {
        const { from, to } = this.defaultPeriod(fromStr, toStr);
        const [studentsByStatus, enrollments, payments, paymentAgg, providers, lessons, attendanceByStatus, leads, leadsByStatus, teachers, trend, workload, gps,] = await Promise.all([
            this.prisma.student.groupBy({
                by: ['status'],
                where: { organizationId },
                _count: { _all: true },
            }),
            this.prisma.student.findMany({
                where: { organizationId, enrolledAt: { gte: from, lte: to } },
                select: {
                    id: true,
                    firstName: true,
                    lastName: true,
                    phone: true,
                    status: true,
                    enrolledAt: true,
                    group: { select: { name: true } },
                },
                orderBy: { enrolledAt: 'desc' },
                take: 500,
            }),
            this.prisma.payment.findMany({
                where: {
                    organizationId,
                    status: 'COMPLETED',
                    paidAt: { gte: from, lte: to },
                },
                select: {
                    id: true,
                    amount: true,
                    provider: true,
                    status: true,
                    paidAt: true,
                    description: true,
                    student: { select: { firstName: true, lastName: true, phone: true } },
                },
                orderBy: { paidAt: 'desc' },
                take: 500,
            }),
            this.prisma.payment.aggregate({
                where: {
                    organizationId,
                    status: 'COMPLETED',
                    paidAt: { gte: from, lte: to },
                },
                _sum: { amount: true },
                _count: true,
            }),
            this.prisma.payment.groupBy({
                by: ['provider'],
                where: {
                    organizationId,
                    status: 'COMPLETED',
                    paidAt: { gte: from, lte: to },
                },
                _sum: { amount: true },
                _count: { _all: true },
            }),
            this.prisma.lesson.findMany({
                where: { organizationId, date: { gte: this.utcDay(from), lte: this.utcDay(to) } },
                select: {
                    id: true,
                    date: true,
                    periodNumber: true,
                    topic: true,
                    group: { select: { name: true } },
                    subject: { select: { name: true } },
                    teacher: { select: { firstName: true, lastName: true } },
                    attendances: { select: { status: true } },
                },
                orderBy: [{ date: 'desc' }, { periodNumber: 'asc' }],
                take: 1000,
            }),
            this.prisma.lessonAttendance.groupBy({
                by: ['status'],
                where: { lesson: { organizationId, date: { gte: this.utcDay(from), lte: this.utcDay(to) } } },
                _count: { _all: true },
            }),
            this.prisma.crmLead.findMany({
                where: { organizationId, createdAt: { gte: from, lte: to } },
                select: {
                    id: true,
                    firstName: true,
                    lastName: true,
                    phone: true,
                    status: true,
                    source: true,
                    createdAt: true,
                },
                orderBy: { createdAt: 'desc' },
                take: 500,
            }),
            this.prisma.crmLead.groupBy({
                by: ['status'],
                where: { organizationId },
                _count: { _all: true },
            }),
            this.getTeacherPerformance(organizationId),
            this.getEnrollmentTrend(organizationId, 12),
            this.getWorkload(organizationId),
            this.getGpsSummary(organizationId, {
                from: this.formatDay(from),
                to: this.formatDay(to),
            }),
        ]);

        const att = (st: string) => attendanceByStatus.find((r) => r.status === st)?._count._all ?? 0;
        const attPresent = att('PRESENT') + att('LATE');
        const attAbsent = att('ABSENT');

        const revenue = Number(paymentAgg._sum.amount || 0);

        return {
            period: { from: this.formatDay(from), to: this.formatDay(to) },
            generatedAt: new Date().toISOString(),
            overview: {
                studentsTotal: studentsByStatus.reduce((s, r) => s + r._count._all, 0),
                studentsActive: studentsByStatus
                    .filter((r) => r.status === 'ACTIVE' || r.status === 'ENROLLED')
                    .reduce((s, r) => s + r._count._all, 0),
                enrollmentsInPeriod: enrollments.length,
                revenueInPeriod: revenue,
                paymentsCount: paymentAgg._count,
                lessonsHeld: lessons.length,
                attendanceRate: attPresent + attAbsent > 0 ? Math.round((attPresent / (attPresent + attAbsent)) * 100) : null,
                crmLeadsInPeriod: leads.length,
            },
            students: {
                byStatus: studentsByStatus.map((r) => ({ status: r.status, count: r._count._all })),
                enrollments: enrollments.map((s) => ({
                    id: s.id,
                    firstName: s.firstName,
                    lastName: s.lastName,
                    phone: s.phone,
                    status: s.status,
                    enrolledAt: s.enrolledAt?.toISOString() ?? null,
                    groupName: s.group?.name ?? null,
                })),
            },
            finance: {
                summary: {
                    totalAmount: revenue,
                    count: paymentAgg._count,
                    byProvider: providers.map((p) => ({
                        provider: p.provider,
                        amount: Number(p._sum.amount || 0),
                        count: p._count._all,
                    })),
                },
                payments: payments.map((p) => ({
                    id: p.id,
                    amount: Number(p.amount),
                    provider: p.provider,
                    status: p.status,
                    paidAt: p.paidAt?.toISOString() ?? null,
                    description: p.description,
                    studentName: p.student
                        ? `${p.student.firstName} ${p.student.lastName}`.trim()
                        : '—',
                    studentPhone: p.student?.phone ?? null,
                })),
            },
            lessons: {
                summary: {
                    total: lessons.length,
                    present: att('PRESENT'),
                    late: att('LATE'),
                    absent: attAbsent,
                    excused: att('EXCUSED'),
                },
                rows: lessons.map((l) => ({
                    id: l.id,
                    date: l.date.toISOString().slice(0, 10),
                    periodNumber: l.periodNumber,
                    groupName: l.group.name,
                    subjectName: l.subject.name,
                    topic: l.topic,
                    teacherName: l.teacher ? `${l.teacher.lastName} ${l.teacher.firstName}`.trim() : null,
                    present: l.attendances.filter((a) => a.status === 'PRESENT' || a.status === 'LATE').length,
                    absent: l.attendances.filter((a) => a.status === 'ABSENT').length,
                })),
            },
            crm: {
                byStatus: leadsByStatus.map((r) => ({ status: r.status, count: r._count._all })),
                leads: leads.map((l) => ({
                    id: l.id,
                    firstName: l.firstName,
                    lastName: l.lastName,
                    phone: l.phone,
                    status: l.status,
                    source: l.source,
                    createdAt: l.createdAt.toISOString(),
                })),
            },
            enrollmentTrend: trend,
            teachers,
            workload,
            gps,
        };
    }


}
