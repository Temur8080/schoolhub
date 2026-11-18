import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { isCameraOnline } from '../cameras/camera-online.util';
@Injectable()
export class ReportsService {
    constructor(private prisma: PrismaService) { }
    async getDashboard(organizationId: string) {
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        const tomorrow = new Date(today);
        tomorrow.setDate(tomorrow.getDate() + 1);
        const gpsOnlineSince = new Date(Date.now() - 15 * 60 * 1000);
        const orgSchedule = {
            OR: [
                { group: { organizationId } },
                { student: { organizationId } },
                { instructor: { organizationId } },
            ],
        };
        const [totalStudents, activeStudents, totalGroups, monthlyRevenue, recentEnrollments, passRate, vehiclesActive, gpsOnline, practiceAreas, camerasOnline, camerasTotal, openLeads, todayPractical, todayTheory, polygonVisitsToday, metricsToday, alertsOpen,] = await Promise.all([
            this.prisma.student.count({ where: { organizationId } }),
            this.prisma.student.count({ where: { organizationId, status: { in: ['ENROLLED', 'ACTIVE'] } } }),
            // Qayta tayyorlash pool'i guruh sifatida sanalmaydi («Guruhlar» sahifasi bilan bir xil)
            this.prisma.group.count({ where: { organizationId, isActive: true, kind: 'STANDARD' } }),
            this.getMonthlyRevenue(organizationId),
            this.prisma.student.count({
                where: {
                    organizationId,
                    enrolledAt: { gte: new Date(new Date().getFullYear(), new Date().getMonth(), 1) },
                },
            }),
            this.getPassRate(organizationId),
            this.prisma.vehicle.count({ where: { organizationId, status: 'ACTIVE' } }),
            this.prisma.gpsDevice.count({
                where: { organizationId, isActive: true, lastSeenAt: { gte: gpsOnlineSince } },
            }),
            this.prisma.practiceArea.count({ where: { organizationId, isActive: true } }),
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
            this.prisma.schedule.count({
                where: {
                    lessonType: 'PRACTICAL',
                    startAt: { gte: today, lt: tomorrow },
                    ...orgSchedule,
                },
            }),
            this.prisma.schedule.count({
                where: {
                    lessonType: 'THEORY',
                    startAt: { gte: today, lt: tomorrow },
                    ...orgSchedule,
                },
            }),
            this.prisma.practicalVisit.count({
                where: {
                    organizationId,
                    OR: [
                        { enteredAt: { gte: today, lt: tomorrow } },
                        { AND: [{ enteredAt: null }, { createdAt: { gte: today, lt: tomorrow } }] },
                    ],
                },
            }),
            this.prisma.practicalLessonMetric.aggregate({
                where: {
                    organizationId,
                    updatedAt: { gte: today, lt: tomorrow },
                },
                _sum: { totalDistanceM: true },
                _count: true,
            }),
            this.prisma.gpsAlert.count({
                where: {
                    resolved: false,
                    createdAt: { gte: today, lt: tomorrow },
                    device: { organizationId },
                },
            }),
        ]);
        const driveDistanceM = metricsToday._sum.totalDistanceM ?? 0;
        return {
            totalStudents,
            activeStudents,
            totalGroups,
            monthlyRevenue,
            recentEnrollments,
            passRate,
            ops: {
                vehiclesActive,
                gpsOnline,
                practiceAreas,
                camerasOnline,
                camerasTotal,
                openLeads,
                todayPractical,
                todayTheory,
                polygonVisitsToday,
                driveDistanceKmToday: Math.round((driveDistanceM / 1000) * 100) / 100,
                trackedLessonsToday: metricsToday._count,
                alertsOpen,
            },
        };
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
        const orgSchedule = {
            OR: [
                { group: { organizationId } },
                { student: { organizationId } },
                { instructor: { organizationId } },
            ],
        };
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
            this.prisma.schedule.findMany({
                where: { startAt: { gte: today, lt: tomorrow }, ...orgSchedule },
                orderBy: { startAt: 'asc' },
                take: 12,
                select: {
                    id: true,
                    lessonType: true,
                    title: true,
                    startAt: true,
                    endAt: true,
                    group: { select: { name: true } },
                    instructor: { select: { firstName: true, lastName: true } },
                    student: { select: { firstName: true, lastName: true } },
                    vehicle: { select: { plateNumber: true } },
                },
            }),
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
            this.prisma.group.count({ where: { organizationId, isActive: true, kind: 'STANDARD', endDate: { lt: today } } }),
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
            todayLessons: todayLessons.map((l) => ({
                id: l.id,
                lessonType: l.lessonType,
                title: l.title,
                startAt: l.startAt.toISOString(),
                endAt: l.endAt.toISOString(),
                groupName: l.group?.name ?? null,
                instructorName: person(l.instructor),
                studentName: person(l.student),
                vehiclePlate: l.vehicle?.plateNumber ?? null,
            })),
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
                where: { organizationId, enrolledAt: { gte: start, lt: end } },
            });
            trends.push({
                // toISOString() UTC ga o'tkazadi: Toshkentda 1-sana 00:00 = oldingi oy. Mahalliy yil/oyni olamiz.
                month: `${start.getFullYear()}-${String(start.getMonth() + 1).padStart(2, '0')}`,
                enrollments: count,
            });
        }
        return trends;
    }
    async getInstructorPerformance(organizationId: string) {
        const instructors = await this.prisma.user.findMany({
            where: { organizationId, role: 'INSTRUCTOR', isActive: true },
            select: { id: true, firstName: true, lastName: true },
        });
        const [scheduleCounts, attendanceCounts] = await Promise.all([
            this.prisma.schedule.groupBy({
                by: ['instructorId'],
                where: { instructorId: { in: instructors.map((i) => i.id) } },
                _count: { _all: true },
            }),
            this.prisma.attendance.groupBy({
                by: ['markedById'],
                where: {
                    markedById: { in: instructors.map((i) => i.id) },
                    status: 'PRESENT',
                },
                _count: { _all: true },
            }),
        ]);
        const schedMap = new Map(
            scheduleCounts
                .filter((r): r is typeof r & { instructorId: string } => !!r.instructorId)
                .map((r) => [r.instructorId, r._count._all]),
        );
        const attMap = new Map(
            attendanceCounts
                .filter((r): r is typeof r & { markedById: string } => !!r.markedById)
                .map((r) => [r.markedById, r._count._all]),
        );
        const performance = instructors.map((instructor) => ({
            ...instructor,
            schedules: schedMap.get(instructor.id) ?? 0,
            attendancesMarked: attMap.get(instructor.id) ?? 0,
        }));
        return performance.sort((a, b) => b.schedules - a.schedules);
    }
    async getWorkload(organizationId: string) {
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        const tomorrow = new Date(today);
        tomorrow.setDate(tomorrow.getDate() + 1);
        const weekEnd = new Date(today.getTime() + 7 * 86400000);
        const bookingStatuses = ['CONFIRMED', 'PENDING'] as const;

        const [instructors, vehicles, todayByInstructor, weekByInstructor, todayByVehicle, gpsDevices] =
            await Promise.all([
                this.prisma.user.findMany({
                    where: { organizationId, role: 'INSTRUCTOR', isActive: true },
                    select: { id: true, firstName: true, lastName: true },
                }),
                this.prisma.vehicle.findMany({
                    where: { organizationId, status: 'ACTIVE' },
                    select: { id: true, plateNumber: true },
                }),
                this.prisma.lessonBooking.groupBy({
                    by: ['instructorId'],
                    where: {
                        organizationId,
                        startAt: { gte: today, lt: tomorrow },
                        status: { in: [...bookingStatuses] },
                    },
                    _count: { _all: true },
                }),
                this.prisma.lessonBooking.groupBy({
                    by: ['instructorId'],
                    where: {
                        organizationId,
                        startAt: { gte: today, lt: weekEnd },
                        status: { in: [...bookingStatuses] },
                    },
                    _count: { _all: true },
                }),
                this.prisma.schedule.groupBy({
                    by: ['vehicleId'],
                    where: {
                        vehicleId: { not: null },
                        startAt: { gte: today, lt: tomorrow },
                        OR: [
                            { group: { organizationId } },
                            { student: { organizationId } },
                            { instructor: { organizationId } },
                        ],
                    },
                    _count: { _all: true },
                }),
                this.prisma.gpsDevice.findMany({
                    where: { organizationId },
                    select: {
                        vehicleId: true,
                        lastLat: true,
                        lastLng: true,
                        lastSeenAt: true,
                        isActive: true,
                    },
                }),
            ]);

        const todayMap = new Map(todayByInstructor.map((r) => [r.instructorId, r._count._all]));
        const weekMap = new Map(weekByInstructor.map((r) => [r.instructorId, r._count._all]));
        const vehicleTodayMap = new Map(
            todayByVehicle
                .filter((r): r is typeof r & { vehicleId: string } => !!r.vehicleId)
                .map((r) => [r.vehicleId, r._count._all]),
        );
        const gpsMap = new Map(gpsDevices.map((g) => [g.vehicleId, g]));

        const instructorLoad = instructors.map((i) => {
            const todayLessons = todayMap.get(i.id) ?? 0;
            const weekLessons = weekMap.get(i.id) ?? 0;
            return {
                ...i,
                todayLessons,
                weekLessons,
                utilizationPct: Math.min(100, weekLessons * 10),
            };
        });
        const vehicleLoad = vehicles.map((v) => {
            const gps = gpsMap.get(v.id);
            return {
                ...v,
                todayLessons: vehicleTodayMap.get(v.id) ?? 0,
                gps: gps
                    ? {
                        lastLat: gps.lastLat,
                        lastLng: gps.lastLng,
                        lastSeenAt: gps.lastSeenAt,
                        isActive: gps.isActive,
                    }
                    : null,
            };
        });
        return { instructors: instructorLoad, vehicles: vehicleLoad, generatedAt: new Date().toISOString() };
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
    private async getPassRate(organizationId: string) {
        const [passed, total] = await Promise.all([
            this.prisma.testAttempt.count({
                where: { student: { organizationId }, passed: true },
            }),
            this.prisma.testAttempt.count({
                where: { student: { organizationId } },
            }),
        ]);
        return total > 0 ? Math.round((passed / total) * 100) : 0;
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
        const orgSchedule = {
            OR: [
                { group: { organizationId } },
                { student: { organizationId } },
                { instructor: { organizationId } },
            ],
        };

        const [studentsByStatus, enrollments, payments, paymentAgg, providers, practicalCount, theoryCount, schedules, visits, metrics, leads, leadsByStatus, instructors, trend, workload, gps,] = await Promise.all([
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
            this.prisma.schedule.count({
                where: { lessonType: 'PRACTICAL', startAt: { gte: from, lte: to }, ...orgSchedule },
            }),
            this.prisma.schedule.count({
                where: { lessonType: 'THEORY', startAt: { gte: from, lte: to }, ...orgSchedule },
            }),
            this.prisma.schedule.findMany({
                where: { startAt: { gte: from, lte: to }, ...orgSchedule },
                select: {
                    id: true,
                    lessonType: true,
                    title: true,
                    startAt: true,
                    endAt: true,
                    instructor: { select: { firstName: true, lastName: true } },
                    student: { select: { firstName: true, lastName: true } },
                    group: { select: { name: true } },
                    vehicle: { select: { plateNumber: true } },
                },
                orderBy: { startAt: 'desc' },
                take: 500,
            }),
            this.prisma.practicalVisit.findMany({
                where: {
                    organizationId,
                    OR: [
                        { enteredAt: { gte: from, lte: to } },
                        { AND: [{ enteredAt: null }, { createdAt: { gte: from, lte: to } }] },
                    ],
                },
                include: {
                    practiceArea: { select: { id: true, name: true } },
                    schedule: {
                        select: {
                            startAt: true,
                            vehicle: { select: { plateNumber: true } },
                            instructor: { select: { firstName: true, lastName: true } },
                        },
                    },
                },
                orderBy: { createdAt: 'desc' },
                take: 500,
            }),
            this.prisma.practicalLessonMetric.findMany({
                where: { organizationId, updatedAt: { gte: from, lte: to } },
                select: { totalDistanceM: true, vehicleId: true, instructorId: true, scheduleId: true },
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
            this.getInstructorPerformance(organizationId),
            this.getEnrollmentTrend(organizationId, 12),
            this.getWorkload(organizationId),
            this.getGpsSummary(organizationId, {
                from: this.formatDay(from),
                to: this.formatDay(to),
            }),
        ]);

        const walkIns = await this.getWalkInsReport(organizationId, from, to);

        const driveDistanceM = metrics.reduce((s, m) => s + m.totalDistanceM, 0);
        const inAreaM = visits.reduce((s, v) => s + v.inAreaDistanceM, 0);
        const dwellSec = visits.reduce((s, v) => s + v.dwellSeconds, 0);
        const areaMap = new Map<string, { name: string; visits: number; distanceKm: number; dwellMin: number }>();
        for (const v of visits) {
            const key = v.practiceArea.id;
            const cur = areaMap.get(key) ?? { name: v.practiceArea.name, visits: 0, distanceKm: 0, dwellMin: 0 };
            cur.visits += 1;
            cur.distanceKm += v.inAreaDistanceM / 1000;
            cur.dwellMin += v.dwellSeconds / 60;
            areaMap.set(key, cur);
        }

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
                practicalLessons: practicalCount,
                theoryLessons: theoryCount,
                polygonVisits: visits.length,
                driveDistanceKm: Math.round((driveDistanceM / 1000) * 100) / 100,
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
                        : 'Tashqi amaliy',
                    studentPhone: p.student?.phone ?? null,
                })),
            },
            lessons: {
                summary: { practical: practicalCount, theory: theoryCount, total: practicalCount + theoryCount },
                rows: schedules.map((s) => ({
                    id: s.id,
                    lessonType: s.lessonType,
                    title: s.title,
                    startAt: s.startAt.toISOString(),
                    endAt: s.endAt.toISOString(),
                    instructorName: s.instructor
                        ? `${s.instructor.firstName} ${s.instructor.lastName}`.trim()
                        : null,
                    studentName: s.student ? `${s.student.firstName} ${s.student.lastName}`.trim() : null,
                    groupName: s.group?.name ?? null,
                    vehiclePlate: s.vehicle?.plateNumber ?? null,
                })),
            },
            practice: {
                summary: {
                    visits: visits.length,
                    dwellMinutes: Math.round(dwellSec / 60),
                    inAreaDistanceKm: Math.round((inAreaM / 1000) * 100) / 100,
                    driveDistanceKm: Math.round((driveDistanceM / 1000) * 100) / 100,
                    trackedLessons: metrics.length,
                    areasActive: areaMap.size,
                },
                byArea: Array.from(areaMap.values())
                    .map((a) => ({
                        name: a.name,
                        visits: a.visits,
                        distanceKm: Math.round(a.distanceKm * 100) / 100,
                        dwellMinutes: Math.round(a.dwellMin),
                    }))
                    .sort((a, b) => b.visits - a.visits),
                visits: visits.map((v) => ({
                    id: v.id,
                    areaName: v.practiceArea.name,
                    enteredAt: v.enteredAt?.toISOString() ?? null,
                    exitedAt: v.exitedAt?.toISOString() ?? null,
                    dwellMinutes: Math.round(v.dwellSeconds / 60),
                    distanceKm: Math.round((v.inAreaDistanceM / 1000) * 100) / 100,
                    vehiclePlate: v.schedule.vehicle?.plateNumber ?? null,
                    instructorName: v.schedule.instructor
                        ? `${v.schedule.instructor.firstName} ${v.schedule.instructor.lastName}`.trim()
                        : null,
                    scheduleAt: v.schedule.startAt.toISOString(),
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
            walkIns,
            enrollmentTrend: trend,
            instructors,
            workload,
            gps,
        };
    }

    /**
     * «Tashqi amaliy» (walk-in) hisoboti — alohida bo‘lim.
     * Tushum: to‘langan (PAID / IN_PROGRESS / COMPLETED) cheklar, davr — to‘lov sanasi bo‘yicha.
     * Bekor qilingan va to‘lov kutilayotganlar tushumga kirmaydi, faqat sonida ko‘rsatiladi.
     */
    private async getWalkInsReport(organizationId: string, from: Date, to: Date) {
        const rows = await this.prisma.practicalWalkIn.findMany({
            where: {
                organizationId,
                OR: [
                    { paidAt: { gte: from, lte: to } },
                    { paidAt: null, createdAt: { gte: from, lte: to } },
                ],
            },
            select: {
                id: true,
                receiptNumber: true,
                customerName: true,
                customerPhone: true,
                category: true,
                billingMode: true,
                durationMinutes: true,
                laps: true,
                amount: true,
                paymentMethod: true,
                status: true,
                paidAt: true,
                createdAt: true,
                instructor: { select: { id: true, firstName: true, lastName: true } },
                vehicle: { select: { plateNumber: true } },
            },
            orderBy: [{ paidAt: 'desc' }, { createdAt: 'desc' }],
        });
        const isRevenue = (r: { status: string; paidAt: Date | null }) =>
            r.paidAt != null && ['PAID', 'IN_PROGRESS', 'COMPLETED'].includes(r.status);
        const paid = rows.filter(isRevenue);
        const sum = (list: typeof rows) => list.reduce((acc, r) => acc + Number(r.amount), 0);
        const totalAmount = sum(paid);
        const group = <K extends string>(keyOf: (r: (typeof rows)[number]) => K) => {
            const map = new Map<K, { count: number; amount: number }>();
            for (const r of paid) {
                const k = keyOf(r);
                const cur = map.get(k) ?? { count: 0, amount: 0 };
                cur.count += 1;
                cur.amount += Number(r.amount);
                map.set(k, cur);
            }
            return map;
        };
        const byMethod = Array.from(group((r) => r.paymentMethod)).map(([method, v]) => ({ method, ...v }));
        const byBilling = Array.from(group((r) => r.billingMode)).map(([mode, v]) => ({ mode, ...v }));
        const byCategory = Array.from(group((r) => r.category || '—'))
            .map(([category, v]) => ({ category, ...v }))
            .sort((a, b) => b.amount - a.amount);
        const instrMap = new Map<string, { name: string; count: number; amount: number; minutes: number }>();
        for (const r of paid) {
            const name = `${r.instructor.firstName} ${r.instructor.lastName}`.trim();
            const cur = instrMap.get(r.instructor.id) ?? { name, count: 0, amount: 0, minutes: 0 };
            cur.count += 1;
            cur.amount += Number(r.amount);
            cur.minutes += r.durationMinutes;
            instrMap.set(r.instructor.id, cur);
        }
        return {
            summary: {
                totalAmount,
                paidCount: paid.length,
                averageCheck: paid.length ? Math.round(totalAmount / paid.length) : 0,
                totalMinutes: paid.reduce((acc, r) => acc + r.durationMinutes, 0),
                totalLaps: paid.reduce((acc, r) => acc + r.laps, 0),
                pendingCount: rows.filter((r) => r.status === 'PENDING_PAYMENT').length,
                pendingAmount: sum(rows.filter((r) => r.status === 'PENDING_PAYMENT')),
                cancelledCount: rows.filter((r) => r.status === 'CANCELLED').length,
            },
            byMethod,
            byBilling,
            byCategory,
            byInstructor: Array.from(instrMap.values()).sort((a, b) => b.amount - a.amount),
            rows: rows.slice(0, 500).map((r) => ({
                id: r.id,
                receiptNumber: r.receiptNumber,
                date: (r.paidAt ?? r.createdAt).toISOString(),
                customerName: r.customerName,
                customerPhone: r.customerPhone,
                category: r.category,
                billingMode: r.billingMode,
                durationMinutes: r.durationMinutes,
                laps: r.laps,
                amount: Number(r.amount),
                paymentMethod: r.paymentMethod,
                status: r.status,
                instructorName: `${r.instructor.firstName} ${r.instructor.lastName}`.trim(),
                vehiclePlate: r.vehicle?.plateNumber ?? null,
            })),
        };
    }
}
