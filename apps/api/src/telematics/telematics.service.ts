import { Injectable, NotFoundException, BadRequestException, ForbiddenException } from '@nestjs/common';
import { HAZORASP_CENTER, STAFF_ROLES, ROLE_LABELS } from '@avtomaktab/shared';
import { PrismaService } from '../prisma/prisma.service';
import { RegisterGpsDeviceDto, GpsWebhookDto, CreateRouteDto, UpdateRouteDto, InstructorLocationDto, CreateFuelLocationDto, UpdateFuelLocationDto, CreatePracticeAreaDto, UpdatePracticeAreaDto, UpdateStaffMonitoringSettingsDto } from './telematics.dto';
import { GpsAlertType, UserRole, VehicleEventType, VehicleStatus, Prisma } from '@prisma/client';
import { randomUUID } from 'crypto';
import { TelematicsRealtimeService } from './telematics-realtime.service';
import { computeRouteProgress, LatLng } from '../common/route-progress.util';
import { fetchDrivingRoute, fetchDrivingRouteAlternatives, snapTrailToRoads, snapSegmentToRoad, isOnDrivingRoad } from '../common/osrm.util';
import { BranchScopeService } from '../common/branch-scope.service';
import { JwtPayload } from '../common/current-user.decorator';
import { distanceMeters, pointInPolygon, polygonCentroid, LatLngPoint, bearingDegrees, lerpHeading, isImplausibleGpsJump, cleanGpsTrail, tashkentParts, tashkentDateTime } from '../common/geo.util';
import { InAppNotificationsService } from '../notifications/in-app-notifications.service';
import { VehiclesService } from '../vehicles/vehicles.service';

/** Jonli GPS: oxirgi nuqta shu vaqtdan yangi bo‘lishi kerak */
const LIVE_GPS_TTL_MS = 15 * 60 * 1000;
/** Staff GPS aniqligi — undan yomon nuqtalar saqlanmaydi */
const STAFF_GPS_MAX_ACCURACY_M = 85;

const LIVE_STAFF_ROLES: UserRole[] = [
    UserRole.DIRECTOR,
    ...(STAFF_ROLES as UserRole[]),
];
@Injectable()
export class TelematicsService {
    private readonly routeGeometryCache = new Map<string, LatLng[]>();
    private readonly lastHeadingByDevice = new Map<string, number>();
    private readonly snappedTrailCache = new Map<string, { at: number; points: LatLng[] }>();
    private readonly snapTrailJobs = new Map<string, Promise<void>>();
    private readonly offRoadStreak = new Map<string, number>();
    private readonly nearestRoadCache = new Map<string, {
        at: number;
        lat: number;
        lng: number;
        distanceM: number;
        status: 'on' | 'off' | 'unknown';
    }>();
    constructor(
        private prisma: PrismaService,
        private realtime: TelematicsRealtimeService,
        private branchScope: BranchScopeService,
        private inAppNotifications: InAppNotificationsService,
        private vehiclesService: VehiclesService,
    ) { }
    private async vehicleScopeWhere(organizationId: string, user?: JwtPayload, requestedBranchId?: string) {
        if (user?.role === UserRole.INSTRUCTOR) {
            return {
                organizationId,
                assignedInstructorId: user.sub,
                status: { not: VehicleStatus.INACTIVE },
            };
        }
        const branchId = user
            ? await this.branchScope.resolveListBranchIdForOrg(organizationId, user, requestedBranchId)
            : undefined;
        return {
            organizationId,
            status: { not: VehicleStatus.INACTIVE },
            ...this.branchScope.listBranchWhere(branchId),
        };
    }
    private async staffScopeWhere(organizationId: string, user?: JwtPayload) {
        const base = {
            organizationId,
            isActive: true,
            role: { in: LIVE_STAFF_ROLES },
        };
        if (user?.role === UserRole.INSTRUCTOR) {
            return { ...base, id: user.sub };
        }
        const branchId = user
            ? await this.branchScope.resolveListBranchIdForOrg(organizationId, user)
            : undefined;
        return { ...base, ...this.branchScope.listBranchWhere(branchId) };
    }
    private async instructorScopeWhere(organizationId: string, user?: JwtPayload) {
        const base = { organizationId, role: UserRole.INSTRUCTOR, isActive: true };
        if (user?.role === UserRole.INSTRUCTOR)
            return { ...base, id: user.sub };
        const branchId = user
            ? await this.branchScope.resolveListBranchIdForOrg(organizationId, user)
            : undefined;
        return { ...base, ...this.branchScope.listBranchWhere(branchId) };
    }
    async registerDevice(organizationId: string, dto: RegisterGpsDeviceDto) {
        const vehicle = await this.prisma.vehicle.findFirst({
            where: { id: dto.vehicleId, organizationId },
        });
        if (!vehicle)
            throw new NotFoundException('Avtomobil topilmadi');
        const existing = await this.prisma.gpsDevice.findUnique({
            where: { vehicleId: dto.vehicleId },
        });
        if (existing)
            throw new BadRequestException('Bu avtomobilga GPS allaqachon ulangan');
        return this.prisma.gpsDevice.create({
            data: {
                organizationId,
                vehicleId: dto.vehicleId,
                imei: dto.imei,
                provider: dto.provider,
            },
            include: { vehicle: true },
        });
    }
    async getLiveFleet(organizationId: string, user?: JwtPayload, requestedBranchId?: string) {
        const vehicleWhere = await this.vehicleScopeWhere(organizationId, user, requestedBranchId);
        const [devices, allVehicles, mapRoutes] = await Promise.all([
            this.prisma.gpsDevice.findMany({
                where: { organizationId, isActive: true, vehicle: vehicleWhere },
                include: {
                    vehicle: { select: { plateNumber: true } },
                    trackPoints: {
                        orderBy: { recordedAt: 'desc' },
                        take: 40,
                        select: { lat: true, lng: true, speed: true, heading: true, recordedAt: true },
                    },
                },
            }),
            this.prisma.vehicle.findMany({
                where: vehicleWhere,
                include: {
                    defaultRoute: { select: { id: true, name: true, waypoints: true, geofenceRadius: true } },
                    assignedInstructor: { select: { id: true, firstName: true, lastName: true, phone: true } },
                },
                orderBy: { plateNumber: 'asc' },
            }),
            this.prisma.trainingRoute.findMany({
                where: { organizationId, isActive: true },
                select: { id: true, name: true, waypoints: true, geofenceRadius: true },
                orderBy: { name: 'asc' },
            }),
        ]);
        const deviceByVehicleId = new Map(devices.map((d) => [d.vehicleId, d]));
        const mapCenter = this.resolveMapCenter(devices, allVehicles);
        const staffMarkers = await this.buildStaffMarkers(organizationId, devices, user);
        const studentMarkers = await this.buildStudentMarkers(organizationId, user, requestedBranchId);
        const [fuelLocations, practiceAreas] = await Promise.all([
            this.listFuelLocations(organizationId, user, requestedBranchId),
            this.listPracticeAreas(organizationId, user, requestedBranchId),
        ]);
        const phoneByVehicle = new Map<string, (typeof staffMarkers)[0]>();
        const phoneByStaffId = new Map<string, (typeof staffMarkers)[0]>();
        for (const s of staffMarkers) {
            if (s.source !== 'mobile' || !s.hasLiveGps)
                continue;
            phoneByStaffId.set(s.staffId, s);
            if (s.vehicleId && !phoneByVehicle.has(s.vehicleId)) {
                phoneByVehicle.set(s.vehicleId, s);
            }
        }
        const staffByVehicle = new Map<string, (typeof staffMarkers)[0]>();
        for (const s of staffMarkers) {
            if (!s.vehicleId || !s.hasLiveGps)
                continue;
            const prev = staffByVehicle.get(s.vehicleId);
            if (!prev || (s.source === 'mobile' && prev.source !== 'mobile')) {
                staffByVehicle.set(s.vehicleId, s);
            }
        }
        await Promise.all(devices.map((d) => this.refreshSnappedTrail(d.id)));
        const nowMs = Date.now();
        const vehicles = allVehicles.map((v) => {
            const d = deviceByVehicleId.get(v.id);
            const trail = d ? [...d.trackPoints].reverse() : [];
            const latest = d?.trackPoints[0];
            const deviceSeenAt = d?.lastSeenAt ?? latest?.recordedAt ?? null;
            const deviceHasGps =
                d?.lastLat != null &&
                d?.lastLng != null &&
                this.isFreshGpsTimestamp(deviceSeenAt, nowMs);
            const linked = staffByVehicle.get(v.id);
            const assigned = v.assignedInstructor;
            const phoneLive = phoneByVehicle.get(v.id) ??
                (assigned ? phoneByStaffId.get(assigned.id) : undefined) ??
                null;
            const instructor = assigned
                ? {
                    id: assigned.id,
                    firstName: assigned.firstName,
                    lastName: assigned.lastName,
                    phone: assigned.phone,
                }
                : linked
                    ? {
                        id: linked.staffId,
                        firstName: linked.firstName,
                        lastName: linked.lastName,
                        phone: linked.phone,
                    }
                    : phoneLive
                        ? {
                            id: phoneLive.staffId,
                            firstName: phoneLive.firstName,
                            lastName: phoneLive.lastName,
                            phone: phoneLive.phone,
                        }
                        : null;
            let lat: number | null = null;
            let lng: number | null = null;
            let hasGps = false;
            let trackingSource: string | null = null;
            let speed: number | null = d?.lastSpeed ?? null;
            let heading: number | null = latest?.heading ?? this.lastHeadingByDevice.get(d?.id ?? '') ?? null;
            let lastSeenAt: Date | string | null = d?.lastSeenAt ?? null;
            let isApproximate = true;
            if (deviceHasGps) {
                lat = d!.lastLat!;
                lng = d!.lastLng!;
                hasGps = true;
                isApproximate = false;
                trackingSource = d!.provider ?? 'hardware';
            }
            else if (phoneLive) {
                lat = phoneLive.lat;
                lng = phoneLive.lng;
                hasGps = true;
                isApproximate = false;
                trackingSource = 'phone';
                lastSeenAt = phoneLive.liveUpdatedAt ?? null;
                speed = null;
                heading = heading ?? this.lastHeadingByDevice.get(d?.id ?? '') ?? null;
            }
            if ((heading == null || heading === 0) && trail.length >= 2 && hasGps) {
                const a = trail[trail.length - 2];
                const b = trail[trail.length - 1];
                if (distanceMeters(a.lat, a.lng, b.lat, b.lng) >= 6) {
                    heading = bearingDegrees(a.lat, a.lng, b.lat, b.lng);
                }
            }
            const snapped = d ? this.snappedTrailCache.get(d.id) : undefined;
            const trailPoints = snapped && snapped.points.length >= 2 ? snapped.points : [];
            if (hasGps && lat != null && lng != null && trailPoints.length >= 1) {
                const last = trailPoints[trailPoints.length - 1];
                if (distanceMeters(last.lat, last.lng, lat, lng) <= 220) {
                    lat = last.lat;
                    lng = last.lng;
                }
            }
            else if (hasGps && lat != null && lng != null) {
                const onRoad = this.displayPointOnRoad(lat, lng);
                lat = onRoad.lat;
                lng = onRoad.lng;
            }
            return {
                deviceId: d?.id ?? null,
                vehicleId: v.id,
                imei: d?.imei ?? null,
                plateNumber: v.plateNumber,
                brand: v.brand,
                model: v.model,
                lat,
                lng,
                hasGps,
                isApproximate,
                trackingSource,
                speed,
                heading,
                lastSeenAt,
                instructor,
                route: v.defaultRoute
                    ? {
                        id: v.defaultRoute.id,
                        name: v.defaultRoute.name,
                        waypoints: v.defaultRoute.waypoints,
                        geofenceRadius: v.defaultRoute.geofenceRadius,
                    }
                    : null,
                trail: hasGps ? trailPoints : [],
            };
        });
        return {
            updatedAt: new Date().toISOString(),
            center: mapCenter,
            staff: staffMarkers,
            instructors: staffMarkers,
            students: studentMarkers,
            routes: mapRoutes.map((r) => ({
                id: r.id,
                name: r.name,
                waypoints: r.waypoints,
                geofenceRadius: r.geofenceRadius,
            })),
            vehicles,
            fuelLocations: fuelLocations.map((f) => ({
                id: f.id,
                name: f.name,
                address: f.address,
                lat: f.lat,
                lng: f.lng,
                radiusMeters: f.radiusMeters,
            })),
            practiceAreas: practiceAreas.map((a) => ({
                id: a.id,
                name: a.name,
                polygon: a.polygon,
                isActive: a.isActive,
            })),
            summary: {
                total: vehicles.length,
                online: vehicles.filter((v) => v.hasGps && !v.isApproximate).length,
                staffOnMap: staffMarkers.filter((s) => s.hasLiveGps && !s.isApproximate).length,
                studentsOnMap: studentMarkers.length,
                studentsLive: studentMarkers.filter((s) => s.hasLiveGps && !s.isApproximate).length,
            },
        };
    }
    private isFreshGpsTimestamp(at: Date | string | null | undefined, nowMs = Date.now(), ttlMs = LIVE_GPS_TTL_MS) {
        if (!at)
            return false;
        const t = typeof at === 'string' ? Date.parse(at) : at.getTime();
        if (!Number.isFinite(t))
            return false;
        return nowMs - t <= ttlMs;
    }
    private resolveMapCenter(devices: Array<{
        lastLat: number | null;
        lastLng: number | null;
        lastSeenAt?: Date | null;
    }>, vehicles: Array<{
        defaultRoute?: {
            waypoints: unknown;
        } | null;
    }>) {
        const live = devices.find((d) =>
            d.lastLat != null &&
            d.lastLng != null &&
            this.isFreshGpsTimestamp(d.lastSeenAt ?? null));
        if (live)
            return { lat: live.lastLat!, lng: live.lastLng! };
        for (const v of vehicles) {
            const wps = v.defaultRoute?.waypoints as Array<{
                lat: number;
                lng: number;
            }> | undefined;
            if (wps?.[0])
                return { lat: wps[0].lat, lng: wps[0].lng };
        }
        return { lat: HAZORASP_CENTER.lat, lng: HAZORASP_CENTER.lng };
    }
    async updateInstructorLocation(userId: string, organizationId: string, dto: InstructorLocationDto) {
        if (dto.isMocked) {
            throw new BadRequestException('Soxta GPS joylashuvi qabul qilinmaydi');
        }
        if (!Number.isFinite(dto.lat) || !Number.isFinite(dto.lng)) {
            throw new BadRequestException('GPS koordinatalari noto‘g‘ri');
        }
        if (Math.abs(dto.lat) > 90 || Math.abs(dto.lng) > 180) {
            throw new BadRequestException('GPS koordinatalari chegaradan tashqari');
        }
        const window = await this.getStaffGpsWindow(organizationId, userId);
        if (!window.trackingRequired) {
            return { ok: true, tracking: false, trackingRequired: false, reason: window.reason, nextStart: window.nextStart };
        }
        if (dto.accuracyMeters == null || dto.accuracyMeters > STAFF_GPS_MAX_ACCURACY_M) {
            return { ok: true, tracking: true, skipped: true, reason: 'accuracy' };
        }
        const prevLive = await this.prisma.instructorLiveLocation.findUnique({
            where: { userId },
        });
        if (prevLive && isImplausibleGpsJump({
            fromLat: prevLive.lat,
            fromLng: prevLive.lng,
            toLat: dto.lat,
            toLng: dto.lng,
            dtSec: (Date.now() - prevLive.updatedAt.getTime()) / 1000,
            accuracyMeters: dto.accuracyMeters,
        })) {
            return { ok: true, tracking: true, skipped: true, reason: 'jump' };
        }
        const live = await this.prisma.instructorLiveLocation.upsert({
            where: { userId },
            create: {
                userId,
                organizationId,
                lat: dto.lat,
                lng: dto.lng,
                accuracyMeters: dto.accuracyMeters,
            },
            update: {
                lat: dto.lat,
                lng: dto.lng,
                accuracyMeters: dto.accuracyMeters,
                updatedAt: new Date(),
            },
        });
        const user = await this.prisma.user.findUnique({
            where: { id: userId },
            select: { firstName: true, lastName: true },
        });
        const staffName = user ? `${user.firstName} ${user.lastName}` : null;
        const speedKmh = dto.speed != null && dto.speed >= 0 ? dto.speed * 3.6 : null;
        const vehicle = await this.resolveStaffVehicle(organizationId, userId);
        if (vehicle) {
            try {
                const device = await this.ensurePhoneGpsDevice(organizationId, vehicle.id);
                await this.ingestVehiclePosition({
                    device,
                    lat: dto.lat,
                    lng: dto.lng,
                    speed: dto.speed,
                    heading: dto.heading,
                    userId,
                    source: 'phone',
                });
            }
            catch {
                await this.recordStaffMotion({
                    organizationId,
                    userId,
                    lat: dto.lat,
                    lng: dto.lng,
                    speedMs: dto.speed,
                    vehicleId: vehicle.id,
                    deviceId: null,
                    prevLat: prevLive?.lat ?? null,
                    prevLng: prevLive?.lng ?? null,
                    prevSeenAt: prevLive?.updatedAt ?? null,
                });
                this.realtime.emit({
                    type: 'staff',
                    organizationId,
                    staffId: userId,
                    staffName,
                    vehicleId: vehicle.id,
                    plateNumber: vehicle.plateNumber,
                    lat: dto.lat,
                    lng: dto.lng,
                    speed: dto.speed,
                    speedKmh,
                    heading: dto.heading,
                    lastSeenAt: new Date().toISOString(),
                    trackingSource: 'phone',
                    inVehicle: speedKmh != null && speedKmh >= 10,
                });
            }
        }
        else {
            await this.recordStaffMotion({
                organizationId,
                userId,
                lat: dto.lat,
                lng: dto.lng,
                speedMs: dto.speed,
                vehicleId: null,
                deviceId: null,
                prevLat: prevLive?.lat ?? null,
                prevLng: prevLive?.lng ?? null,
                prevSeenAt: prevLive?.updatedAt ?? null,
            });
            this.realtime.emit({
                type: 'staff',
                organizationId,
                staffId: userId,
                staffName,
                lat: dto.lat,
                lng: dto.lng,
                speed: dto.speed,
                speedKmh,
                heading: dto.heading,
                lastSeenAt: new Date().toISOString(),
                trackingSource: 'mobile',
                inVehicle: speedKmh != null && speedKmh >= 10,
            });
        }
        return { ok: true, live, vehicleId: vehicle?.id ?? null };
    }
    async updateStaffLocation(userId: string, organizationId: string, dto: InstructorLocationDto) {
        return this.updateInstructorLocation(userId, organizationId, dto);
    }
    private async resolveStaffVehicle(organizationId: string, userId: string) {
        const assigned = await this.prisma.vehicle.findFirst({
            where: {
                organizationId,
                assignedInstructorId: userId,
                status: 'ACTIVE',
            },
            select: { id: true, plateNumber: true },
        });
        if (assigned)
            return assigned;
        const now = new Date();
        const startOfDay = new Date(now);
        startOfDay.setHours(0, 0, 0, 0);
        const endOfDay = new Date(now);
        endOfDay.setHours(23, 59, 59, 999);
        const booking = await this.prisma.lessonBooking.findFirst({
            where: {
                organizationId,
                instructorId: userId,
                status: { in: ['CONFIRMED', 'PENDING'] },
                startAt: { lte: endOfDay },
                endAt: { gte: startOfDay },
                vehicleId: { not: null },
            },
            select: {
                vehicle: { select: { id: true, plateNumber: true } },
            },
            orderBy: { startAt: 'asc' },
        });
        return booking?.vehicle ?? null;
    }
    private async ensurePhoneGpsDevice(organizationId: string, vehicleId: string) {
        const existing = await this.prisma.gpsDevice.findUnique({
            where: { vehicleId },
            include: {
                vehicle: {
                    include: {
                        defaultRoute: true,
                        assignedInstructor: {
                            select: { id: true, firstName: true, lastName: true },
                        },
                    },
                },
            },
        });
        if (existing) {
            if (!existing.isActive) {
                return this.prisma.gpsDevice.update({
                    where: { id: existing.id },
                    data: { isActive: true },
                    include: {
                        vehicle: {
                            include: {
                                defaultRoute: true,
                                assignedInstructor: {
                                    select: { id: true, firstName: true, lastName: true },
                                },
                            },
                        },
                    },
                });
            }
            return existing;
        }
        return this.prisma.gpsDevice.create({
            data: {
                organizationId,
                vehicleId,
                imei: `PHONE-${vehicleId}`,
                provider: 'phone',
                isActive: true,
            },
            include: {
                vehicle: {
                    include: {
                        defaultRoute: true,
                        assignedInstructor: {
                            select: { id: true, firstName: true, lastName: true },
                        },
                    },
                },
            },
        });
    }
    private async ingestVehiclePosition(params: {
        device: {
            id: string;
            organizationId: string;
            vehicleId: string;
            lastLat: number | null;
            lastLng: number | null;
            lastSeenAt: Date | null;
            lastInsideFuelLocationId: string | null;
            lastInsidePracticeAreaId: string | null;
            vehicle: {
                plateNumber: string;
                assignedInstructorId: string | null;
                defaultRoute: {
                    id: string;
                    name: string;
                    waypoints: unknown;
                    geofenceRadius: number;
                } | null;
            };
        };
        lat: number;
        lng: number;
        speed?: number;
        heading?: number;
        userId?: string | null;
        source?: 'hardware' | 'phone';
    }) {
        const { device } = params;
        let speed = params.speed;
        if (speed == null && device.lastLat != null && device.lastLng != null && device.lastSeenAt) {
            const dtSec = (Date.now() - device.lastSeenAt.getTime()) / 1000;
            if (dtSec > 0.5 && dtSec < 120) {
                const dist = distanceMeters(device.lastLat, device.lastLng, params.lat, params.lng);
                if (dist >= 3)
                    speed = dist / dtSec;
                else
                    speed = 0;
            }
        }
        if (device.lastLat != null && device.lastLng != null && device.lastSeenAt) {
            const dtSec = (Date.now() - device.lastSeenAt.getTime()) / 1000;
            if (isImplausibleGpsJump({
                fromLat: device.lastLat,
                fromLng: device.lastLng,
                toLat: params.lat,
                toLng: params.lng,
                dtSec,
            })) {
                return { ok: true, skipped: true, reason: 'jump' };
            }
        }
        let heading = params.heading != null && params.heading >= 0 ? params.heading : undefined;
        if ((heading == null || heading === 0) && device.lastLat != null && device.lastLng != null) {
            const moved = distanceMeters(device.lastLat, device.lastLng, params.lat, params.lng);
            if (moved >= 8) {
                heading = bearingDegrees(device.lastLat, device.lastLng, params.lat, params.lng);
            }
        }
        const prevHeading = this.lastHeadingByDevice.get(device.id);
        if ((speed ?? 0) < 0.8 && prevHeading != null) {
            heading = prevHeading;
        }
        else if (heading != null && prevHeading != null) {
            // Kichik GPS shovqinini silliqlaymiz, lekin haqiqiy burilishda yangi
            // yo‘nalishni darhol olamiz — aks holda belgi burilishdan orqada qoladi.
            // Vizual silliqlikni mijoz (web/mobil) animatsiyasi beradi.
            const diff = Math.abs(((heading - prevHeading + 540) % 360) - 180);
            if (diff < 12)
                heading = lerpHeading(prevHeading, heading, 0.5);
        }
        if (heading != null)
            this.lastHeadingByDevice.set(device.id, heading);
        if (params.source === 'phone' && device.lastLat != null && device.lastLng != null) {
            const moved = distanceMeters(device.lastLat, device.lastLng, params.lat, params.lng);
            if (moved < 5 && (speed ?? 0) < 1) {
                const now = new Date();
                const instructorId = params.userId ??
                    device.vehicle.assignedInstructorId ??
                    null;
                if (instructorId && moved >= 2) {
                    await this.recordStaffMotion({
                        organizationId: device.organizationId,
                        userId: instructorId,
                        lat: params.lat,
                        lng: params.lng,
                        speedMs: speed ?? 0,
                        vehicleId: device.vehicleId,
                        deviceId: device.id,
                        prevLat: device.lastLat,
                        prevLng: device.lastLng,
                        prevSeenAt: device.lastSeenAt,
                    });
                }
                await this.prisma.gpsDevice.update({
                    where: { id: device.id },
                    data: {
                        lastLat: params.lat,
                        lastLng: params.lng,
                        lastSpeed: speed ?? 0,
                        lastSeenAt: now,
                    },
                });
                this.realtime.emit({
                    type: 'gps',
                    organizationId: device.organizationId,
                    deviceId: device.id,
                    vehicleId: device.vehicleId,
                    plateNumber: device.vehicle.plateNumber,
                    staffId: instructorId,
                    lat: params.lat,
                    lng: params.lng,
                    speed: speed ?? 0,
                    speedKmh: (speed ?? 0) * 3.6,
                    heading: heading ?? null,
                    lastSeenAt: now.toISOString(),
                    trackingSource: 'phone',
                });
                return { ok: true, skipped: true };
            }
        }
        await this.prisma.gpsDevice.update({
            where: { id: device.id },
            data: {
                lastLat: params.lat,
                lastLng: params.lng,
                lastSpeed: speed ?? null,
                lastSeenAt: new Date(),
            },
        });
        await this.prisma.gpsTrackPoint.create({
            data: {
                deviceId: device.id,
                lat: params.lat,
                lng: params.lng,
                speed: speed ?? null,
                heading: heading ?? null,
            },
        });
        void this.refreshSnappedTrail(device.id);
        void this.appendSnappedSegment(device.id, { lat: params.lat, lng: params.lng });
        if (device.lastLat != null && device.lastLng != null) {
            const stepM = distanceMeters(device.lastLat, device.lastLng, params.lat, params.lng);
            if (stepM >= 5 && stepM < 500) {
                void this.vehiclesService.accumulateFuelRefillDrivenM(device.vehicleId, stepM).catch(() => undefined);
            }
        }
        const activeSchedule = await this.prisma.schedule.findFirst({
            where: {
                vehicleId: device.vehicleId,
                lessonType: 'PRACTICAL',
                startAt: { lte: new Date() },
                endAt: { gte: new Date() },
            },
            include: { trainingRoute: true },
        });
        const routeForCheck = activeSchedule?.trainingRoute ?? null;
        const instructorId = params.userId ??
            device.vehicle.assignedInstructorId ??
            activeSchedule?.instructorId ??
            null;
        void this.evaluateRoadAdherence({
            organizationId: device.organizationId,
            deviceId: device.id,
            vehicleId: device.vehicleId,
            userId: instructorId,
            scheduleId: activeSchedule?.id,
            lat: params.lat,
            lng: params.lng,
            speedMs: speed ?? 0,
        });
        await this.checkFuelLocationVisit(device, params.lat, params.lng, instructorId);
        if (activeSchedule) {
            await this.trackPracticalLesson({
                device,
                scheduleId: activeSchedule.id,
                instructorId,
                lat: params.lat,
                lng: params.lng,
                prevLat: device.lastLat,
                prevLng: device.lastLng,
            });
        }
        if (instructorId) {
            await this.recordStaffMotion({
                organizationId: device.organizationId,
                userId: instructorId,
                lat: params.lat,
                lng: params.lng,
                speedMs: speed ?? null,
                vehicleId: device.vehicleId,
                deviceId: device.id,
                prevLat: device.lastLat,
                prevLng: device.lastLng,
                prevSeenAt: device.lastSeenAt,
                routeId: routeForCheck?.id ?? null,
                routeName: routeForCheck?.name ?? null,
                onRoute: null,
            });
        }
        const now = new Date();
        const display = this.displayPointOnRoad(params.lat, params.lng);
        this.realtime.emit({
            type: 'gps',
            organizationId: device.organizationId,
            deviceId: device.id,
            vehicleId: device.vehicleId,
            plateNumber: device.vehicle.plateNumber,
            staffId: instructorId,
            lat: display.lat,
            lng: display.lng,
            speed: speed ?? undefined,
            speedKmh: speed != null ? speed * 3.6 : undefined,
            heading: heading ?? null,
            lastSeenAt: now.toISOString(),
            trackingSource: params.source ?? 'hardware',
            inVehicle: speed != null ? speed * 3.6 >= 10 : undefined,
        });
        return { ok: true };
    }
    private async buildStudentMarkers(organizationId: string, user?: JwtPayload, requestedBranchId?: string) {
        const now = new Date();
        const branchId = user
            ? await this.branchScope.resolveListBranchIdForOrg(organizationId, user, requestedBranchId)
            : undefined;
        const branchFilter = this.branchScope.listBranchWhere(branchId);
        const baseWhere = {
            organizationId,
            status: { notIn: ['DROPPED', 'GRADUATED'] as Array<'DROPPED' | 'GRADUATED'> },
            ...branchFilter,
        };
        const where = user?.role === UserRole.INSTRUCTOR
            ? {
                ...baseWhere,
                lessonBookings: {
                    some: {
                        instructorId: user.sub,
                        status: { in: ['PENDING', 'CONFIRMED'] as Array<'PENDING' | 'CONFIRMED'> },
                        startAt: { lte: new Date(now.getTime() + 30 * 60 * 1000) },
                        endAt: { gte: now },
                    },
                },
            }
            : baseWhere;
        const students = await this.prisma.student.findMany({
            where,
            select: {
                id: true,
                firstName: true,
                lastName: true,
                phone: true,
                status: true,
                userId: true,
                group: { select: { id: true, name: true } },
                liveLocation: {
                    select: {
                        sharingEnabled: true,
                        lat: true,
                        lng: true,
                        accuracyMeters: true,
                        recordedAt: true,
                    },
                },
                lessonBookings: {
                    where: {
                        status: { in: ['PENDING', 'CONFIRMED'] },
                        startAt: { lte: new Date(now.getTime() + 30 * 60 * 1000) },
                        endAt: { gte: now },
                    },
                    take: 1,
                    orderBy: { startAt: 'asc' },
                    select: {
                        id: true,
                        startAt: true,
                        endAt: true,
                        instructor: {
                            select: { id: true, firstName: true, lastName: true },
                        },
                    },
                },
            },
            orderBy: [{ firstName: 'asc' }, { lastName: 'asc' }],
            take: 800,
        });
        const photoUserIds = await this.usersWithPhotos(
            organizationId,
            students.map((s) => s.userId).filter((id): id is string => !!id),
        );
        return students.map((student) => {
            const loc = student.liveLocation;
            const ageMs = loc?.recordedAt
                ? now.getTime() - loc.recordedAt.getTime()
                : null;
            const liveFresh =
                loc?.lat != null &&
                loc?.lng != null &&
                ageMs != null &&
                ageMs <= LIVE_GPS_TTL_MS;
            const booking = student.lessonBookings[0] ?? null;
            let lat: number | null = null;
            let lng: number | null = null;
            let hasLiveGps = false;
            let isApproximate = true;
            let source: string | null = null;
            let recordedAt: Date | null = null;
            if (liveFresh) {
                lat = loc!.lat!;
                lng = loc!.lng!;
                hasLiveGps = true;
                isApproximate = false;
                source = loc!.sharingEnabled ? 'share' : 'lesson';
                recordedAt = loc!.recordedAt ?? null;
            }
            return {
                studentId: student.id,
                firstName: student.firstName,
                lastName: student.lastName,
                phone: student.phone,
                status: student.status,
                group: student.group,
                lat,
                lng,
                hasLiveGps,
                isApproximate,
                source,
                accuracyMeters: liveFresh ? loc?.accuracyMeters ?? null : null,
                recordedAt,
                inLesson: !!booking,
                hasPhoto: !!(student.userId && photoUserIds.has(student.userId)),
                photoUrl: student.userId && photoUserIds.has(student.userId)
                    ? `/organizations/${organizationId}/telematics/avatar/student/${student.id}`
                    : null,
                lesson: booking
                    ? {
                        startAt: booking.startAt,
                        endAt: booking.endAt,
                        instructor: booking.instructor,
                    }
                    : null,
            };
        });
    }
    private async buildStaffMarkers(organizationId: string, devices: Array<{
        vehicleId: string;
        lastLat: number | null;
        lastLng: number | null;
        lastSeenAt?: Date | null;
        vehicle: {
            plateNumber: string;
        };
    }>, user?: JwtPayload) {
        const now = new Date();
        const nowMs = now.getTime();
        const startOfDay = new Date(now);
        startOfDay.setHours(0, 0, 0, 0);
        const endOfDay = new Date(now);
        endOfDay.setHours(23, 59, 59, 999);
        const gpsByVehicle = new Map(devices
            .filter((d) =>
                d.lastLat != null &&
                d.lastLng != null &&
                this.isFreshGpsTimestamp(d.lastSeenAt ?? null, nowMs))
            .map((d) => [d.vehicleId, { lat: d.lastLat!, lng: d.lastLng!, plate: d.vehicle.plateNumber }]));
        const staffUsers = await this.prisma.user.findMany({
            where: await this.staffScopeWhere(organizationId, user),
            select: {
                id: true,
                firstName: true,
                lastName: true,
                phone: true,
                role: true,
                instructorLiveLocation: true,
                instructorBookings: {
                    where: {
                        status: { in: ['CONFIRMED', 'PENDING'] },
                        startAt: { lte: endOfDay },
                        endAt: { gte: startOfDay },
                    },
                    include: {
                        vehicle: { select: { id: true, plateNumber: true } },
                        student: { select: { firstName: true, lastName: true } },
                    },
                    orderBy: { startAt: 'asc' },
                    take: 1,
                },
                assignedVehicles: { select: { id: true, plateNumber: true }, take: 1 },
            },
            orderBy: { firstName: 'asc' },
        });
        const photoUserIds = await this.usersWithPhotos(
            organizationId,
            staffUsers.map((p) => p.id),
        );
        return staffUsers.map((person) => {
            const booking = person.instructorBookings[0];
            const assignedVehicle = person.assignedVehicles[0];
            const vehicleId = assignedVehicle?.id ?? booking?.vehicle?.id ?? null;
            let lat: number | null = null;
            let lng: number | null = null;
            let source: string | null = null;
            let hasLiveGps = false;
            let liveUpdatedAt: Date | null = null;
            let isApproximate = true;
            const live = person.instructorLiveLocation;
            const liveFresh = live != null && this.isFreshGpsTimestamp(live.updatedAt, nowMs);
            if (liveFresh) {
                lat = live.lat;
                lng = live.lng;
                source = 'mobile';
                hasLiveGps = true;
                isApproximate = false;
                liveUpdatedAt = live.updatedAt;
            }
            else if (vehicleId && gpsByVehicle.has(vehicleId)) {
                const gps = gpsByVehicle.get(vehicleId)!;
                lat = gps.lat;
                lng = gps.lng;
                source = 'vehicle';
                hasLiveGps = true;
                isApproximate = false;
            }
            const roleLabel = ROLE_LABELS[person.role as keyof typeof ROLE_LABELS] ?? person.role;
            return {
                staffId: person.id,
                instructorId: person.id,
                firstName: person.firstName,
                lastName: person.lastName,
                phone: person.phone,
                role: person.role,
                roleLabel,
                lat,
                lng,
                hasLiveGps,
                isApproximate,
                source,
                liveUpdatedAt,
                vehicleId,
                vehiclePlate: assignedVehicle?.plateNumber ??
                    booking?.vehicle?.plateNumber ??
                    gpsByVehicle.get(vehicleId ?? '')?.plate ??
                    null,
                hasPhoto: photoUserIds.has(person.id),
                photoUrl: photoUserIds.has(person.id)
                    ? `/organizations/${organizationId}/telematics/avatar/staff/${person.id}`
                    : null,
                studentName: booking?.student
                    ? `${booking.student.firstName} ${booking.student.lastName}`
                    : null,
            };
        });
    }
    async listRoutes(organizationId: string) {
        return this.prisma.trainingRoute.findMany({
            where: { organizationId },
            orderBy: { createdAt: 'desc' },
            include: {
                vehicles: { select: { id: true, plateNumber: true } },
                _count: { select: { schedules: true } },
            },
        });
    }
    async createRoute(organizationId: string, dto: CreateRouteDto) {
        if (dto.waypoints.length < 2) {
            throw new BadRequestException('Marshrutda kamida 2 nuqta bo\'lishi kerak');
        }
        return this.prisma.trainingRoute.create({
            data: {
                organizationId,
                name: dto.name,
                description: dto.description,
                waypoints: dto.waypoints as unknown as object,
                geofenceRadius: dto.geofenceRadius ?? 500,
                practiceAreaId: dto.practiceAreaId || undefined,
            },
        });
    }
    async updateRoute(organizationId: string, routeId: string, dto: UpdateRouteDto) {
        const route = await this.prisma.trainingRoute.findFirst({
            where: { id: routeId, organizationId },
        });
        if (!route)
            throw new NotFoundException('Marshrut topilmadi');
        if (dto.waypoints && dto.waypoints.length < 2) {
            throw new BadRequestException('Marshrutda kamida 2 nuqta bo\'lishi kerak');
        }
        return this.prisma.trainingRoute.update({
            where: { id: routeId },
            data: {
                ...dto,
                ...(dto.waypoints ? { waypoints: dto.waypoints as unknown as object } : {}),
            },
        });
    }
    async deleteRoute(organizationId: string, routeId: string) {
        const route = await this.prisma.trainingRoute.findFirst({
            where: { id: routeId, organizationId },
        });
        if (!route)
            throw new NotFoundException('Marshrut topilmadi');
        await this.prisma.$transaction(async (tx) => {
            await tx.vehicle.updateMany({
                where: { defaultRouteId: routeId },
                data: { defaultRouteId: null },
            });
            await tx.schedule.updateMany({
                where: { routeId },
                data: { routeId: null },
            });
            await tx.lessonBooking.updateMany({
                where: { routeId },
                data: { routeId: null },
            });
            await tx.trainingRoute.delete({ where: { id: routeId } });
        });
        return { deleted: true, id: routeId };
    }
    async assignRouteToVehicle(organizationId: string, vehicleId: string, routeId?: string | null) {
        const vehicle = await this.prisma.vehicle.findFirst({
            where: { id: vehicleId, organizationId },
        });
        if (!vehicle)
            throw new NotFoundException('Avtomobil topilmadi');
        if (routeId) {
            const route = await this.prisma.trainingRoute.findFirst({
                where: { id: routeId, organizationId },
            });
            if (!route)
                throw new NotFoundException('Marshrut topilmadi');
        }
        return this.prisma.vehicle.update({
            where: { id: vehicleId },
            data: { defaultRouteId: routeId ?? null },
            include: {
                defaultRoute: true,
                gpsDevice: true,
                assignedInstructor: { select: { id: true, firstName: true, lastName: true, phone: true } },
            },
        });
    }
    async assignRouteToAllVehicles(organizationId: string, routeId: string) {
        const route = await this.prisma.trainingRoute.findFirst({
            where: { id: routeId, organizationId, isActive: true },
        });
        if (!route)
            throw new NotFoundException('Marshrut topilmadi');
        const result = await this.prisma.vehicle.updateMany({
            where: { organizationId, status: 'ACTIVE' },
            data: { defaultRouteId: routeId },
        });
        return {
            ok: true,
            routeId,
            routeName: route.name,
            updatedCount: result.count,
        };
    }
    async assignInstructorToVehicle(organizationId: string, vehicleId: string, instructorId?: string | null) {
        const vehicle = await this.prisma.vehicle.findFirst({
            where: { id: vehicleId, organizationId },
        });
        if (!vehicle)
            throw new NotFoundException('Avtomobil topilmadi');
        if (instructorId) {
            const instructor = await this.prisma.user.findFirst({
                where: { id: instructorId, organizationId, role: UserRole.INSTRUCTOR, isActive: true },
            });
            if (!instructor)
                throw new NotFoundException('Instruktor topilmadi');
            await this.prisma.vehicle.updateMany({
                where: {
                    organizationId,
                    assignedInstructorId: instructorId,
                    id: { not: vehicleId },
                },
                data: { assignedInstructorId: null },
            });
        }
        return this.prisma.vehicle.update({
            where: { id: vehicleId },
            data: { assignedInstructorId: instructorId ?? null },
            include: {
                defaultRoute: { select: { id: true, name: true } },
                assignedInstructor: { select: { id: true, firstName: true, lastName: true, phone: true } },
                gpsDevice: { select: { id: true, lastLat: true, lastLng: true, lastSeenAt: true } },
            },
        });
    }
    async getFleetAssignments(organizationId: string, user?: JwtPayload, requestedBranchId?: string) {
        const vehicleWhere = await this.vehicleScopeWhere(organizationId, user, requestedBranchId);
        const [vehicles, instructors, routes] = await Promise.all([
            this.prisma.vehicle.findMany({
                where: vehicleWhere,
                include: {
                    defaultRoute: { select: { id: true, name: true, geofenceRadius: true } },
                    assignedInstructor: { select: { id: true, firstName: true, lastName: true, phone: true } },
                    gpsDevice: { select: { id: true, imei: true, lastLat: true, lastLng: true, lastSeenAt: true, isActive: true } },
                },
                orderBy: { plateNumber: 'asc' },
            }),
            this.prisma.user.findMany({
                where: await this.instructorScopeWhere(organizationId, user),
                select: { id: true, firstName: true, lastName: true, phone: true },
                orderBy: { firstName: 'asc' },
            }),
            this.prisma.trainingRoute.findMany({
                where: { organizationId, isActive: true },
                select: { id: true, name: true, geofenceRadius: true },
                orderBy: { name: 'asc' },
            }),
        ]);
        return {
            vehicles,
            instructors,
            routes,
            summary: {
                total: vehicles.length,
                withInstructor: vehicles.filter((v) => v.assignedInstructor).length,
                withRoute: vehicles.filter((v) => v.defaultRouteId).length,
                gpsOnline: vehicles.filter((v) => !!v.gpsDevice && v.gpsDevice.isActive !== false && !!v.gpsDevice.lastSeenAt && Date.now() - v.gpsDevice.lastSeenAt.getTime() < 15 * 60 * 1000).length,
                gpsLinked: vehicles.filter((v) => v.gpsDevice).length,
                incomplete: vehicles.filter((v) => !v.assignedInstructor || !v.defaultRouteId).length,
            },
        };
    }
    async getRouteGeometry(waypoints: Array<{
        lat: number;
        lng: number;
    }>) {
        if (waypoints.length < 2) {
            return { geometry: waypoints, distanceM: 0 };
        }
        // Via nuqtalar bilan yo‘nalish: barcha langarlar OSRM ga yuboriladi (maks ~12)
        const anchors = waypoints.length <= 12
            ? waypoints
            : (() => {
                const out: Array<{ lat: number; lng: number }> = [waypoints[0]];
                const mid = waypoints.length - 2;
                const step = Math.max(1, Math.ceil(mid / 10));
                for (let i = step; i < waypoints.length - 1; i += step)
                    out.push(waypoints[i]);
                out.push(waypoints[waypoints.length - 1]);
                return out;
            })();
        const geometry = await fetchDrivingRoute(anchors);
        let distanceM = 0;
        for (let i = 1; i < geometry.length; i++) {
            const a = geometry[i - 1];
            const b = geometry[i];
            const dx = (b.lng - a.lng) * 111320 * Math.cos((a.lat * Math.PI) / 180);
            const dy = (b.lat - a.lat) * 110540;
            distanceM += Math.sqrt(dx * dx + dy * dy);
        }
        return { geometry, distanceM: Math.round(distanceM) };
    }
    private async resolveRouteGeometry(routeId: string, waypoints: LatLng[]): Promise<LatLng[]> {
        const cached = this.routeGeometryCache.get(routeId);
        if (cached)
            return cached;
        if (waypoints.length < 2)
            return waypoints;
        const anchors = waypoints.length <= 12
            ? waypoints
            : [waypoints[0], ...waypoints.filter((_, i) => i > 0 && i < waypoints.length - 1 && i % Math.ceil(waypoints.length / 10) === 0), waypoints[waypoints.length - 1]];
        const geometry = await fetchDrivingRoute(anchors);
        this.routeGeometryCache.set(routeId, geometry);
        return geometry;
    }
    async getRoutesProgress(organizationId: string, user?: JwtPayload, requestedBranchId?: string) {
        const vehicles = await this.prisma.vehicle.findMany({
            where: await this.vehicleScopeWhere(organizationId, user, requestedBranchId),
            include: {
                defaultRoute: true,
                assignedInstructor: { select: { id: true, firstName: true, lastName: true, phone: true } },
                gpsDevice: true,
            },
            orderBy: { plateNumber: 'asc' },
        });
        const withRoute = vehicles.filter((v) => v.defaultRoute);
        const items = await Promise.all(withRoute.map(async (v) => {
            const waypoints = v.defaultRoute!.waypoints as unknown as LatLng[];
            const geometry = await this.resolveRouteGeometry(v.defaultRoute!.id, waypoints);
            const hasGps = v.gpsDevice?.lastLat != null && v.gpsDevice?.lastLng != null;
            const current = hasGps
                ? { lat: v.gpsDevice!.lastLat!, lng: v.gpsDevice!.lastLng! }
                : null;
            const progress = current && geometry.length >= 2
                ? computeRouteProgress(geometry, current)
                : null;
            return {
                vehicleId: v.id,
                plateNumber: v.plateNumber,
                brand: v.brand,
                model: v.model,
                route: {
                    id: v.defaultRoute!.id,
                    name: v.defaultRoute!.name,
                    waypoints,
                    geofenceRadius: v.defaultRoute!.geofenceRadius,
                },
                instructor: v.assignedInstructor,
                hasGps,
                lat: current?.lat ?? null,
                lng: current?.lng ?? null,
                lastSeenAt: v.gpsDevice?.lastSeenAt ?? null,
                progress,
            };
        }));
        const tracked = items.filter((i) => i.progress);
        const avgProgressPct = tracked.length
            ? Math.round(tracked.reduce((s, i) => s + i.progress!.progressPct, 0) / tracked.length)
            : 0;
        return {
            summary: {
                totalWithRoute: items.length,
                activeGps: items.filter((i) => i.hasGps).length,
                onRoute: tracked.filter((i) => i.progress!.onRoute).length,
                avgProgressPct,
            },
            vehicles: items,
        };
    }
    getLiveStream(organizationId: string) {
        return this.realtime.streamAsSse(organizationId);
    }
    async getDeviceTracks(deviceId: string, hours = 24) {
        const since = new Date(Date.now() - hours * 60 * 60 * 1000);
        return this.prisma.gpsTrackPoint.findMany({
            where: { deviceId, recordedAt: { gte: since } },
            orderBy: { recordedAt: 'asc' },
        });
    }
    async processWebhook(dto: GpsWebhookDto) {
        const device = await this.prisma.gpsDevice.findUnique({
            where: { imei: dto.imei },
            include: {
                vehicle: {
                    include: {
                        defaultRoute: true,
                        assignedInstructor: { select: { id: true, firstName: true, lastName: true } },
                    },
                },
            },
        });
        if (!device)
            throw new NotFoundException('GPS qurilma topilmadi');
        await this.ingestVehiclePosition({
            device,
            lat: dto.lat,
            lng: dto.lng,
            speed: dto.speed,
            heading: dto.heading,
            source: 'hardware',
        });
        return { ok: true, deviceId: device.id };
    }
    async getVehicleDailyStats(organizationId: string, vehicleId: string, user?: JwtPayload, dateStr?: string) {
        const vehicle = await this.prisma.vehicle.findFirst({
            where: {
                id: vehicleId,
                ...await this.vehicleScopeWhere(organizationId, user),
            },
            select: {
                id: true,
                plateNumber: true,
                gpsDevice: { select: { id: true, provider: true, imei: true } },
            },
        });
        if (!vehicle)
            throw new NotFoundException('Mashina topilmadi');
        const day = dateStr ? this.parseDay(dateStr) : this.dayStart();
        const start = day;
        const end = new Date(start.getFullYear(), start.getMonth(), start.getDate(), 23, 59, 59, 999);
        if (!vehicle.gpsDevice) {
            return {
                vehicleId,
                plateNumber: vehicle.plateNumber,
                date: this.formatDay(start),
                distanceM: 0,
                distanceKm: 0,
                pointCount: 0,
                avgSpeedKmh: null as number | null,
                trackingSource: null as string | null,
                trail: [] as Array<{
                    lat: number;
                    lng: number;
                    recordedAt: string;
                    speed: number | null;
                }>,
            };
        }
        const points = await this.prisma.gpsTrackPoint.findMany({
            where: {
                deviceId: vehicle.gpsDevice.id,
                recordedAt: { gte: start, lte: end },
            },
            orderBy: { recordedAt: 'asc' },
            select: { lat: true, lng: true, speed: true, recordedAt: true },
        });
        let distanceM = 0;
        for (let i = 1; i < points.length; i++) {
            const a = points[i - 1];
            const b = points[i];
            const step = distanceMeters(a.lat, a.lng, b.lat, b.lng);
            if (step < 500)
                distanceM += step;
        }
        const speeds = points
            .map((p) => p.speed)
            .filter((s): s is number => s != null && s > 0.5);
        const avgSpeedMs = speeds.length > 0 ? speeds.reduce((a, b) => a + b, 0) / speeds.length : null;
        const maxSpeedMs = speeds.length > 0 ? Math.max(...speeds) : null;
        const cleaned = cleanGpsTrail(points);
        const snapped = cleaned.length >= 2 ? await snapTrailToRoads(cleaned) : [];
        return {
            vehicleId,
            plateNumber: vehicle.plateNumber,
            date: this.formatDay(start),
            distanceM: Math.round(distanceM),
            distanceKm: Math.round((distanceM / 1000) * 100) / 100,
            pointCount: points.length,
            avgSpeedKmh: avgSpeedMs != null ? Math.round(avgSpeedMs * 3.6 * 10) / 10 : null,
            maxSpeedKmh: maxSpeedMs != null ? Math.round(maxSpeedMs * 3.6 * 10) / 10 : null,
            trackingSource: vehicle.gpsDevice.provider ?? 'hardware',
            trail: snapped.length >= 2
                ? snapped.map((p, i) => ({
                    lat: p.lat,
                    lng: p.lng,
                    speed: points[Math.min(i, points.length - 1)]?.speed ?? null,
                    recordedAt: points[Math.min(i, points.length - 1)]?.recordedAt.toISOString() ?? start.toISOString(),
                }))
                : [],
        };
    }
    async getAlerts(organizationId: string, resolved = false, user?: JwtPayload, requestedBranchId?: string, filters?: {
        from?: string;
        to?: string;
        alertType?: GpsAlertType;
        vehicleId?: string;
    }) {
        const deviceWhere: {
            organizationId: string;
            vehicle?: {
                assignedInstructorId?: string;
                id?: string;
                branchId?: string;
                OR?: Array<{
                    branchId: string | null;
                }>;
            };
        } = { organizationId };
        if (user?.role === UserRole.INSTRUCTOR) {
            deviceWhere.vehicle = { assignedInstructorId: user.sub };
        }
        else {
            const branchId = user
                ? await this.branchScope.resolveListBranchIdForOrg(organizationId, user, requestedBranchId)
                : undefined;
            if (branchId || filters?.vehicleId) {
                deviceWhere.vehicle = {
                    ...(branchId ? this.branchScope.listBranchWhere(branchId) : {}),
                    ...(filters?.vehicleId ? { id: filters.vehicleId } : {}),
                };
            }
        }
        return this.prisma.gpsAlert.findMany({
            where: {
                device: deviceWhere,
                resolved,
                ...(filters?.alertType ? { alertType: filters.alertType } : {}),
                ...(filters?.from || filters?.to
                    ? {
                        createdAt: {
                            ...(filters.from ? { gte: new Date(filters.from) } : {}),
                            ...(filters.to ? { lte: new Date(filters.to) } : {}),
                        },
                    }
                    : {}),
            },
            include: {
                device: { include: { vehicle: { select: { id: true, plateNumber: true, brand: true, model: true } } } },
                schedule: { select: { id: true, title: true, startAt: true } },
            },
            orderBy: { createdAt: 'desc' },
            take: 100,
        });
    }
    async resolveAlert(organizationId: string, id: string) {
        const alert = await this.prisma.gpsAlert.findFirst({
            where: { id, device: { organizationId } },
        });
        if (!alert)
            throw new NotFoundException('Ogohlantirish topilmadi');
        return this.prisma.gpsAlert.update({
            where: { id },
            data: { resolved: true },
        });
    }
    private async createAlert(deviceId: string, alertType: GpsAlertType, message: string, lat?: number, lng?: number, scheduleId?: string, vehicleId?: string, userId?: string | null) {
        const recent = await this.prisma.gpsAlert.findFirst({
            where: {
                deviceId,
                alertType,
                resolved: false,
                createdAt: { gte: new Date(Date.now() - 30 * 60 * 1000) },
            },
        });
        const alert = recent ??
            (await this.prisma.gpsAlert.create({
                data: { deviceId, alertType, message, lat, lng, scheduleId, vehicleId, userId },
            }));
        if (recent)
            return alert;
        try {
            const device = await this.prisma.gpsDevice.findUnique({
                where: { id: deviceId },
                select: {
                    organizationId: true,
                    vehicle: {
                        select: {
                            branchId: true,
                            plateNumber: true,
                            assignedInstructorId: true,
                        },
                    },
                },
            });
            if (device) {
                const plate = device.vehicle?.plateNumber
                    ? `${device.vehicle.plateNumber}: `
                    : '';
                await this.inAppNotifications.notifyGpsAlert({
                    organizationId: device.organizationId,
                    gpsAlertId: alert.id,
                    alertType,
                    message: `${plate}${message}`,
                    vehicleId: vehicleId ?? null,
                    branchId: device.vehicle?.branchId ?? null,
                    lat: lat ?? null,
                    lng: lng ?? null,
                    targetUserIds: [
                        userId,
                        device.vehicle?.assignedInstructorId,
                    ],
                });
            }
        }
        catch {
        }
        return alert;
    }
    private async recordOffRouteEvent(params: {
        organizationId: string;
        deviceId: string;
        vehicleId: string;
        userId: string | null;
        scheduleId?: string;
        lat: number;
        lng: number;
        routeName: string;
        deviationM: number;
    }) {
        const message = params.routeName === 'yo‘l tarmog‘i'
            ? `Avtomobil yo‘lidan ${params.deviationM} m uzoqlikda`
            : `${params.routeName} marshrutidan ${params.deviationM} m uzoqlikda`;
        await this.createAlert(params.deviceId, GpsAlertType.OFF_ROUTE, message, params.lat, params.lng, params.scheduleId, params.vehicleId, params.userId);
        const recentEvent = await this.prisma.vehicleEvent.findFirst({
            where: {
                vehicleId: params.vehicleId,
                eventType: VehicleEventType.OFF_ROUTE,
                createdAt: { gte: new Date(Date.now() - 30 * 60 * 1000) },
            },
        });
        if (recentEvent)
            return;
        return this.prisma.vehicleEvent.create({
            data: {
                organizationId: params.organizationId,
                vehicleId: params.vehicleId,
                userId: params.userId,
                eventType: VehicleEventType.OFF_ROUTE,
                message,
                lat: params.lat,
                lng: params.lng,
                metadata: { deviationM: params.deviationM, routeName: params.routeName },
            },
        }).then(async (ev) => {
            if (params.userId) {
                await this.bumpDailyCounter(params.userId, params.organizationId, 'offRouteCount');
            }
            return ev;
        });
    }
    private async checkFuelLocationVisit(device: {
        id: string;
        organizationId: string;
        vehicleId: string;
        lastInsideFuelLocationId: string | null;
    }, lat: number, lng: number, userId: string | null) {
        const fuelLocations = await this.prisma.fuelLocation.findMany({
            where: { organizationId: device.organizationId, isActive: true },
        });
        let insideId: string | null = null;
        for (const loc of fuelLocations) {
            const dist = distanceMeters(lat, lng, loc.lat, loc.lng);
            if (dist <= loc.radiusMeters) {
                insideId = loc.id;
                break;
            }
        }
        if (insideId && insideId !== device.lastInsideFuelLocationId) {
            const loc = fuelLocations.find((l) => l.id === insideId)!;
            const fuelMsg = `Yoqilg'i quyish joyi: ${loc.name}`;
            await this.prisma.vehicleEvent.create({
                data: {
                    organizationId: device.organizationId,
                    vehicleId: device.vehicleId,
                    userId,
                    eventType: VehicleEventType.FUEL_VISIT,
                    message: fuelMsg,
                    lat,
                    lng,
                    fuelLocationId: loc.id,
                    metadata: { locationName: loc.name },
                },
            });
            await this.createAlert(device.id, GpsAlertType.FUEL_VISIT, fuelMsg, lat, lng, undefined, device.vehicleId, userId);
            if (userId) {
                await this.bumpDailyCounter(userId, device.organizationId, 'fuelVisitCount');
            }
            void this.vehiclesService.resetFuelRefillCycle(device.vehicleId).catch(() => undefined);
        }
        if (insideId !== device.lastInsideFuelLocationId) {
            await this.prisma.gpsDevice.update({
                where: { id: device.id },
                data: { lastInsideFuelLocationId: insideId },
            });
        }
    }

    private parsePracticePolygon(raw: unknown): LatLngPoint[] {
        if (!Array.isArray(raw))
            return [];
        return raw
            .filter((p): p is LatLngPoint => p != null && typeof p === 'object' && typeof (p as LatLngPoint).lat === 'number' && typeof (p as LatLngPoint).lng === 'number')
            .map((p) => ({ lat: p.lat, lng: p.lng }));
    }

    private async trackPracticalLesson(params: {
        device: {
            id: string;
            organizationId: string;
            vehicleId: string;
            lastInsidePracticeAreaId: string | null;
        };
        scheduleId: string;
        instructorId: string | null;
        lat: number;
        lng: number;
        prevLat: number | null;
        prevLng: number | null;
    }) {
        const segmentM = params.prevLat != null && params.prevLng != null
            ? distanceMeters(params.prevLat, params.prevLng, params.lat, params.lng)
            : 0;
        const moveM = segmentM >= 2 && segmentM < 2000 ? segmentM : 0;

        if (moveM > 0) {
            await this.prisma.practicalLessonMetric.upsert({
                where: { scheduleId: params.scheduleId },
                create: {
                    organizationId: params.device.organizationId,
                    scheduleId: params.scheduleId,
                    vehicleId: params.device.vehicleId,
                    instructorId: params.instructorId,
                    totalDistanceM: moveM,
                },
                update: {
                    vehicleId: params.device.vehicleId,
                    instructorId: params.instructorId ?? undefined,
                    totalDistanceM: { increment: moveM },
                },
            });
        }
        else {
            await this.prisma.practicalLessonMetric.upsert({
                where: { scheduleId: params.scheduleId },
                create: {
                    organizationId: params.device.organizationId,
                    scheduleId: params.scheduleId,
                    vehicleId: params.device.vehicleId,
                    instructorId: params.instructorId,
                    totalDistanceM: 0,
                },
                update: {
                    vehicleId: params.device.vehicleId,
                    instructorId: params.instructorId ?? undefined,
                },
            });
        }

        const areas = await this.prisma.practiceArea.findMany({
            where: { organizationId: params.device.organizationId, isActive: true },
        });
        let insideId: string | null = null;
        let insideName: string | null = null;
        for (const area of areas) {
            const ring = this.parsePracticePolygon(area.polygon);
            if (ring.length >= 3 && pointInPolygon(params.lat, params.lng, ring)) {
                insideId = area.id;
                insideName = area.name;
                break;
            }
        }

        const prevInside = params.device.lastInsidePracticeAreaId;
        const now = new Date();

        if (insideId && insideId !== prevInside) {
            await this.prisma.practicalVisit.upsert({
                where: {
                    scheduleId_practiceAreaId: {
                        scheduleId: params.scheduleId,
                        practiceAreaId: insideId,
                    },
                },
                create: {
                    organizationId: params.device.organizationId,
                    scheduleId: params.scheduleId,
                    practiceAreaId: insideId,
                    vehicleId: params.device.vehicleId,
                    instructorId: params.instructorId,
                    enteredAt: now,
                    exitedAt: null,
                    dwellSeconds: 0,
                    inAreaDistanceM: 0,
                },
                update: {
                    vehicleId: params.device.vehicleId,
                    instructorId: params.instructorId ?? undefined,
                    enteredAt: now,
                    exitedAt: null,
                },
            });
            const msg = `Mashq poligoni: ${insideName ?? 'poligon'}`;
            await this.createAlert(
                params.device.id,
                GpsAlertType.PRACTICE_AREA_ENTER,
                msg,
                params.lat,
                params.lng,
                params.scheduleId,
                params.device.vehicleId,
                params.instructorId,
            );
        }

        if (prevInside && prevInside !== insideId) {
            const visit = await this.prisma.practicalVisit.findUnique({
                where: {
                    scheduleId_practiceAreaId: {
                        scheduleId: params.scheduleId,
                        practiceAreaId: prevInside,
                    },
                },
            });
            if (visit?.enteredAt && !visit.exitedAt) {
                const dwellSeconds = Math.max(0, Math.round((now.getTime() - visit.enteredAt.getTime()) / 1000));
                await this.prisma.practicalVisit.update({
                    where: { id: visit.id },
                    data: { exitedAt: now, dwellSeconds },
                });
            }
            const left = areas.find((a) => a.id === prevInside);
            await this.createAlert(
                params.device.id,
                GpsAlertType.GEOFENCE_EXIT,
                `Poligondan chiqildi: ${left?.name ?? 'poligon'}`,
                params.lat,
                params.lng,
                params.scheduleId,
                params.device.vehicleId,
                params.instructorId,
            );
        }

        if (insideId && moveM > 0) {
            await this.prisma.practicalVisit.upsert({
                where: {
                    scheduleId_practiceAreaId: {
                        scheduleId: params.scheduleId,
                        practiceAreaId: insideId,
                    },
                },
                create: {
                    organizationId: params.device.organizationId,
                    scheduleId: params.scheduleId,
                    practiceAreaId: insideId,
                    vehicleId: params.device.vehicleId,
                    instructorId: params.instructorId,
                    enteredAt: now,
                    inAreaDistanceM: moveM,
                },
                update: {
                    inAreaDistanceM: { increment: moveM },
                    vehicleId: params.device.vehicleId,
                },
            });
            if (prevInside === insideId) {
                const visit = await this.prisma.practicalVisit.findUnique({
                    where: {
                        scheduleId_practiceAreaId: {
                            scheduleId: params.scheduleId,
                            practiceAreaId: insideId,
                        },
                    },
                });
                if (visit?.enteredAt && !visit.exitedAt) {
                    const dwellSeconds = Math.max(0, Math.round((now.getTime() - visit.enteredAt.getTime()) / 1000));
                    await this.prisma.practicalVisit.update({
                        where: { id: visit.id },
                        data: { dwellSeconds },
                    });
                }
            }
        }

        if (insideId !== prevInside) {
            await this.prisma.gpsDevice.update({
                where: { id: params.device.id },
                data: { lastInsidePracticeAreaId: insideId },
            });
        }
    }

    private assertValidPolygon(polygon: LatLngPoint[]) {
        if (!Array.isArray(polygon) || polygon.length < 3)
            throw new BadRequestException('Poligon kamida 3 ta nuqtadan iborat bo\'lishi kerak');
        return polygon.map((p) => ({ lat: Number(p.lat), lng: Number(p.lng) }));
    }

    async listPracticeAreas(organizationId: string, user?: JwtPayload, branchId?: string) {
        const scopedBranchId = user
            ? await this.branchScope.resolveListBranchIdForOrg(organizationId, user, branchId)
            : branchId;
        return this.prisma.practiceArea.findMany({
            where: {
                organizationId,
                ...(scopedBranchId ? { OR: [{ branchId: scopedBranchId }, { branchId: null }] } : {}),
            },
            orderBy: { name: 'asc' },
        });
    }

    async createPracticeArea(organizationId: string, dto: CreatePracticeAreaDto) {
        const polygon = this.assertValidPolygon(dto.polygon);
        return this.prisma.practiceArea.create({
            data: {
                organizationId,
                name: dto.name.trim(),
                polygon,
                branchId: dto.branchId,
            },
        });
    }

    async updatePracticeArea(organizationId: string, id: string, dto: UpdatePracticeAreaDto) {
        const existing = await this.prisma.practiceArea.findFirst({ where: { id, organizationId } });
        if (!existing)
            throw new NotFoundException('Mashq poligoni topilmadi');
        const data: Prisma.PracticeAreaUpdateInput = {};
        if (dto.name != null)
            data.name = dto.name.trim();
        if (dto.polygon)
            data.polygon = this.assertValidPolygon(dto.polygon);
        if (dto.isActive != null)
            data.isActive = dto.isActive;
        if (dto.branchId !== undefined)
            data.branchId = dto.branchId;
        return this.prisma.practiceArea.update({ where: { id }, data });
    }

    async deletePracticeArea(organizationId: string, id: string) {
        const existing = await this.prisma.practiceArea.findFirst({ where: { id, organizationId } });
        if (!existing)
            throw new NotFoundException('Mashq poligoni topilmadi');
        await this.prisma.practiceArea.delete({ where: { id } });
        return { deleted: true };
    }

    async suggestApproachesToPracticeArea(
        organizationId: string,
        practiceAreaId: string,
        opts?: { vehicleId?: string; startLat?: number; startLng?: number },
    ) {
        const area = await this.prisma.practiceArea.findFirst({
            where: { id: practiceAreaId, organizationId, isActive: true },
        });
        if (!area)
            throw new NotFoundException('Mashq poligoni topilmadi');
        const ring = area.polygon as unknown as LatLngPoint[];
        const destination = polygonCentroid(ring);
        if (!destination)
            throw new BadRequestException('Poligon nuqtalari noto‘g‘ri');

        const start = await this.resolveApproachStart(organizationId, opts, destination);
        const existingRoutes = await this.prisma.trainingRoute.findMany({
            where: {
                organizationId,
                isActive: true,
                OR: [
                    { practiceAreaId },
                    { name: { contains: area.name, mode: 'insensitive' } },
                ],
            },
            orderBy: { createdAt: 'desc' },
            take: 12,
            select: { id: true, name: true, waypoints: true, practiceAreaId: true },
        });

        const nearExisting = existingRoutes
            .map((route) => {
                const waypoints = route.waypoints as unknown as LatLngPoint[];
                if (!waypoints?.length)
                    return null;
                const end = waypoints[waypoints.length - 1];
                const endDist = distanceMeters(end.lat, end.lng, destination.lat, destination.lng);
                if (endDist > 450 && route.practiceAreaId !== practiceAreaId)
                    return null;
                return {
                    key: `route:${route.id}`,
                    routeId: route.id,
                    label: route.name,
                    distanceM: null as number | null,
                    durationSec: null as number | null,
                    waypoints: [waypoints[0], end],
                    geometry: waypoints,
                    source: 'existing' as const,
                };
            })
            .filter(Boolean);

        const approaches: Array<{
            key: string;
            routeId?: string;
            label: string;
            distanceM: number | null;
            durationSec: number | null;
            waypoints: LatLngPoint[];
            geometry: LatLngPoint[];
            source: 'existing' | 'osrm' | 'via';
        }> = [...(nearExisting as NonNullable<typeof nearExisting[number]>[])];

        try {
            const alts = await fetchDrivingRouteAlternatives([start.point, destination], 3);
            alts.forEach((alt, index) => {
                approaches.push({
                    key: `osrm-${index}`,
                    label: index === 0 ? 'Asosiy yo‘l' : `Muqobil ${index}`,
                    distanceM: alt.distanceM,
                    durationSec: alt.durationSec,
                    waypoints: [start.point, destination],
                    geometry: alt.geometry,
                    source: 'osrm',
                });
            });
        }
        catch {
            // OSRM unavailable — still offer via-point variants below
        }

        const bearingOffsets: Array<{ label: string; dLat: number; dLng: number }> = [
            { label: 'Shimoliy yo‘lak orqali', dLat: 0.012, dLng: 0 },
            { label: 'Janubiy yo‘lak orqali', dLat: -0.012, dLng: 0 },
            { label: 'Sharqiy yo‘lak orqali', dLat: 0, dLng: 0.014 },
            { label: 'G‘arbiy yo‘lak orqali', dLat: 0, dLng: -0.014 },
        ];
        for (const [index, offset] of bearingOffsets.entries()) {
            const via = {
                lat: (start.point.lat + destination.lat) / 2 + offset.dLat,
                lng: (start.point.lng + destination.lng) / 2 + offset.dLng,
            };
            try {
                const [alt] = await fetchDrivingRouteAlternatives([start.point, via, destination], 1);
                if (!alt?.geometry?.length)
                    continue;
                const alreadySimilar = approaches.some((a) => {
                    if (!a.distanceM || !alt.distanceM)
                        return false;
                    return Math.abs(a.distanceM - alt.distanceM) < 120;
                });
                if (alreadySimilar)
                    continue;
                approaches.push({
                    key: `via-${index}`,
                    label: offset.label,
                    distanceM: alt.distanceM,
                    durationSec: alt.durationSec,
                    waypoints: [start.point, via, destination],
                    geometry: alt.geometry,
                    source: 'via',
                });
            }
            catch {
                // skip failed via
            }
        }

        if (!approaches.length) {
            approaches.push({
                key: 'direct',
                label: 'To‘g‘ri yondashuv',
                distanceM: Math.round(distanceMeters(start.point.lat, start.point.lng, destination.lat, destination.lng)),
                durationSec: null,
                waypoints: [start.point, destination],
                geometry: [start.point, destination],
                source: 'via',
            });
        }

        return {
            practiceArea: { id: area.id, name: area.name },
            destination,
            start,
            approaches,
        };
    }

    async materializeApproachRoute(
        organizationId: string,
        dto: {
            practiceAreaId: string;
            label: string;
            waypoints: LatLngPoint[];
            geofenceRadius?: number;
        },
    ) {
        const area = await this.prisma.practiceArea.findFirst({
            where: { id: dto.practiceAreaId, organizationId, isActive: true },
            select: { id: true, name: true },
        });
        if (!area)
            throw new NotFoundException('Mashq poligoni topilmadi');
        if (!dto.waypoints || dto.waypoints.length < 2)
            throw new BadRequestException('Yo‘nalishda kamida 2 nuqta kerak');
        const name = dto.label?.trim()
            ? `${dto.label.trim()} → ${area.name}`
            : `→ ${area.name}`;
        return this.prisma.trainingRoute.create({
            data: {
                organizationId,
                name: name.slice(0, 120),
                description: `Poligon yondashuvi: ${area.name}`,
                waypoints: dto.waypoints as unknown as object,
                geofenceRadius: dto.geofenceRadius ?? 500,
                practiceAreaId: area.id,
            },
        });
    }

    private async resolveApproachStart(
        organizationId: string,
        opts: { vehicleId?: string; startLat?: number; startLng?: number } | undefined,
        destination: LatLngPoint,
    ): Promise<{ point: LatLngPoint; source: string }> {
        if (opts?.startLat != null && opts?.startLng != null) {
            return { point: { lat: opts.startLat, lng: opts.startLng }, source: 'manual' };
        }
        if (opts?.vehicleId) {
            const vehicle = await this.prisma.vehicle.findFirst({
                where: { id: opts.vehicleId, organizationId },
                include: {
                    gpsDevice: { select: { lastLat: true, lastLng: true } },
                    defaultRoute: { select: { waypoints: true } },
                },
            });
            if (vehicle?.gpsDevice?.lastLat != null && vehicle.gpsDevice.lastLng != null) {
                return {
                    point: { lat: vehicle.gpsDevice.lastLat, lng: vehicle.gpsDevice.lastLng },
                    source: 'vehicle_gps',
                };
            }
            const wp = vehicle?.defaultRoute?.waypoints as unknown as LatLngPoint[] | undefined;
            if (wp?.length) {
                return { point: wp[0], source: 'vehicle_route' };
            }
        }
        const office = await this.prisma.staffWorkSchedule.findFirst({
            where: { organizationId, isActive: true },
            select: { locationLat: true, locationLng: true },
        });
        if (office) {
            return {
                point: { lat: office.locationLat, lng: office.locationLng },
                source: 'office',
            };
        }
        const anyRoute = await this.prisma.trainingRoute.findFirst({
            where: { organizationId, isActive: true },
            orderBy: { createdAt: 'desc' },
            select: { waypoints: true },
        });
        const wp = anyRoute?.waypoints as unknown as LatLngPoint[] | undefined;
        if (wp?.length) {
            return { point: wp[0], source: 'org_route' };
        }
        return {
            point: {
                lat: destination.lat + 0.015,
                lng: destination.lng,
            },
            source: 'fallback',
        };
    }

    async getPracticalTrackingSummary(scheduleIds: string[]) {
        const ids = [...new Set(scheduleIds.filter(Boolean))];
        if (!ids.length) {
            return new Map<string, {
                scheduleId: string;
                reached: boolean;
                enteredAt: string | null;
                exitedAt: string | null;
                dwellSeconds: number;
                dwellMinutes: number;
                totalKm: number;
                inAreaKm: number;
                areaName: string | null;
                practiceAreaId: string | null;
                insideNow: boolean;
            }>();
        }
        const [metrics, visits] = await Promise.all([
            this.prisma.practicalLessonMetric.findMany({
                where: { scheduleId: { in: ids } },
            }),
            this.prisma.practicalVisit.findMany({
                where: { scheduleId: { in: ids } },
                include: { practiceArea: { select: { id: true, name: true } } },
                orderBy: { enteredAt: 'asc' },
            }),
        ]);
        const metricBySchedule = new Map(metrics.map((m) => [m.scheduleId, m]));
        const visitsBySchedule = new Map<string, typeof visits>();
        for (const v of visits) {
            const list = visitsBySchedule.get(v.scheduleId) ?? [];
            list.push(v);
            visitsBySchedule.set(v.scheduleId, list);
        }
        const out = new Map<string, {
            scheduleId: string;
            reached: boolean;
            enteredAt: string | null;
            exitedAt: string | null;
            dwellSeconds: number;
            dwellMinutes: number;
            totalKm: number;
            inAreaKm: number;
            areaName: string | null;
            practiceAreaId: string | null;
            insideNow: boolean;
        }>();
        for (const scheduleId of ids) {
            const metric = metricBySchedule.get(scheduleId);
            const list = visitsBySchedule.get(scheduleId) ?? [];
            const primary = list
                .slice()
                .sort((a, b) => (b.dwellSeconds - a.dwellSeconds) || ((a.enteredAt?.getTime() ?? 0) - (b.enteredAt?.getTime() ?? 0)))[0] ?? null;
            const dwellSeconds = primary?.dwellSeconds ?? 0;
            out.set(scheduleId, {
                scheduleId,
                reached: !!primary?.enteredAt,
                enteredAt: primary?.enteredAt?.toISOString() ?? null,
                exitedAt: primary?.exitedAt?.toISOString() ?? null,
                dwellSeconds,
                dwellMinutes: Math.round(dwellSeconds / 60),
                totalKm: Math.round(((metric?.totalDistanceM ?? 0) / 1000) * 100) / 100,
                inAreaKm: Math.round(((primary?.inAreaDistanceM ?? 0) / 1000) * 100) / 100,
                areaName: primary?.practiceArea?.name ?? null,
                practiceAreaId: primary?.practiceAreaId ?? null,
                insideNow: !!(primary?.enteredAt && !primary?.exitedAt),
            });
        }
        return out;
    }

    async listFuelLocations(organizationId: string, user?: JwtPayload, branchId?: string) {
        const scopedBranchId = user
            ? await this.branchScope.resolveListBranchIdForOrg(organizationId, user, branchId)
            : branchId;
        const locations = await this.prisma.fuelLocation.findMany({
            where: {
                organizationId,
                ...(scopedBranchId ? { OR: [{ branchId: scopedBranchId }, { branchId: null }] } : {}),
            },
            orderBy: { name: 'asc' },
        });
        if (!locations.length) {
            return [];
        }
        const day = this.dayStart();
        const dayEnd = new Date(day);
        dayEnd.setHours(23, 59, 59, 999);
        const counts = await this.prisma.vehicleEvent.groupBy({
            by: ['fuelLocationId'],
            where: {
                organizationId,
                eventType: VehicleEventType.FUEL_VISIT,
                fuelLocationId: { in: locations.map((l) => l.id) },
                createdAt: { gte: day, lte: dayEnd },
            },
            _count: { _all: true },
        });
        const countMap = new Map(
            counts
                .filter((c) => c.fuelLocationId)
                .map((c) => [c.fuelLocationId as string, c._count._all]),
        );
        return locations.map((l) => ({
            ...l,
            todayVisitCount: countMap.get(l.id) ?? 0,
            todayDate: this.formatDay(day),
        }));
    }

    async getFuelLocationVisits(
        organizationId: string,
        fuelLocationId: string,
        user: JwtPayload,
        date?: string,
    ) {
        const location = await this.prisma.fuelLocation.findFirst({
            where: { id: fuelLocationId, organizationId },
        });
        if (!location) {
            throw new NotFoundException('Yoqilg‘i quyish joyi topilmadi');
        }
        if (location.branchId) {
            this.branchScope.assertBranchAccess(user, location.branchId);
        }
        const day = this.parseDay(date);
        const dayEnd = new Date(day);
        dayEnd.setHours(23, 59, 59, 999);
        const events = await this.prisma.vehicleEvent.findMany({
            where: {
                organizationId,
                fuelLocationId,
                eventType: VehicleEventType.FUEL_VISIT,
                createdAt: { gte: day, lte: dayEnd },
            },
            include: {
                vehicle: {
                    select: {
                        id: true,
                        plateNumber: true,
                        brand: true,
                        model: true,
                    },
                },
                user: {
                    select: { id: true, firstName: true, lastName: true },
                },
            },
            orderBy: { createdAt: 'desc' },
            take: 500,
        });
        type VehAgg = {
            vehicle: {
                id: string;
                plateNumber: string;
                brand: string | null;
                model: string | null;
            };
            visitCount: number;
            lastEnteredAt: string;
            entries: Array<{
                id: string;
                enteredAt: string;
                instructor: { id: string; firstName: string; lastName: string } | null;
            }>;
        };
        const byVehicle = new Map<string, VehAgg>();
        for (const ev of events) {
            const key = ev.vehicleId;
            let agg = byVehicle.get(key);
            if (!agg) {
                agg = {
                    vehicle: ev.vehicle,
                    visitCount: 0,
                    lastEnteredAt: ev.createdAt.toISOString(),
                    entries: [],
                };
                byVehicle.set(key, agg);
            }
            agg.visitCount += 1;
            agg.entries.push({
                id: ev.id,
                enteredAt: ev.createdAt.toISOString(),
                instructor: ev.user,
            });
            if (ev.createdAt.toISOString() > agg.lastEnteredAt) {
                agg.lastEnteredAt = ev.createdAt.toISOString();
            }
        }
        const vehicles = [...byVehicle.values()].sort(
            (a, b) => b.visitCount - a.visitCount || b.lastEnteredAt.localeCompare(a.lastEnteredAt),
        );
        return {
            date: this.formatDay(day),
            location: {
                id: location.id,
                name: location.name,
                address: location.address,
                radiusMeters: location.radiusMeters,
            },
            totalVisits: events.length,
            uniqueVehicles: vehicles.length,
            vehicles,
            visits: events.map((ev) => ({
                id: ev.id,
                enteredAt: ev.createdAt.toISOString(),
                vehicle: ev.vehicle,
                instructor: ev.user,
                lat: ev.lat,
                lng: ev.lng,
            })),
        };
    }

    async createFuelLocation(organizationId: string, dto: CreateFuelLocationDto) {
        return this.prisma.fuelLocation.create({
            data: {
                organizationId,
                name: dto.name,
                address: dto.address,
                lat: dto.lat,
                lng: dto.lng,
                radiusMeters: dto.radiusMeters ?? 100,
                branchId: dto.branchId,
            },
        });
    }
    async updateFuelLocation(organizationId: string, id: string, dto: UpdateFuelLocationDto) {
        const existing = await this.prisma.fuelLocation.findFirst({ where: { id, organizationId } });
        if (!existing)
            throw new NotFoundException('Yoqilg\'i joyi topilmadi');
        return this.prisma.fuelLocation.update({ where: { id }, data: dto });
    }
    async deleteFuelLocation(organizationId: string, id: string) {
        const existing = await this.prisma.fuelLocation.findFirst({ where: { id, organizationId } });
        if (!existing)
            throw new NotFoundException('Yoqilg\'i joyi topilmadi');
        await this.prisma.fuelLocation.delete({ where: { id } });
        return { deleted: true };
    }

    async getVehicleHistory(organizationId: string, vehicleId: string, user: JwtPayload, filters: {
        from?: string;
        to?: string;
        eventType?: VehicleEventType;
    }) {
        const vehicle = await this.prisma.vehicle.findFirst({
            where: { id: vehicleId, organizationId },
            select: {
                id: true,
                plateNumber: true,
                brand: true,
                model: true,
                branchId: true,
                assignedInstructor: { select: { id: true, firstName: true, lastName: true } },
                defaultRoute: { select: { id: true, name: true } },
            },
        });
        if (!vehicle)
            throw new NotFoundException('Avtomobil topilmadi');
        this.branchScope.assertBranchAccess(user, vehicle.branchId);
        if (user.role === UserRole.INSTRUCTOR && vehicle.assignedInstructor?.id !== user.sub) {
            throw new BadRequestException('Bu avtomobil tarixi ko\'rish uchun ruxsat yo\'q');
        }
        const events = await this.prisma.vehicleEvent.findMany({
            where: {
                organizationId,
                vehicleId,
                ...(filters.eventType ? { eventType: filters.eventType } : {}),
                ...(filters.from || filters.to
                    ? {
                        createdAt: {
                            ...(filters.from ? { gte: new Date(filters.from) } : {}),
                            ...(filters.to ? { lte: new Date(`${filters.to}T23:59:59`) } : {}),
                        },
                    }
                    : {}),
            },
            include: {
                user: { select: { id: true, firstName: true, lastName: true } },
                fuelLocation: { select: { id: true, name: true } },
            },
            orderBy: { createdAt: 'desc' },
            take: 200,
        });
        return { vehicle, events, total: events.length };
    }
    async getStaffFleetEvents(organizationId: string, userId: string, user: JwtPayload, filters: {
        from?: string;
        to?: string;
        eventType?: VehicleEventType;
    }) {
        const staff = await this.prisma.user.findFirst({
            where: { id: userId, organizationId, isActive: true },
            select: { id: true, firstName: true, lastName: true, branchId: true },
        });
        if (!staff)
            throw new NotFoundException('Hodim topilmadi');
        this.branchScope.assertBranchAccess(user, staff.branchId);
        const events = await this.prisma.vehicleEvent.findMany({
            where: {
                organizationId,
                userId,
                ...(filters.eventType ? { eventType: filters.eventType } : {}),
                ...(filters.from || filters.to
                    ? {
                        createdAt: {
                            ...(filters.from ? { gte: new Date(filters.from) } : {}),
                            ...(filters.to ? { lte: new Date(`${filters.to}T23:59:59`) } : {}),
                        },
                    }
                    : {}),
            },
            include: {
                vehicle: { select: { id: true, plateNumber: true, brand: true, model: true } },
                fuelLocation: { select: { id: true, name: true } },
            },
            orderBy: { createdAt: 'desc' },
            take: 200,
        });
        return { staff, events, total: events.length };
    }
    private dayStart(d = new Date()) {
        const start = new Date(d.getFullYear(), d.getMonth(), d.getDate());
        return start;
    }
    private parseDay(dateStr?: string) {
        if (!dateStr)
            return this.dayStart();
        const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
        if (m) {
            return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
        }
        const parsed = new Date(dateStr);
        if (Number.isNaN(parsed.getTime()))
            throw new BadRequestException('Sana noto\'g\'ri');
        return this.dayStart(parsed);
    }
    private formatDay(d: Date) {
        const y = d.getFullYear();
        const mo = String(d.getMonth() + 1).padStart(2, '0');
        const day = String(d.getDate()).padStart(2, '0');
        return `${y}-${mo}-${day}`;
    }
    async getOrCreateMonitoringSettings(organizationId: string, userId: string) {
        const existing = await this.prisma.staffMonitoringSettings.findUnique({
            where: { userId },
        });
        if (existing)
            return existing;
        return this.prisma.staffMonitoringSettings.create({
            data: {
                userId,
                organizationId,
                enabled: true,
                inVehicleSpeedKmh: 10,
                speedLimitKmh: 80,
            },
        });
    }
    async getStaffMonitoringSettings(organizationId: string, userId: string, user?: JwtPayload) {
        const staff = await this.prisma.user.findFirst({
            where: { id: userId, organizationId },
            select: { id: true, firstName: true, lastName: true, role: true, branchId: true },
        });
        if (!staff)
            throw new NotFoundException('Hodim topilmadi');
        if (user)
            this.branchScope.assertBranchAccess(user, staff.branchId);
        const settings = await this.getOrCreateMonitoringSettings(organizationId, userId);
        return { staff, settings };
    }
    async updateStaffMonitoringSettings(organizationId: string, userId: string, dto: UpdateStaffMonitoringSettingsDto, user?: JwtPayload) {
        const staff = await this.prisma.user.findFirst({
            where: { id: userId, organizationId },
            select: { id: true, branchId: true },
        });
        if (!staff)
            throw new NotFoundException('Hodim topilmadi');
        if (user)
            this.branchScope.assertBranchAccess(user, staff.branchId);
        return this.prisma.staffMonitoringSettings.upsert({
            where: { userId },
            create: {
                userId,
                organizationId,
                enabled: dto.enabled ?? true,
                inVehicleSpeedKmh: dto.inVehicleSpeedKmh ?? 10,
                speedLimitKmh: dto.speedLimitKmh ?? 80,
                trackDuringWorkHoursOnly: dto.trackDuringWorkHoursOnly ?? false,
                notifyOnSpeeding: dto.notifyOnSpeeding ?? true,
                notifyOnFuelVisit: dto.notifyOnFuelVisit ?? true,
                notifyOnOffRoute: dto.notifyOnOffRoute ?? true,
            },
            update: {
                ...(dto.enabled != null ? { enabled: dto.enabled } : {}),
                ...(dto.inVehicleSpeedKmh != null ? { inVehicleSpeedKmh: dto.inVehicleSpeedKmh } : {}),
                ...(dto.speedLimitKmh != null ? { speedLimitKmh: dto.speedLimitKmh } : {}),
                ...(dto.trackDuringWorkHoursOnly != null
                    ? { trackDuringWorkHoursOnly: dto.trackDuringWorkHoursOnly }
                    : {}),
                ...(dto.notifyOnSpeeding != null ? { notifyOnSpeeding: dto.notifyOnSpeeding } : {}),
                ...(dto.notifyOnFuelVisit != null ? { notifyOnFuelVisit: dto.notifyOnFuelVisit } : {}),
                ...(dto.notifyOnOffRoute != null ? { notifyOnOffRoute: dto.notifyOnOffRoute } : {}),
            },
        });
    }
    async getStaffGpsWindow(organizationId: string, userId: string, at = new Date()) {
        const parts = tashkentParts(at);
        const mins = parts.hour * 60 + parts.minute;
        const graceBefore = 15;
        const graceAfter = 30;
        const [schedules, lesson, anyScheduleCount] = await Promise.all([
            this.prisma.staffWorkSchedule.findMany({
                where: { organizationId, userId, isActive: true, dayOfWeek: parts.dayOfWeek },
                select: { startTime: true, endTime: true },
            }),
            this.prisma.lessonBooking.findFirst({
                where: {
                    organizationId,
                    instructorId: userId,
                    status: { in: ['CONFIRMED', 'PENDING'] },
                    startAt: { lte: new Date(at.getTime() + 30 * 60 * 1000) },
                    endAt: { gte: at },
                },
                select: { startAt: true, endAt: true },
                orderBy: { startAt: 'asc' },
            }),
            this.prisma.staffWorkSchedule.count({
                where: { organizationId, userId, isActive: true },
            }),
        ]);
        if (lesson) {
            return {
                trackingRequired: true,
                reason: 'lesson' as const,
                until: lesson.endAt.toISOString(),
                nextStart: null as string | null,
            };
        }
        if (!anyScheduleCount) {
            const inDefault = mins >= 7 * 60 && mins <= 20 * 60;
            const until = tashkentDateTime(parts.year, parts.month, parts.day, 20, 0);
            const next = tashkentDateTime(parts.year, parts.month, parts.day, 7, 0);
            if (mins > 20 * 60)
                next.setUTCDate(next.getUTCDate() + 1);
            return {
                trackingRequired: inDefault,
                reason: inDefault ? 'work' as const : 'off' as const,
                until: inDefault ? until.toISOString() : null,
                nextStart: inDefault ? null : next.toISOString(),
            };
        }
        for (const s of schedules) {
            const [sh, sm] = s.startTime.split(':').map(Number);
            const [eh, em] = s.endTime.split(':').map(Number);
            const from = sh * 60 + (sm || 0) - graceBefore;
            const to = eh * 60 + (em || 0) + graceAfter;
            if (mins >= from && mins <= to) {
                const until = tashkentDateTime(parts.year, parts.month, parts.day, eh, em || 0);
                until.setMinutes(until.getMinutes() + graceAfter);
                return {
                    trackingRequired: true,
                    reason: 'work' as const,
                    until: until.toISOString(),
                    nextStart: null as string | null,
                };
            }
        }
        let nextStart: string | null = null;
        const upcoming = schedules
            .map((s) => {
                const [sh, sm] = s.startTime.split(':').map(Number);
                return sh * 60 + (sm || 0) - graceBefore;
            })
            .filter((m) => m > mins)
            .sort((a, b) => a - b)[0];
        if (upcoming != null) {
            const hh = Math.floor(upcoming / 60);
            const mm = upcoming % 60;
            nextStart = tashkentDateTime(parts.year, parts.month, parts.day, hh, mm).toISOString();
        }
        return {
            trackingRequired: false,
            reason: 'off' as const,
            until: null as string | null,
            nextStart,
        };
    }
    async getMapAvatar(organizationId: string, kind: 'staff' | 'student', id: string): Promise<Buffer | null> {
        if (kind === 'staff') {
            const user = await this.prisma.user.findFirst({
                where: { id, organizationId },
                select: { profilePhotoBase64: true },
            });
            return this.decodeProfilePhoto(user?.profilePhotoBase64);
        }
        const student = await this.prisma.student.findFirst({
            where: { id, organizationId },
            select: { user: { select: { profilePhotoBase64: true } } },
        });
        return this.decodeProfilePhoto(student?.user?.profilePhotoBase64);
    }
    private decodeProfilePhoto(raw?: string | null): Buffer | null {
        const value = raw?.trim();
        if (!value)
            return null;
        const comma = value.indexOf(',');
        const b64 = value.startsWith('data:') && comma >= 0 ? value.slice(comma + 1) : value;
        try {
            const buf = Buffer.from(b64, 'base64');
            return buf.length > 40 ? buf : null;
        }
        catch {
            return null;
        }
    }
    private async usersWithPhotos(organizationId: string, userIds: string[]): Promise<Set<string>> {
        const ids = [...new Set(userIds.filter(Boolean))];
        if (!ids.length)
            return new Set();
        const rows = await this.prisma.$queryRaw<Array<{ id: string }>>(
            Prisma.sql`
                SELECT id FROM "User"
                WHERE "organizationId" = ${organizationId}
                  AND id IN (${Prisma.join(ids)})
                  AND "profilePhotoBase64" IS NOT NULL
                  AND length("profilePhotoBase64") > 40
            `,
        );
        return new Set(rows.map((r) => r.id));
    }
    private displayPointOnRoad(lat: number, lng: number): LatLng {
        const cached = this.nearestRoadCache.get(this.nearestKey(lat, lng));
        if (cached && cached.status === 'on') {
            return { lat: cached.lat, lng: cached.lng };
        }
        return { lat, lng };
    }
    private refreshSnappedTrail(deviceId: string): Promise<void> {
        const cached = this.snappedTrailCache.get(deviceId);
        if (cached && cached.points.length >= 2 && Date.now() - cached.at < 8000) {
            return Promise.resolve();
        }
        const existing = this.snapTrailJobs.get(deviceId);
        if (existing)
            return existing;
        const job = this.buildSnappedTrail(deviceId).finally(() => {
            this.snapTrailJobs.delete(deviceId);
        });
        this.snapTrailJobs.set(deviceId, job);
        return job;
    }
    private async buildSnappedTrail(deviceId: string) {
        try {
            const points = await this.prisma.gpsTrackPoint.findMany({
                where: { deviceId },
                orderBy: { recordedAt: 'desc' },
                take: 80,
                select: { lat: true, lng: true },
            });
            const chronological = cleanGpsTrail([...points].reverse());
            if (chronological.length < 2)
                return;
            const trail = await snapTrailToRoads(chronological);
            if (trail.length >= 2) {
                this.snappedTrailCache.set(deviceId, { at: Date.now(), points: trail });
            }
        }
        catch {
        }
    }
    private async appendSnappedSegment(deviceId: string, to: LatLng) {
        const cached = this.snappedTrailCache.get(deviceId);
        if (!cached || cached.points.length < 1)
            return;
        const from = cached.points[cached.points.length - 1];
        if (distanceMeters(from.lat, from.lng, to.lat, to.lng) < 12)
            return;
        try {
            const segment = await snapSegmentToRoad(from, to);
            if (segment.length < 2)
                return;
            const merged = [...cached.points];
            for (const p of segment.slice(1)) {
                const last = merged[merged.length - 1];
                if (last && Math.abs(last.lat - p.lat) < 1e-6 && Math.abs(last.lng - p.lng) < 1e-6)
                    continue;
                merged.push(p);
            }
            this.snappedTrailCache.set(deviceId, {
                at: Date.now(),
                points: merged.slice(-280),
            });
        }
        catch {
        }
    }
    private nearestKey(lat: number, lng: number) {
        return `${lat.toFixed(4)},${lng.toFixed(4)}`;
    }
    private async evaluateRoadAdherence(params: {
        organizationId: string;
        deviceId: string;
        vehicleId: string;
        userId: string | null;
        scheduleId?: string;
        lat: number;
        lng: number;
        speedMs: number;
    }) {
        if (params.speedMs < 1.4)
            return;
        const key = this.nearestKey(params.lat, params.lng);
        let nearest = this.nearestRoadCache.get(key);
        if (!nearest || Date.now() - nearest.at > 60_000) {
            const hit = await isOnDrivingRoad({ lat: params.lat, lng: params.lng }, 100);
            nearest = {
                at: Date.now(),
                lat: hit.snapped?.lat ?? params.lat,
                lng: hit.snapped?.lng ?? params.lng,
                distanceM: hit.distanceM,
                status: hit.status,
            };
            this.nearestRoadCache.set(key, nearest);
            if (this.nearestRoadCache.size > 400) {
                const first = this.nearestRoadCache.keys().next().value;
                if (first)
                    this.nearestRoadCache.delete(first);
            }
        }
        if (nearest.status !== 'off' || nearest.distanceM <= 100) {
            this.offRoadStreak.set(params.deviceId, 0);
            return;
        }
        const n = (this.offRoadStreak.get(params.deviceId) ?? 0) + 1;
        this.offRoadStreak.set(params.deviceId, n);
        if (n < 6)
            return;
        this.offRoadStreak.set(params.deviceId, 0);
        await this.recordOffRouteEvent({
            organizationId: params.organizationId,
            deviceId: params.deviceId,
            vehicleId: params.vehicleId,
            userId: params.userId,
            scheduleId: params.scheduleId,
            lat: params.lat,
            lng: params.lng,
            routeName: 'yo‘l tarmog‘i',
            deviationM: nearest.distanceM,
        });
    }
    private async isWithinWorkHours(organizationId: string, userId: string, at: Date) {
        const window = await this.getStaffGpsWindow(organizationId, userId, at);
        return window.trackingRequired;
    }
    private async bumpDailyCounter(userId: string, organizationId: string, field: 'fuelVisitCount' | 'speedingCount' | 'offRouteCount') {
        const date = this.dayStart();
        await this.prisma.staffDailyActivity.upsert({
            where: { userId_date: { userId, date } },
            create: {
                id: randomUUID(),
                organizationId,
                userId,
                date,
                [field]: 1,
            },
            update: { [field]: { increment: 1 } },
        });
    }
    private async recordStaffMotion(params: {
        organizationId: string;
        userId: string;
        lat: number;
        lng: number;
        speedMs?: number | null;
        vehicleId?: string | null;
        deviceId?: string | null;
        prevLat?: number | null;
        prevLng?: number | null;
        prevSeenAt?: Date | null;
        routeId?: string | null;
        routeName?: string | null;
        onRoute?: boolean | null;
    }) {
        try {
            const settings = await this.getOrCreateMonitoringSettings(params.organizationId, params.userId);
            if (!settings.enabled)
                return;
            const now = new Date();
            if (settings.trackDuringWorkHoursOnly) {
                const ok = await this.isWithinWorkHours(params.organizationId, params.userId, now);
                if (!ok)
                    return;
            }
            let speedMs = params.speedMs ?? null;
            let stepM = 0;
            let dtSec = 0;
            if (params.prevLat != null && params.prevLng != null) {
                stepM = distanceMeters(params.prevLat, params.prevLng, params.lat, params.lng);
                if (params.prevSeenAt) {
                    dtSec = Math.max(0, (now.getTime() - params.prevSeenAt.getTime()) / 1000);
                }
                if ((speedMs == null || speedMs < 0) && dtSec > 0.5 && dtSec < 120 && stepM >= 3) {
                    speedMs = stepM / dtSec;
                }
                if (stepM >= 500)
                    stepM = 0;
            }
            const speedKmh = Math.max(0, (speedMs ?? 0) * 3.6);
            const inVehicle = speedKmh >= settings.inVehicleSpeedKmh;
            const date = this.dayStart(now);
            const existing = await this.prisma.staffDailyActivity.findUnique({
                where: { userId_date: { userId: params.userId, date } },
            });
            const routeIds = new Set<string>(Array.isArray(existing?.routeIds) ? (existing!.routeIds as string[]) : []);
            const routeNames = new Set<string>(Array.isArray(existing?.routeNames) ? (existing!.routeNames as string[]) : []);
            if (params.routeId && params.onRoute) {
                routeIds.add(params.routeId);
                if (params.routeName)
                    routeNames.add(params.routeName);
            }
            const prevCount = existing?.pointCount ?? 0;
            const prevAvg = existing?.avgSpeedKmh ?? 0;
            const newAvg = speedKmh > 0.5
                ? Math.round(((prevAvg * prevCount + speedKmh) / (prevCount + 1)) * 10) / 10
                : existing?.avgSpeedKmh ?? null;
            await this.prisma.staffDailyActivity.upsert({
                where: { userId_date: { userId: params.userId, date } },
                create: {
                    id: randomUUID(),
                    organizationId: params.organizationId,
                    userId: params.userId,
                    date,
                    distanceM: Math.round(stepM),
                    inVehicleDistanceM: inVehicle ? Math.round(stepM) : 0,
                    inVehicleSeconds: inVehicle ? Math.round(dtSec) : 0,
                    maxSpeedKmh: Math.round(speedKmh * 10) / 10,
                    avgSpeedKmh: speedKmh > 0.5 ? Math.round(speedKmh * 10) / 10 : null,
                    pointCount: 1,
                    routeIds: [...routeIds] as unknown as Prisma.InputJsonValue,
                    routeNames: [...routeNames] as unknown as Prisma.InputJsonValue,
                    lastLat: params.lat,
                    lastLng: params.lng,
                    lastVehicleId: params.vehicleId ?? null,
                    lastSpeedKmh: Math.round(speedKmh * 10) / 10,
                    inVehicleNow: inVehicle,
                },
                update: {
                    distanceM: { increment: Math.round(stepM) },
                    inVehicleDistanceM: inVehicle ? { increment: Math.round(stepM) } : undefined,
                    inVehicleSeconds: inVehicle ? { increment: Math.round(dtSec) } : undefined,
                    maxSpeedKmh: Math.max(existing?.maxSpeedKmh ?? 0, speedKmh),
                    avgSpeedKmh: newAvg,
                    pointCount: { increment: 1 },
                    routeIds: [...routeIds] as unknown as Prisma.InputJsonValue,
                    routeNames: [...routeNames] as unknown as Prisma.InputJsonValue,
                    lastLat: params.lat,
                    lastLng: params.lng,
                    lastVehicleId: params.vehicleId ?? null,
                    lastSpeedKmh: Math.round(speedKmh * 10) / 10,
                    inVehicleNow: inVehicle,
                },
            });
            if (settings.notifyOnSpeeding &&
                speedKmh > settings.speedLimitKmh &&
                params.vehicleId) {
                const recent = await this.prisma.vehicleEvent.findFirst({
                    where: {
                        vehicleId: params.vehicleId,
                        userId: params.userId,
                        eventType: VehicleEventType.SPEEDING,
                        createdAt: { gte: new Date(Date.now() - 10 * 60 * 1000) },
                    },
                });
                if (!recent) {
                    await this.prisma.vehicleEvent.create({
                        data: {
                            organizationId: params.organizationId,
                            vehicleId: params.vehicleId,
                            userId: params.userId,
                            eventType: VehicleEventType.SPEEDING,
                            message: `Tezlik oshdi: ${Math.round(speedKmh)} km/soat (limit ${settings.speedLimitKmh})`,
                            lat: params.lat,
                            lng: params.lng,
                            metadata: { speedKmh, limitKmh: settings.speedLimitKmh },
                        },
                    });
                    if (params.deviceId) {
                        await this.createAlert(params.deviceId, GpsAlertType.SPEEDING, `Tezlik: ${Math.round(speedKmh)} km/soat`, params.lat, params.lng, undefined, params.vehicleId, params.userId);
                    }
                    await this.bumpDailyCounter(params.userId, params.organizationId, 'speedingCount');
                }
            }
        }
        catch {
        }
    }
    async getStaffDailyMonitor(organizationId: string, userId: string, user?: JwtPayload, dateStr?: string) {
        if (user?.role === UserRole.INSTRUCTOR &&
            user.sub !== userId) {
            throw new ForbiddenException('Faqat o‘z kuzatuvingizni ko‘ra olasiz');
        }
        const staff = await this.prisma.user.findFirst({
            where: { id: userId, organizationId },
            select: {
                id: true,
                firstName: true,
                lastName: true,
                role: true,
                phone: true,
                branchId: true,
                assignedVehicles: {
                    where: { status: 'ACTIVE' },
                    select: { id: true, plateNumber: true, brand: true, model: true },
                    take: 5,
                },
            },
        });
        if (!staff)
            throw new NotFoundException('Hodim topilmadi');
        if (user)
            this.branchScope.assertBranchAccess(user, staff.branchId);
        const day = dateStr ? this.parseDay(dateStr) : this.dayStart();
        const start = day;
        const end = new Date(start.getFullYear(), start.getMonth(), start.getDate(), 23, 59, 59, 999);
        const [settings, activity, events, workSchedules, live] = await Promise.all([
            this.getOrCreateMonitoringSettings(organizationId, userId),
            this.prisma.staffDailyActivity.findUnique({
                where: { userId_date: { userId, date: start } },
            }),
            this.prisma.vehicleEvent.findMany({
                where: {
                    organizationId,
                    userId,
                    createdAt: { gte: start, lte: end },
                },
                include: {
                    vehicle: { select: { id: true, plateNumber: true } },
                    fuelLocation: { select: { id: true, name: true } },
                },
                orderBy: { createdAt: 'desc' },
                take: 100,
            }),
            this.prisma.staffWorkSchedule.findMany({
                where: { organizationId, userId, isActive: true, dayOfWeek: start.getDay() },
                orderBy: { startTime: 'asc' },
            }),
            this.prisma.instructorLiveLocation.findUnique({ where: { userId } }),
        ]);
        const vehicleIds = staff.assignedVehicles.map((v) => v.id);
        const devices = vehicleIds.length
            ? await this.prisma.gpsDevice.findMany({
                where: { vehicleId: { in: vehicleIds }, isActive: true },
                select: { id: true, vehicleId: true },
            })
            : [];
        const trails = await Promise.all(devices.map(async (d) => {
            const points = await this.prisma.gpsTrackPoint.findMany({
                where: { deviceId: d.id, recordedAt: { gte: start, lte: end } },
                orderBy: { recordedAt: 'asc' },
                select: { lat: true, lng: true, speed: true, recordedAt: true },
            });
            const cleaned = cleanGpsTrail(points);
            const snapped = cleaned.length >= 2 ? await snapTrailToRoads(cleaned) : [];
            return {
                vehicleId: d.vehicleId,
                points: snapped.map((p, i) => ({
                    lat: p.lat,
                    lng: p.lng,
                    speedKmh: points[Math.min(i, points.length - 1)]?.speed != null
                        ? Math.round(points[Math.min(i, points.length - 1)]!.speed! * 3.6 * 10) / 10
                        : null,
                    recordedAt: points[Math.min(i, points.length - 1)]?.recordedAt.toISOString() ?? start.toISOString(),
                })),
            };
        }));
        const distanceM = activity?.distanceM ?? 0;
        const inVehicleM = activity?.inVehicleDistanceM ?? 0;
        return {
            staff: {
                id: staff.id,
                firstName: staff.firstName,
                lastName: staff.lastName,
                role: staff.role,
                phone: staff.phone,
                vehicles: staff.assignedVehicles,
            },
            settings,
            date: this.formatDay(start),
            workSchedule: workSchedules.map((s) => ({
                startTime: s.startTime,
                endTime: s.endTime,
                locationName: s.locationName,
            })),
            summary: {
                distanceKm: Math.round((distanceM / 1000) * 100) / 100,
                inVehicleDistanceKm: Math.round((inVehicleM / 1000) * 100) / 100,
                maxSpeedKmh: activity?.maxSpeedKmh ?? 0,
                avgSpeedKmh: activity?.avgSpeedKmh ?? null,
                inVehicleMinutes: Math.round((activity?.inVehicleSeconds ?? 0) / 60),
                inVehicleNow: activity?.inVehicleNow ?? false,
                lastSpeedKmh: activity?.lastSpeedKmh ?? null,
                fuelVisitCount: activity?.fuelVisitCount ?? 0,
                speedingCount: activity?.speedingCount ?? 0,
                offRouteCount: activity?.offRouteCount ?? 0,
                pointCount: activity?.pointCount ?? 0,
                routes: (activity?.routeNames as string[]) ?? [],
                routeIds: (activity?.routeIds as string[]) ?? [],
                mode: (activity?.inVehicleNow ?? false) ||
                    (activity?.lastSpeedKmh ?? 0) >= settings.inVehicleSpeedKmh
                    ? 'vehicle'
                    : 'on_foot_or_idle',
                thresholdKmh: settings.inVehicleSpeedKmh,
            },
            live: live
                ? {
                    lat: live.lat,
                    lng: live.lng,
                    updatedAt: live.updatedAt.toISOString(),
                    fresh: this.isFreshGpsTimestamp(live.updatedAt),
                }
                : null,
            events: events.map((e) => ({
                id: e.id,
                type: e.eventType,
                message: e.message,
                at: e.createdAt.toISOString(),
                lat: e.lat,
                lng: e.lng,
                vehicle: e.vehicle,
                fuelLocation: e.fuelLocation,
            })),
            trails,
        };
    }
    async getInstructorDriveToday(user: JwtPayload) {
        if (!user.organizationId) {
            throw new BadRequestException('Tashkilot topilmadi');
        }
        const organizationId = user.organizationId;
        const userId = user.sub;
        const monitor = await this.getStaffDailyMonitor(organizationId, userId, user);
        const vehicle = monitor.staff.vehicles[0] ?? null;
        let route: {
            id: string;
            name: string;
            progressPct: number;
            totalLengthKm: number;
            remainingKm: number;
            distanceAlongKm: number;
            onRoute: boolean;
            deviationM: number;
        } | null = null;
        let position: {
            lat: number;
            lng: number;
            speedKmh: number | null;
        } | null = monitor.live
            ? {
                lat: monitor.live.lat,
                lng: monitor.live.lng,
                speedKmh: monitor.summary.lastSpeedKmh,
            }
            : null;
        if (vehicle) {
            const v = await this.prisma.vehicle.findFirst({
                where: { id: vehicle.id, organizationId },
                include: {
                    defaultRoute: true,
                    gpsDevice: true,
                },
            });
            if (v?.gpsDevice?.lastLat != null && v.gpsDevice.lastLng != null) {
                const speedMs = v.gpsDevice.lastSpeed;
                position = {
                    lat: v.gpsDevice.lastLat,
                    lng: v.gpsDevice.lastLng,
                    speedKmh: speedMs != null
                        ? Math.round(speedMs * 3.6 * 10) / 10
                        : monitor.summary.lastSpeedKmh,
                };
            }
            if (v?.defaultRoute && position) {
                const waypoints = v.defaultRoute.waypoints as unknown as LatLng[];
                const geometry = await this.resolveRouteGeometry(v.defaultRoute.id, waypoints);
                const progress = geometry.length >= 2
                    ? computeRouteProgress(geometry, position)
                    : null;
                if (progress) {
                    route = {
                        id: v.defaultRoute.id,
                        name: v.defaultRoute.name,
                        progressPct: progress.progressPct,
                        totalLengthKm: Math.round((progress.totalLengthM / 1000) * 100) / 100,
                        remainingKm: Math.round((progress.remainingM / 1000) * 100) / 100,
                        distanceAlongKm: Math.round((progress.distanceAlongM / 1000) * 100) / 100,
                        onRoute: progress.onRoute,
                        deviationM: Math.round(progress.deviationM),
                    };
                }
                else {
                    route = {
                        id: v.defaultRoute.id,
                        name: v.defaultRoute.name,
                        progressPct: 0,
                        totalLengthKm: 0,
                        remainingKm: 0,
                        distanceAlongKm: 0,
                        onRoute: false,
                        deviationM: 0,
                    };
                }
            }
            else if (v?.defaultRoute) {
                route = {
                    id: v.defaultRoute.id,
                    name: v.defaultRoute.name,
                    progressPct: 0,
                    totalLengthKm: 0,
                    remainingKm: 0,
                    distanceAlongKm: 0,
                    onRoute: false,
                    deviationM: 0,
                };
            }
        }
        const fuels = await this.listFuelLocations(organizationId, user);
        let nearestFuel: {
            id: string;
            name: string;
            address: string | null;
            distanceKm: number;
            lat: number;
            lng: number;
            radiusMeters: number;
        } | null = null;
        const allowedFuel = fuels.map((f) => ({
            id: f.id,
            name: f.name,
            address: f.address ?? null,
            lat: f.lat,
            lng: f.lng,
            radiusMeters: f.radiusMeters,
        }));
        if (position && fuels.length) {
            let best: (typeof fuels)[0] | null = null;
            let bestM = Infinity;
            for (const f of fuels) {
                const d = distanceMeters(position.lat, position.lng, f.lat, f.lng);
                if (d < bestM) {
                    bestM = d;
                    best = f;
                }
            }
            if (best) {
                nearestFuel = {
                    id: best.id,
                    name: best.name,
                    address: best.address ?? null,
                    distanceKm: Math.round((bestM / 1000) * 100) / 100,
                    lat: best.lat,
                    lng: best.lng,
                    radiusMeters: best.radiusMeters,
                };
            }
        }
        const day = this.dayStart();
        const end = new Date(day.getFullYear(), day.getMonth(), day.getDate(), 23, 59, 59, 999);
        const bookings = await this.prisma.lessonBooking.findMany({
            where: {
                instructorId: userId,
                startAt: { gte: day, lte: end },
            },
            include: {
                student: { select: { id: true, firstName: true, lastName: true, phone: true } },
                vehicle: { select: { plateNumber: true } },
                trainingRoute: { select: { id: true, name: true } },
                schedule: {
                    select: {
                        id: true,
                        attendances: {
                            select: {
                                studentId: true,
                                status: true,
                                checkedInAt: true,
                                checkedOutAt: true,
                            },
                        },
                    },
                },
            },
            orderBy: { startAt: 'asc' },
        });
        const students = bookings.map((b) => {
            const att = b.schedule?.attendances?.find((a) => a.studentId === b.studentId);
            const boarded = !!att?.checkedInAt && !att?.checkedOutAt;
            const done = !!att?.checkedOutAt || b.status === 'COMPLETED';
            return {
                bookingId: b.id,
                scheduleId: b.schedule?.id ?? null,
                studentId: b.student.id,
                firstName: b.student.firstName,
                lastName: b.student.lastName,
                phone: b.student.phone,
                startAt: b.startAt.toISOString(),
                endAt: b.endAt.toISOString(),
                status: b.status,
                plateNumber: b.vehicle?.plateNumber ?? vehicle?.plateNumber ?? null,
                routeName: b.trainingRoute?.name ?? route?.name ?? null,
                checkedInAt: att?.checkedInAt?.toISOString() ?? null,
                checkedOutAt: att?.checkedOutAt?.toISOString() ?? null,
                boarded,
                completed: done,
                departureCleared: !!b.departureClearedAt,
                departureClearedAt: b.departureClearedAt?.toISOString() ?? null,
            };
        });
        const speedLimitKmh = monitor.settings?.speedLimitKmh ?? 60;
        const activeOrTodayScheduleIds = [
            ...new Set(bookings.map((b) => b.schedule?.id).filter((id): id is string => !!id)),
        ];
        const now = new Date();
        const liveSchedule = await this.prisma.schedule.findFirst({
            where: {
                instructorId: userId,
                lessonType: 'PRACTICAL',
                startAt: { lte: now },
                endAt: { gte: now },
            },
            select: { id: true },
        });
        if (liveSchedule?.id && !activeOrTodayScheduleIds.includes(liveSchedule.id))
            activeOrTodayScheduleIds.push(liveSchedule.id);
        const trackingMap = await this.getPracticalTrackingSummary(activeOrTodayScheduleIds);
        const preferredScheduleId = liveSchedule?.id
            ?? activeOrTodayScheduleIds.find((id) => trackingMap.get(id)?.insideNow)
            ?? activeOrTodayScheduleIds.find((id) => trackingMap.get(id)?.reached)
            ?? activeOrTodayScheduleIds[0]
            ?? null;
        const practice = preferredScheduleId
            ? trackingMap.get(preferredScheduleId) ?? null
            : null;
        return {
            date: monitor.date,
            vehicle,
            position,
            speed: {
                currentKmh: position?.speedKmh ?? monitor.summary.lastSpeedKmh,
                maxKmh: monitor.summary.maxSpeedKmh,
                avgKmh: monitor.summary.avgSpeedKmh,
                limitKmh: speedLimitKmh,
                speedingCount: monitor.summary.speedingCount,
                inVehicleNow: monitor.summary.inVehicleNow,
            },
            today: {
                distanceKm: monitor.summary.distanceKm,
                inVehicleDistanceKm: monitor.summary.inVehicleDistanceKm,
                inVehicleMinutes: monitor.summary.inVehicleMinutes,
                fuelVisitCount: monitor.summary.fuelVisitCount,
                offRouteCount: monitor.summary.offRouteCount,
            },
            route,
            nearestFuel,
            allowedFuel,
            practice: practice
                ? {
                    scheduleId: practice.scheduleId,
                    reached: practice.reached,
                    insideNow: practice.insideNow,
                    enteredAt: practice.enteredAt,
                    exitedAt: practice.exitedAt,
                    dwellSeconds: practice.dwellSeconds,
                    dwellMinutes: practice.dwellMinutes,
                    totalKm: practice.totalKm,
                    inAreaKm: practice.inAreaKm,
                    areaName: practice.areaName,
                }
                : null,
            students,
            events: monitor.events.slice(0, 12),
        };
    }
}
