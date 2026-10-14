import { Injectable, NotFoundException, ForbiddenException } from '@nestjs/common';
import { AppNotificationType, GpsAlertType, Prisma, UserRole } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { JwtPayload } from '../common/current-user.decorator';
const GPS_ALERT_TITLES: Record<GpsAlertType, string> = {
    OFF_ROUTE: 'Yo‘ldan chiqish',
    SPEEDING: 'Tezlik oshishi',
    FUEL_VISIT: 'Yoqilg‘i punkti',
    DEVICE_OFFLINE: 'GPS offline',
    GEOFENCE_EXIT: 'Geozona chiqish',
    PERSONAL_USE: 'Shaxsiy foydalanish',
    PRACTICE_AREA_ENTER: 'Mashq poligoni',
};
const GPS_ALERT_SELF_BODY: Partial<Record<GpsAlertType, string>> = {
    OFF_ROUTE: 'Avtomobil yo‘lidan chiqib ketdingiz',
    SPEEDING: 'Tezlik limiti oshirildi',
    FUEL_VISIT: 'Yoqilg‘i punktiga tashrif',
    DEVICE_OFFLINE: 'GPS signal yo‘qoldi',
    GEOFENCE_EXIT: 'Siz geozonadan chiqdingiz',
    PERSONAL_USE: 'Shaxsiy foydalanish aniqlandi',
    PRACTICE_AREA_ENTER: 'Mashq poligoniga yetib keldingiz',
};
export const NOTIFICATION_INBOX_ROLES: UserRole[] = [
    UserRole.DIRECTOR,
    UserRole.MODERATOR,
    UserRole.INSTRUCTOR,
    UserRole.REGISTRAR,
    UserRole.GROUP_LEADER,
    UserRole.ACCOUNTANT,
    UserRole.THEORY_TEACHER,
    UserRole.MECHANIC,
    UserRole.MARKETOLOG,
    UserRole.STUDENT,
    UserRole.SUPER_ADMIN,
    UserRole.SUPPORT,
];
@Injectable()
export class InAppNotificationsService {
    constructor(private prisma: PrismaService) { }
    private isManagerRole(role: string) {
        return (role === UserRole.DIRECTOR ||
            role === UserRole.MODERATOR ||
            role === UserRole.MECHANIC ||
            role === UserRole.SUPER_ADMIN ||
            role === UserRole.SUPPORT);
    }
    async syncOpenGpsAlertsToInbox(user: JwtPayload) {
        if (!user.organizationId)
            return;
        const orgId = user.organizationId;
        const isManager = this.isManagerRole(user.role);
        const alerts = await this.prisma.gpsAlert.findMany({
            where: isManager
                ? {
                    resolved: false,
                    device: {
                        organizationId: orgId,
                        ...( (user.role === UserRole.MODERATOR || user.role === UserRole.MECHANIC) && user.branchId
                            ? { vehicle: { branchId: user.branchId } }
                            : {}),
                    },
                }
                : {
                    resolved: false,
                    device: { organizationId: orgId },
                    OR: [
                        { userId: user.sub },
                        {
                            device: {
                                organizationId: orgId,
                                vehicle: { assignedInstructorId: user.sub },
                            },
                        },
                    ],
                },
            include: {
                device: {
                    select: {
                        organizationId: true,
                        vehicle: {
                            select: {
                                plateNumber: true,
                                branchId: true,
                                assignedInstructorId: true,
                            },
                        },
                    },
                },
            },
            orderBy: { createdAt: 'desc' },
            take: 80,
        });
        const isSelfTarget = (alert: (typeof alerts)[0]) => alert.userId === user.sub ||
            alert.device.vehicle?.assignedInstructorId === user.sub;
        await Promise.all(alerts.map(async (alert) => {
            const plate = alert.device.vehicle?.plateNumber
                ? `${alert.device.vehicle.plateNumber}: `
                : '';
            const title = GPS_ALERT_TITLES[alert.alertType] ?? 'GPS ogohlantirish';
            const selfPrefix = GPS_ALERT_SELF_BODY[alert.alertType];
            const baseMsg = `${plate}${alert.message}`;
            const body = !isManager && isSelfTarget(alert) && selfPrefix
                ? `${selfPrefix}. ${baseMsg}`
                : baseMsg;
            try {
                await this.prisma.appNotification.create({
                    data: {
                        organizationId: orgId,
                        userId: user.sub,
                        type: AppNotificationType.GPS_ALERT,
                        title,
                        body,
                        gpsAlertId: alert.id,
                        payload: {
                            gpsAlertId: alert.id,
                            alertType: alert.alertType,
                            vehicleId: alert.vehicleId,
                            lat: alert.lat,
                            lng: alert.lng,
                            href: '/notifications',
                        },
                    },
                });
            }
            catch {
            }
        }));
    }
    async notifyGpsAlert(params: {
        organizationId: string;
        gpsAlertId: string;
        alertType: GpsAlertType;
        message: string;
        vehicleId?: string | null;
        branchId?: string | null;
        lat?: number | null;
        lng?: number | null;
        targetUserIds?: Array<string | null | undefined>;
    }) {
        const managers = await this.prisma.user.findMany({
            where: {
                organizationId: params.organizationId,
                isActive: true,
                role: { in: [UserRole.DIRECTOR, UserRole.MODERATOR, UserRole.MECHANIC] },
            },
            select: { id: true, role: true, branchId: true },
        });
        const targetIds = [
            ...new Set((params.targetUserIds ?? []).filter((id): id is string => typeof id === 'string' && id.length > 0)),
        ];
        const targets = targetIds.length > 0
            ? await this.prisma.user.findMany({
                where: {
                    organizationId: params.organizationId,
                    isActive: true,
                    id: { in: targetIds },
                },
                select: { id: true, role: true, branchId: true },
            })
            : [];
        const byId = new Map<string, {
            id: string;
            role: UserRole;
            branchId: string | null;
        }>();
        for (const u of managers)
            byId.set(u.id, u);
        for (const u of targets)
            byId.set(u.id, u);
        if (!byId.size)
            return;
        const title = GPS_ALERT_TITLES[params.alertType] ?? 'GPS ogohlantirish';
        const selfPrefix = GPS_ALERT_SELF_BODY[params.alertType];
        const payload = {
            gpsAlertId: params.gpsAlertId,
            alertType: params.alertType,
            vehicleId: params.vehicleId ?? null,
            lat: params.lat ?? null,
            lng: params.lng ?? null,
            href: '/notifications',
        };
        const targetSet = new Set(targets.map((t) => t.id));
        await Promise.all([...byId.values()].map(async (u) => {
            if ((u.role === UserRole.MODERATOR || u.role === UserRole.MECHANIC) &&
                u.branchId &&
                params.branchId &&
                u.branchId !== params.branchId) {
                return;
            }
            const isSelf = targetSet.has(u.id);
            const body = isSelf && selfPrefix
                ? `${selfPrefix}. ${params.message}`
                : params.message;
            try {
                await this.prisma.appNotification.create({
                    data: {
                        organizationId: params.organizationId,
                        userId: u.id,
                        type: AppNotificationType.GPS_ALERT,
                        title,
                        body,
                        gpsAlertId: params.gpsAlertId,
                        payload,
                    },
                });
            }
            catch {
            }
        }));
    }
    async notifyUsers(params: {
        organizationId: string;
        userIds: string[];
        title: string;
        body: string;
        type?: AppNotificationType;
        payload?: Record<string, unknown> | null;
    }) {
        const ids = [...new Set(params.userIds.filter(Boolean))];
        if (!ids.length)
            return { created: 0 };
        const type = params.type ?? AppNotificationType.SYSTEM;
        let created = 0;
        await Promise.all(ids.map(async (userId) => {
            try {
                await this.prisma.appNotification.create({
                    data: {
                        organizationId: params.organizationId,
                        userId,
                        type,
                        title: params.title,
                        body: params.body,
                        payload: (params.payload ?? undefined) as Prisma.InputJsonValue | undefined,
                    },
                });
                created += 1;
            }
            catch {
            }
        }));
        return { created };
    }
    async listForUser(user: JwtPayload, opts?: {
        unreadOnly?: boolean;
        limit?: number;
    }) {
        if (!user.organizationId) {
            throw new ForbiddenException('Tashkilot topilmadi');
        }
        if (user.role !== UserRole.STUDENT) {
            await this.syncOpenGpsAlertsToInbox(user);
        }
        return this.prisma.appNotification.findMany({
            where: {
                userId: user.sub,
                organizationId: user.organizationId,
                ...(opts?.unreadOnly ? { readAt: null } : {}),
            },
            orderBy: { createdAt: 'desc' },
            take: Math.min(opts?.limit ?? 50, 100),
        });
    }
    async unreadCount(user: JwtPayload) {
        if (!user.organizationId)
            return { count: 0 };
        if (user.role !== UserRole.STUDENT) {
            await this.syncOpenGpsAlertsToInbox(user);
        }
        const count = await this.prisma.appNotification.count({
            where: {
                userId: user.sub,
                organizationId: user.organizationId,
                readAt: null,
            },
        });
        return { count };
    }
    async markRead(user: JwtPayload, id: string) {
        const row = await this.prisma.appNotification.findFirst({
            where: { id, userId: user.sub },
        });
        if (!row)
            throw new NotFoundException('Bildirishnoma topilmadi');
        if (row.readAt)
            return row;
        return this.prisma.appNotification.update({
            where: { id },
            data: { readAt: new Date() },
        });
    }
    async markAllRead(user: JwtPayload) {
        if (!user.organizationId)
            return { updated: 0 };
        const res = await this.prisma.appNotification.updateMany({
            where: {
                userId: user.sub,
                organizationId: user.organizationId,
                readAt: null,
            },
            data: { readAt: new Date() },
        });
        return { updated: res.count };
    }
}
