import { Injectable, NotFoundException, UnauthorizedException, ForbiddenException, BadRequestException, } from '@nestjs/common';
import { AGENT_OFFLINE_MS, isAgentOnline, isCameraOnline, type AgentPresence, type CameraPresence } from './camera-online.util';
import { ConfigService } from '@nestjs/config';
import { CameraStatus, CameraVendor, UserRole } from '@prisma/client';
import { randomBytes } from 'crypto';
import type { Response } from 'express';
import { PrismaService } from '../prisma/prisma.service';
import { JwtPayload } from '../common/current-user.decorator';
import { BranchScopeService } from '../common/branch-scope.service';
import { ResourceAccessService } from '../common/resource-access.service';
import { CamerasSnapshotStore } from './cameras-snapshot.store';
import { CamerasRealtimeService } from './cameras-realtime.service';
import { CamerasLiveStreamService } from './cameras-live-stream.service';
import { encryptCameraPassword, decryptCameraPassword } from './camera-crypto.util';
import { buildRtspUrl, vendorFromDiscoveryHint } from './camera-rtsp.util';
import { AgentCameraStatusDto, AgentHeartbeatDto, AgentSyncCamerasDto, CreateCameraAgentDto, CreateCameraRoomDto, CreateSecurityCameraDto, UpdateCameraAgentDto, UpdateCameraCredentialsDto, UpdateCameraRoomDto, UpdateSecurityCameraDto, } from './cameras.dto';
const WG_IP_RE = /^(?:\d{1,3}\.){3}\d{1,3}$/;

function normalizeAgentIp(raw?: string | null): string | null {
    if (!raw)
        return null;
    let ip = raw.trim();
    if (ip.startsWith('::ffff:'))
        ip = ip.slice(7);
    if (!WG_IP_RE.test(ip))
        return null;
    const parts = ip.split('.').map(Number);
    if (parts.some((n) => n > 255))
        return null;
    return ip;
}

type RoomEquipmentItem = { name: string; qty: number };

type RoomEquipment = {
    items: RoomEquipmentItem[];
};

const LEGACY_EQUIP_LABELS: Array<{ key: string; label: string }> = [
    { key: 'desks', label: 'Parta' },
    { key: 'tables', label: 'Stol' },
    { key: 'chairs', label: 'Stul' },
    { key: 'boards', label: 'Doska' },
    { key: 'cabinets', label: 'Shkaf' },
    { key: 'computers', label: 'Kompyuter' },
    { key: 'projectors', label: 'Proyektor' },
];

function qty(n: unknown): number {
    const v = typeof n === 'number' ? n : Number(n);
    if (!Number.isFinite(v) || v < 0)
        return 0;
    return Math.min(Math.floor(v), 9999);
}

function normalizeItems(raw: unknown): RoomEquipmentItem[] {
    if (!Array.isArray(raw))
        return [];
    const out: RoomEquipmentItem[] = [];
    const seen = new Set<string>();
    for (const item of raw) {
        if (!item || typeof item !== 'object')
            continue;
        const name = String((item as { name?: unknown }).name ?? '').trim().slice(0, 80);
        if (!name)
            continue;
        const key = name.toLocaleLowerCase('uz');
        if (seen.has(key))
            continue;
        seen.add(key);
        const n = qty((item as { qty?: unknown }).qty);
        if (n <= 0)
            continue;
        out.push({ name, qty: n });
        if (out.length >= 60)
            break;
    }
    return out;
}

function itemsFromLegacy(raw: Record<string, unknown>): RoomEquipmentItem[] {
    const items: RoomEquipmentItem[] = [];
    for (const { key, label } of LEGACY_EQUIP_LABELS) {
        const n = qty(raw[key]);
        if (n > 0)
            items.push({ name: label, qty: n });
    }
    items.push(...normalizeItems(raw.extras));
    return normalizeItems(items);
}

function normalizeEquipment(raw?: Record<string, unknown> | null): RoomEquipment {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
        return { items: [] };
    }
    if (Array.isArray(raw.items)) {
        return { items: normalizeItems(raw.items) };
    }
    return { items: itemsFromLegacy(raw) };
}

function parseEquipment(raw: unknown): RoomEquipment {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
        return { items: [] };
    }
    return normalizeEquipment(raw as Record<string, unknown>);
}

async function assertResponsibleStaff(
    prisma: PrismaService,
    organizationId: string,
    staffId: string | undefined | null,
): Promise<string | null | undefined> {
    if (staffId === undefined)
        return undefined;
    if (!staffId)
        return null;
    const staff = await prisma.user.findFirst({
        where: {
            id: staffId,
            organizationId,
            role: { notIn: [UserRole.STUDENT, UserRole.PARENT] },
            isActive: true,
        },
        select: { id: true },
    });
    if (!staff)
        throw new NotFoundException('Mas\'ul hodim topilmadi');
    return staff.id;
}

function agentPublicUrl(wgIp: string, streamPort: number) {
    return `http://${wgIp}:${streamPort}`;
}
@Injectable()
export class CamerasService {
    constructor(private prisma: PrismaService, private branchScope: BranchScopeService, private access: ResourceAccessService, private snapshots: CamerasSnapshotStore, private realtime: CamerasRealtimeService, private liveStream: CamerasLiveStreamService, private config: ConfigService) { }
    private cryptoSecret() {
        return this.config.get<string>('JWT_SECRET', 'secret');
    }
    private resolveRtspUrl(camera: {
        credentialsSet: boolean;
        ipAddress: string | null;
        port: number | null;
        username: string | null;
        passwordEnc: string | null;
        vendor: CameraVendor;
        channel: number;
        rtspUrl: string | null;
    }) {
        if (!camera.credentialsSet || !camera.ipAddress || !camera.username || !camera.passwordEnc) {
            return camera.rtspUrl;
        }
        const password = decryptCameraPassword(camera.passwordEnc, this.cryptoSecret());
        if (!password)
            return camera.rtspUrl;
        return buildRtspUrl({
            vendor: camera.vendor,
            ipAddress: camera.ipAddress,
            port: camera.port,
            username: camera.username,
            password,
            channel: camera.channel,
        });
    }
    private generateToken() {
        return randomBytes(32).toString('hex');
    }
    async resolveAgent(auth: {
        token?: string;
        wgIpHeader?: string;
        clientIp?: string;
    }) {
        const token = auth.token?.trim();
        if (token) {
            const byToken = await this.prisma.cameraAgent.findUnique({ where: { token } });
            if (byToken?.isActive)
                return byToken;
        }
        const candidates = [
            normalizeAgentIp(auth.clientIp),
            normalizeAgentIp(auth.wgIpHeader),
        ].filter((v): v is string => Boolean(v));
        for (const ip of candidates) {
            const byWg = await this.prisma.cameraAgent.findFirst({
                where: { wgIp: ip, isActive: true },
            });
            if (byWg)
                return byWg;
        }
        throw new UnauthorizedException('Kamera agent aniqlanmadi (WireGuard IP)');
    }
    private markAgentSeen(agentId: string, organizationId: string) {
        const now = new Date();
        this.realtime.emit({
            type: 'agent',
            organizationId,
            agentId,
            lastSeenAt: now.toISOString(),
        });
        return now;
    }
    async agentHeartbeat(auth: { token?: string; wgIpHeader?: string; clientIp?: string }, dto: AgentHeartbeatDto) {
        const agent = await this.resolveAgent(auth);
        const lastSeenAt = this.markAgentSeen(agent.id, agent.organizationId);
        await this.prisma.cameraAgent.update({
            where: { id: agent.id },
            data: {
                lastSeenAt,
                hostname: dto.hostname ?? agent.hostname,
                version: dto.version ?? agent.version,
                publicUrl: dto.publicUrl ?? agent.publicUrl,
            },
        });
        return { ok: true, lastSeenAt };
    }
    async agentSyncCameras(auth: { token?: string; wgIpHeader?: string; clientIp?: string }, dto: AgentSyncCamerasDto) {
        const agent = await this.resolveAgent(auth);
        const lastSeenAt = this.markAgentSeen(agent.id, agent.organizationId);
        await this.prisma.cameraAgent.update({
            where: { id: agent.id },
            data: { lastSeenAt },
        });
        const synced: string[] = [];
        for (const cam of dto.cameras) {
            const reported = cam.status ?? CameraStatus.OFFLINE;
            const vendor = vendorFromDiscoveryHint(cam.vendor ?? cam.manufacturer);
            const externalId = cam.externalId || cam.macAddress || (cam.ipAddress ? `ip-${cam.ipAddress}` : null);
            if (!externalId)
                continue;
            const existing = await this.prisma.securityCamera.findFirst({
                where: { agentId: agent.id, externalId },
            });
            if (existing) {
                // Discovery OFFLINE bilan jonli kamerani o‘chirmasin — snapshot/HLS yangiroq.
                const recentlyOnline = existing.lastSeenAt &&
                    Date.now() - existing.lastSeenAt.getTime() < AGENT_OFFLINE_MS;
                const status = reported === CameraStatus.OFFLINE &&
                    (existing.status === CameraStatus.ONLINE || recentlyOnline)
                    ? CameraStatus.ONLINE
                    : reported;
                const touchSeen = status === CameraStatus.ONLINE || reported === CameraStatus.ONLINE;
                await this.prisma.securityCamera.update({
                    where: { id: existing.id },
                    data: {
                        name: existing.credentialsSet ? existing.name : (cam.name || existing.name),
                        location: cam.location ?? existing.location,
                        ipAddress: cam.ipAddress ?? existing.ipAddress,
                        port: cam.port ?? existing.port,
                        macAddress: cam.macAddress ?? existing.macAddress,
                        vendor: existing.credentialsSet ? existing.vendor : vendor,
                        isDiscovered: true,
                        status,
                        lastSeenAt: touchSeen ? lastSeenAt : existing.lastSeenAt,
                        isActive: true,
                    },
                });
                synced.push(existing.id);
            }
            else {
                const status = reported;
                const created = await this.prisma.securityCamera.create({
                    data: {
                        organizationId: agent.organizationId,
                        branchId: agent.branchId,
                        agentId: agent.id,
                        externalId,
                        name: cam.name || cam.ipAddress || 'Yangi kamera',
                        location: cam.location,
                        ipAddress: cam.ipAddress,
                        port: cam.port ?? 554,
                        macAddress: cam.macAddress,
                        vendor,
                        isDiscovered: true,
                        rtspUrl: cam.rtspUrl,
                        status,
                        lastSeenAt: status === CameraStatus.ONLINE ? lastSeenAt : null,
                    },
                });
                synced.push(created.id);
            }
            const cameraId = synced[synced.length - 1];
            this.realtime.emit({
                type: 'camera',
                organizationId: agent.organizationId,
                cameraId,
                status: reported,
                lastSeenAt: lastSeenAt.toISOString(),
            });
        }
        return { synced: synced.length };
    }
    async agentGetStreamConfig(auth: { token?: string; wgIpHeader?: string; clientIp?: string }) {
        const agent = await this.resolveAgent(auth);
        const cameras = await this.prisma.securityCamera.findMany({
            where: { agentId: agent.id, isActive: true, credentialsSet: true },
        });
        return {
            cameras: cameras
                .map((c) => {
                const rtspUrl = this.resolveRtspUrl(c);
                if (!rtspUrl || !c.externalId)
                    return null;
                return {
                    externalId: c.externalId,
                    name: c.name,
                    rtspUrl,
                };
            })
                .filter(Boolean),
        };
    }

    /** TV / kiosk board for agent PC (agent token, no JWT). */
    async agentMonitorBoard(auth: { token?: string; wgIpHeader?: string; clientIp?: string }) {
        const agent = await this.resolveAgent(auth);
        this.markAgentSeen(agent.id, agent.organizationId);
        const org = await this.prisma.organization.findUnique({
            where: { id: agent.organizationId },
            select: { id: true, name: true },
        });
        const start = new Date();
        start.setHours(0, 0, 0, 0);
        const end = new Date();
        end.setHours(23, 59, 59, 999);
        const bookings = await this.prisma.lessonBooking.findMany({
            where: {
                organizationId: agent.organizationId,
                startAt: { gte: start, lte: end },
                ...(agent.branchId
                    ? { student: { branchId: agent.branchId } }
                    : {}),
            },
            include: {
                instructor: { select: { id: true, firstName: true, lastName: true } },
                vehicle: {
                    select: {
                        id: true,
                        plateNumber: true,
                        brand: true,
                        model: true,
                        studentCapacity: true,
                    },
                },
                student: {
                    select: {
                        id: true,
                        firstName: true,
                        lastName: true,
                        group: { select: { id: true, name: true } },
                    },
                },
            },
            orderBy: { startAt: 'asc' },
        });
        const sessionMap = new Map<string, {
            id: string;
            startAt: string;
            endAt: string;
            status: string;
            instructor: { id: string; firstName: string; lastName: string };
            vehicle: {
                id: string;
                plateNumber: string;
                brand?: string | null;
                model?: string | null;
                studentCapacity: number;
            } | null;
            students: Array<{
                id: string;
                firstName: string;
                lastName: string;
                group?: { id: string; name: string } | null;
            }>;
        }>();
        for (const b of bookings) {
            const key = `${b.instructorId}|${b.vehicleId ?? 'none'}|${b.startAt.toISOString()}|${b.endAt.toISOString()}`;
            let session = sessionMap.get(key);
            if (!session) {
                session = {
                    id: b.id,
                    startAt: b.startAt.toISOString(),
                    endAt: b.endAt.toISOString(),
                    status: b.status,
                    instructor: b.instructor,
                    vehicle: b.vehicle,
                    students: [],
                };
                sessionMap.set(key, session);
            }
            session.students.push({
                id: b.student.id,
                firstName: b.student.firstName,
                lastName: b.student.lastName,
                group: b.student.group,
            });
        }
        const cameras = await this.prisma.securityCamera.findMany({
            where: { agentId: agent.id, isActive: true },
            orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
            select: {
                id: true,
                externalId: true,
                name: true,
                location: true,
                status: true,
                credentialsSet: true,
            },
        });
        return {
            organization: org,
            branchId: agent.branchId,
            generatedAt: new Date().toISOString(),
            sessions: [...sessionMap.values()],
            cameras,
        };
    }

    async agentUploadSnapshot(auth: { token?: string; wgIpHeader?: string; clientIp?: string }, externalId: string, imageBase64: string) {
        const agent = await this.resolveAgent(auth);
        const camera = await this.prisma.securityCamera.findFirst({
            where: { agentId: agent.id, externalId },
        });
        if (!camera) {
            throw new NotFoundException('Kamera topilmadi');
        }
        const buffer = Buffer.from(imageBase64, 'base64');
        if (!buffer.length) {
            throw new NotFoundException('Bo\'sh rasm');
        }
        const now = new Date();
        this.snapshots.set(camera.id, buffer, 'image/jpeg');
        this.liveStream.emit(camera.id, buffer);
        await this.prisma.securityCamera.update({
            where: { id: camera.id },
            data: { status: CameraStatus.ONLINE, lastSeenAt: now },
        });
        await this.prisma.cameraAgent.update({
            where: { id: agent.id },
            data: { lastSeenAt: now },
        });
        this.realtime.emit({
            type: 'camera',
            organizationId: agent.organizationId,
            cameraId: camera.id,
            status: CameraStatus.ONLINE,
            lastSeenAt: now.toISOString(),
        });
        return { ok: true };
    }
    async agentUpdateStatus(auth: { token?: string; wgIpHeader?: string; clientIp?: string }, externalId: string, dto: AgentCameraStatusDto) {
        const agent = await this.resolveAgent(auth);
        const camera = await this.prisma.securityCamera.findFirst({
            where: { agentId: agent.id, externalId },
        });
        if (!camera)
            throw new NotFoundException('Kamera topilmadi');
        const now = new Date();
        await this.prisma.securityCamera.update({
            where: { id: camera.id },
            data: {
                status: dto.status,
                lastSeenAt: dto.status === CameraStatus.ONLINE ? now : camera.lastSeenAt,
            },
        });
        this.realtime.emit({
            type: 'camera',
            organizationId: agent.organizationId,
            cameraId: camera.id,
            status: dto.status,
            lastSeenAt: now.toISOString(),
        });
        return { ok: true };
    }
    private effectiveAgentOnline(agent: AgentPresence) {
        return isAgentOnline(agent);
    }
    private effectiveCameraOnline(camera: CameraPresence) {
        return isCameraOnline(camera);
    }
    private async probeAgentOverWireGuard(agent: {
        wgIp: string | null;
        streamPort: number;
        publicUrl: string | null;
    }): Promise<{
        online: boolean;
        hostname?: string;
        version?: string;
    }> {
        const bases = [
            agent.wgIp ? agentPublicUrl(agent.wgIp, agent.streamPort || 9191) : null,
            agent.publicUrl?.replace(/\/$/, '') || null,
        ].filter((v): v is string => Boolean(v));
        for (const base of [...new Set(bases)]) {
            try {
                const res = await fetch(`${base}/health`, { signal: AbortSignal.timeout(2500) });
                if (!res.ok)
                    continue;
                const data = (await res.json().catch(() => ({}))) as {
                    ok?: boolean;
                    hostname?: string;
                    version?: string;
                };
                if (data.ok !== false) {
                    return {
                        online: true,
                        hostname: data.hostname,
                        version: data.version,
                    };
                }
            }
            catch {
                // try next base
            }
        }
        return { online: false };
    }
    async listAgents(organizationId: string, user: JwtPayload) {
        this.access.assertOrgAccess(user, organizationId);
        const agents = await this.prisma.cameraAgent.findMany({
            where: { organizationId },
            orderBy: { createdAt: 'desc' },
            include: {
                branch: { select: { id: true, name: true } },
                _count: { select: { cameras: true } },
            },
        });
        const rows = await Promise.all(agents.map(async (a) => {
            const probe = a.wgIp ? await this.probeAgentOverWireGuard(a) : { online: false };
            let lastSeenAt = a.lastSeenAt;
            let hostname = a.hostname;
            let version = a.version;
            if (probe.online) {
                lastSeenAt = new Date();
                hostname = probe.hostname || hostname;
                version = probe.version || version;
                await this.prisma.cameraAgent.update({
                    where: { id: a.id },
                    data: {
                        lastSeenAt,
                        hostname,
                        version,
                        publicUrl: a.wgIp
                            ? agentPublicUrl(a.wgIp, a.streamPort || 9191)
                            : a.publicUrl,
                    },
                });
            }
            const isOnline = probe.online || this.effectiveAgentOnline({
                lastSeenAt,
                isActive: a.isActive,
            });
            return {
                id: a.id,
                name: a.name,
                branchId: a.branchId,
                branch: a.branch,
                wgIp: a.wgIp,
                streamPort: a.streamPort,
                hostname,
                version,
                publicUrl: a.wgIp
                    ? agentPublicUrl(a.wgIp, a.streamPort || 9191)
                    : a.publicUrl,
                lastSeenAt,
                isActive: a.isActive,
                isOnline,
                cameraCount: a._count.cameras,
            };
        }));
        return rows;
    }

    /** Admin UI: filial PC agentida SSDP/ONVIF/IP skanerni ishga tushirish */
    async triggerDiscover(organizationId: string, user: JwtPayload, agentId?: string) {
        this.access.assertOrgAccess(user, organizationId);
        const agents = await this.prisma.cameraAgent.findMany({
            where: {
                organizationId,
                isActive: true,
                ...(agentId ? { id: agentId } : {}),
            },
            orderBy: { createdAt: 'desc' },
        });
        if (!agents.length) {
            throw new BadRequestException(agentId ? 'Agent topilmadi' : 'Faol PC agent yo‘q — avval Agent bo‘limidan qo‘shing');
        }
        const results: Array<{
            agentId: string;
            name: string;
            ok: boolean;
            started?: boolean;
            running?: boolean;
            error?: string;
        }> = [];
        for (const agent of agents) {
            const bases = [
                agent.wgIp ? agentPublicUrl(agent.wgIp, agent.streamPort || 9191) : null,
                agent.publicUrl?.replace(/\/$/, '') || null,
            ].filter((v): v is string => Boolean(v));
            let ok = false;
            let started: boolean | undefined;
            let running: boolean | undefined;
            let error: string | undefined = bases.length ? 'Agent javob bermadi' : 'WireGuard IP yo‘q';
            for (const base of [...new Set(bases)]) {
                try {
                    const res = await fetch(`${base}/api/discover`, {
                        method: 'POST',
                        signal: AbortSignal.timeout(8000),
                    });
                    const data = (await res.json().catch(() => ({}))) as {
                        ok?: boolean;
                        started?: boolean;
                        running?: boolean;
                        error?: string;
                    };
                    if (res.ok || res.status === 202) {
                        ok = true;
                        started = data.started;
                        running = data.running ?? true;
                        error = undefined;
                        break;
                    }
                    error = data.error || `HTTP ${res.status}`;
                }
                catch (err) {
                    error = err instanceof Error ? err.message : String(err);
                }
            }
            results.push({
                agentId: agent.id,
                name: agent.name,
                ok,
                started,
                running,
                ...(error ? { error } : {}),
            });
        }
        if (!results.some((r) => r.ok)) {
            throw new BadRequestException(
                `SSDP ishga tushmadi: ${results.map((r) => `${r.name}: ${r.error}`).join('; ')}`,
            );
        }
        return {
            ok: true,
            message: 'Tarmoqda kameralar qidirilmoqda (SSDP + ONVIF + IP skan)',
            agents: results,
        };
    }

    async createAgent(organizationId: string, user: JwtPayload, dto: CreateCameraAgentDto) {
        this.access.assertOrgAccess(user, organizationId);
        const wgIp = normalizeAgentIp(dto.wgIp);
        if (!wgIp) {
            throw new BadRequestException('WireGuard IP noto‘g‘ri (masalan: 10.67.0.2)');
        }
        const streamPort = dto.streamPort && dto.streamPort > 0 ? dto.streamPort : 9191;
        const existing = await this.prisma.cameraAgent.findFirst({ where: { wgIp } });
        if (existing) {
            throw new BadRequestException('Bu WireGuard IP allaqachon band');
        }
        const token = this.generateToken(); // internal only — UI/agent token ishlatmaydi
        const publicUrl = agentPublicUrl(wgIp, streamPort);
        const probe = await this.probeAgentOverWireGuard({ wgIp, streamPort, publicUrl });
        const agent = await this.prisma.cameraAgent.create({
            data: {
                organizationId,
                branchId: dto.branchId,
                name: dto.name,
                token,
                wgIp,
                streamPort,
                publicUrl,
                hostname: probe.hostname,
                version: probe.version,
                lastSeenAt: probe.online ? new Date() : null,
                isActive: true,
            },
        });
        return {
            id: agent.id,
            name: agent.name,
            branchId: agent.branchId,
            wgIp: agent.wgIp,
            streamPort: agent.streamPort,
            publicUrl: agent.publicUrl,
            isOnline: probe.online,
            createdAt: agent.createdAt,
        };
    }
    async updateAgent(organizationId: string, agentId: string, user: JwtPayload, dto: UpdateCameraAgentDto) {
        this.access.assertOrgAccess(user, organizationId);
        const agent = await this.prisma.cameraAgent.findFirst({
            where: { id: agentId, organizationId },
        });
        if (!agent)
            throw new NotFoundException('Agent topilmadi');
        const wgIp = dto.wgIp !== undefined ? normalizeAgentIp(dto.wgIp) : undefined;
        if (dto.wgIp !== undefined && !wgIp) {
            throw new BadRequestException('WireGuard IP noto‘g‘ri');
        }
        if (wgIp && wgIp !== agent.wgIp) {
            const clash = await this.prisma.cameraAgent.findFirst({ where: { wgIp } });
            if (clash)
                throw new BadRequestException('Bu WireGuard IP allaqachon band');
        }
        const streamPort = dto.streamPort ?? agent.streamPort ?? 9191;
        const nextWg = wgIp ?? agent.wgIp;
        return this.prisma.cameraAgent.update({
            where: { id: agentId },
            data: {
                name: dto.name,
                branchId: dto.branchId,
                isActive: dto.isActive,
                wgIp: nextWg,
                streamPort,
                publicUrl: nextWg ? agentPublicUrl(nextWg, streamPort) : agent.publicUrl,
            },
        });
    }
    async rotateAgentToken(organizationId: string, agentId: string, user: JwtPayload) {
        this.access.assertOrgAccess(user, organizationId);
        const agent = await this.prisma.cameraAgent.findFirst({
            where: { id: agentId, organizationId },
        });
        if (!agent)
            throw new NotFoundException('Agent topilmadi');
        const token = this.generateToken();
        await this.prisma.cameraAgent.update({
            where: { id: agentId },
            data: { token },
        });
        return { token };
    }
    async deleteAgent(organizationId: string, agentId: string, user: JwtPayload) {
        this.access.assertOrgAccess(user, organizationId);
        const agent = await this.prisma.cameraAgent.findFirst({
            where: { id: agentId, organizationId },
            include: { cameras: { select: { id: true } } },
        });
        if (!agent)
            throw new NotFoundException('Agent topilmadi');
        for (const cam of agent.cameras) {
            this.snapshots.delete(cam.id);
        }
        await this.prisma.cameraAgent.delete({ where: { id: agentId } });
        return { ok: true };
    }
    async listCameras(organizationId: string, user: JwtPayload, branchId?: string) {
        this.access.assertOrgAccess(user, organizationId);
        const scopeBranch = await this.branchScope.resolveListBranchIdForOrg(organizationId, user, branchId);
        const cameras = await this.prisma.securityCamera.findMany({
            where: {
                organizationId,
                isActive: true,
                ...(scopeBranch
                    ? this.branchScope.listBranchWhere(scopeBranch)
                    : {}),
            },
            orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
            include: {
                branch: { select: { id: true, name: true } },
                agent: { select: { id: true, name: true, lastSeenAt: true, isActive: true } },
                room: { select: { id: true, name: true } },
            },
        });
        return cameras.map((c) => ({
            id: c.id,
            name: c.name,
            location: c.location,
            branchId: c.branchId,
            branch: c.branch,
            agent: c.agent ? { id: c.agent.id, name: c.agent.name } : null,
            room: c.room,
            ipAddress: c.ipAddress,
            vendor: c.vendor,
            macAddress: c.macAddress,
            isDiscovered: c.isDiscovered,
            credentialsSet: c.credentialsSet,
            status: c.status,
            isOnline: this.effectiveCameraOnline(c),
            lastSeenAt: c.lastSeenAt,
            hasSnapshot: !!this.snapshots.get(c.id),
            streamPath: c.streamPath,
        }));
    }
    async updateCameraCredentials(organizationId: string, cameraId: string, user: JwtPayload, dto: UpdateCameraCredentialsDto) {
        this.access.assertOrgAccess(user, organizationId);
        const camera = await this.prisma.securityCamera.findFirst({
            where: { id: cameraId, organizationId },
        });
        if (!camera)
            throw new NotFoundException('Kamera topilmadi');
        if (!camera.ipAddress) {
            throw new BadRequestException('Kamera IP manzili yo\'q — avval agent topishi kerak');
        }
        const vendor = dto.vendor ?? camera.vendor;
        const port = dto.port ?? camera.port ?? 554;
        const channel = dto.channel ?? camera.channel ?? 1;
        const rtspUrl = buildRtspUrl({
            vendor,
            ipAddress: camera.ipAddress,
            port,
            username: dto.username,
            password: dto.password,
            channel,
        });
        // Noto‘g‘ri login/parol saqlanmasin: avval kamera agenti orqali tekshiramiz.
        await this.verifyCredentialsViaAgent(camera.agentId, rtspUrl);
        const passwordEnc = encryptCameraPassword(dto.password, this.cryptoSecret());
        return this.prisma.securityCamera.update({
            where: { id: cameraId },
            data: {
                username: dto.username,
                passwordEnc,
                vendor,
                port,
                channel,
                credentialsSet: true,
                rtspUrl,
            },
        });
    }
    /**
     * Kamera login/parolini agent PC orqali tekshiradi (server kameraga to‘g‘ridan-to‘g‘ri yetmaydi).
     * Tasdiqlanmasa BadRequest tashlaydi — noto‘g‘ri parol bazaga yozilmaydi.
     */
    private async verifyCredentialsViaAgent(agentId: string | null, rtspUrl: string): Promise<void> {
        if (!agentId) {
            throw new BadRequestException('Kamera PC agentga biriktirilmagan — parolni tekshirib bo‘lmadi');
        }
        const agent = await this.prisma.cameraAgent.findUnique({
            where: { id: agentId },
            select: { wgIp: true, streamPort: true, publicUrl: true },
        });
        const bases = [
            agent?.wgIp ? agentPublicUrl(agent.wgIp, agent.streamPort || 9191) : null,
            agent?.publicUrl?.replace(/\/$/, '') || null,
        ].filter((v): v is string => Boolean(v));
        let result: string | null = null;
        for (const base of [...new Set(bases)]) {
            try {
                const res = await fetch(`${base}/api/verify-credentials`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ rtspUrl }),
                    signal: AbortSignal.timeout(20000),
                });
                if (!res.ok)
                    continue;
                const data = (await res.json().catch(() => ({}))) as { result?: string };
                if (data.result) {
                    result = data.result;
                    break;
                }
            }
            catch {
                // keyingi manzilni sinaymiz
            }
        }
        switch (result) {
            case 'ok':
                return;
            case 'auth_failed':
                throw new BadRequestException('Login yoki parol noto‘g‘ri — kamera rad etdi');
            case 'locked':
                throw new BadRequestException('Kamera vaqtincha bloklangan (ko‘p noto‘g‘ri urinish). 30 daqiqadan keyin qayta urinib ko‘ring');
            case 'stream_not_found':
                throw new BadRequestException('Login va parol to‘g‘ri, lekin video oqimi topilmadi — kamera turini yoki kanalni tekshiring');
            case 'unreachable':
                throw new BadRequestException('Kamera bilan bog‘lanib bo‘lmadi — parol tekshirilmadi va saqlanmadi');
            default:
                throw new BadRequestException('PC agent javob bermadi (o‘chiq yoki eski versiya) — parol tekshirilmadi va saqlanmadi');
        }
    }
    async listRooms(organizationId: string, user: JwtPayload, branchId?: string) {
        this.access.assertOrgAccess(user, organizationId);
        const scopeBranch = await this.branchScope.resolveListBranchIdForOrg(organizationId, user, branchId);
        const rooms = await this.prisma.cameraRoom.findMany({
            where: {
                organizationId,
                isActive: true,
                ...(scopeBranch
                    ? this.branchScope.listBranchWhere(scopeBranch)
                    : {}),
            },
            orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
            include: {
                group: { select: { id: true, name: true, category: true } },
                camera: {
                    select: {
                        id: true,
                        name: true,
                        ipAddress: true,
                        status: true,
                        lastSeenAt: true,
                        credentialsSet: true,
                        isDiscovered: true,
                        agent: { select: { lastSeenAt: true, isActive: true } },
                    },
                },
                branch: { select: { id: true, name: true } },
                responsibleStaff: {
                    select: { id: true, firstName: true, lastName: true, middleName: true, role: true, position: true },
                },
            },
        });
        return rooms.map((r) => ({
            id: r.id,
            name: r.name,
            branchId: r.branchId,
            branch: r.branch,
            equipment: parseEquipment(r.equipment),
            group: r.group,
            responsibleStaff: r.responsibleStaff
                ? {
                    id: r.responsibleStaff.id,
                    firstName: r.responsibleStaff.firstName,
                    lastName: r.responsibleStaff.lastName,
                    middleName: r.responsibleStaff.middleName,
                    role: r.responsibleStaff.role,
                    position: r.responsibleStaff.position,
                }
                : null,
            camera: r.camera
                ? {
                    id: r.camera.id,
                    name: r.camera.name,
                    ipAddress: r.camera.ipAddress,
                    credentialsSet: r.camera.credentialsSet,
                    isDiscovered: r.camera.isDiscovered,
                    isOnline: this.effectiveCameraOnline({
                        status: r.camera.status,
                        lastSeenAt: r.camera.lastSeenAt,
                        agent: r.camera.agent,
                    }),
                }
                : null,
        }));
    }
    async createRoom(organizationId: string, user: JwtPayload, dto: CreateCameraRoomDto) {
        this.access.assertOrgAccess(user, organizationId);
        if (dto.cameraId) {
            const cam = await this.prisma.securityCamera.findFirst({
                where: { id: dto.cameraId, organizationId },
                include: { room: true },
            });
            if (!cam)
                throw new NotFoundException('Kamera topilmadi');
            if (cam.room && cam.room.id) {
                throw new BadRequestException('Kamera boshqa xonaga biriktirilgan');
            }
        }
        if (dto.groupId) {
            const group = await this.prisma.group.findFirst({
                where: { id: dto.groupId, organizationId },
            });
            if (!group)
                throw new NotFoundException('Guruh topilmadi');
        }
        const responsibleStaffId = await assertResponsibleStaff(this.prisma, organizationId, dto.responsibleStaffId);
        const equipment = normalizeEquipment(dto.equipment as Record<string, unknown> | null | undefined);
        return this.prisma.cameraRoom.create({
            data: {
                organizationId,
                branchId: dto.branchId,
                name: dto.name,
                groupId: dto.groupId,
                cameraId: dto.cameraId,
                responsibleStaffId: responsibleStaffId ?? null,
                equipment,
            },
            include: {
                group: { select: { id: true, name: true } },
                camera: { select: { id: true, name: true } },
                responsibleStaff: {
                    select: { id: true, firstName: true, lastName: true, middleName: true, role: true, position: true },
                },
            },
        });
    }
    async updateRoom(organizationId: string, roomId: string, user: JwtPayload, dto: UpdateCameraRoomDto) {
        this.access.assertOrgAccess(user, organizationId);
        const room = await this.prisma.cameraRoom.findFirst({
            where: { id: roomId, organizationId },
        });
        if (!room)
            throw new NotFoundException('Xona topilmadi');
        if (dto.cameraId && dto.cameraId !== room.cameraId) {
            const cam = await this.prisma.securityCamera.findFirst({
                where: { id: dto.cameraId, organizationId },
                include: { room: true },
            });
            if (!cam)
                throw new NotFoundException('Kamera topilmadi');
            if (cam.room && cam.room.id !== roomId) {
                throw new BadRequestException('Kamera boshqa xonaga biriktirilgan');
            }
        }
        const responsibleStaffId = await assertResponsibleStaff(this.prisma, organizationId, dto.responsibleStaffId);
        return this.prisma.cameraRoom.update({
            where: { id: roomId },
            data: {
                ...(dto.name !== undefined ? { name: dto.name } : {}),
                ...(dto.branchId !== undefined ? { branchId: dto.branchId || null } : {}),
                ...(dto.groupId !== undefined ? { groupId: dto.groupId || null } : {}),
                ...(dto.cameraId !== undefined ? { cameraId: dto.cameraId || null } : {}),
                ...(responsibleStaffId !== undefined ? { responsibleStaffId } : {}),
                ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
                ...(dto.equipment !== undefined ? { equipment: normalizeEquipment(dto.equipment as Record<string, unknown>) } : {}),
            },
            include: {
                group: { select: { id: true, name: true } },
                camera: { select: { id: true, name: true } },
                responsibleStaff: {
                    select: { id: true, firstName: true, lastName: true, middleName: true, role: true, position: true },
                },
            },
        });
    }
    async deleteRoom(organizationId: string, roomId: string, user: JwtPayload) {
        this.access.assertOrgAccess(user, organizationId);
        const room = await this.prisma.cameraRoom.findFirst({
            where: { id: roomId, organizationId },
        });
        if (!room)
            throw new NotFoundException('Xona topilmadi');
        await this.prisma.cameraRoom.delete({ where: { id: roomId } });
        return { ok: true };
    }
    async createCamera(organizationId: string, user: JwtPayload, dto: CreateSecurityCameraDto) {
        this.access.assertOrgAccess(user, organizationId);
        return this.prisma.securityCamera.create({
            data: {
                organizationId,
                branchId: dto.branchId,
                name: dto.name,
                location: dto.location,
                rtspUrl: dto.rtspUrl,
                sortOrder: dto.sortOrder ?? 0,
            },
        });
    }
    async updateCamera(organizationId: string, cameraId: string, user: JwtPayload, dto: UpdateSecurityCameraDto) {
        this.access.assertOrgAccess(user, organizationId);
        const camera = await this.prisma.securityCamera.findFirst({
            where: { id: cameraId, organizationId },
        });
        if (!camera)
            throw new NotFoundException('Kamera topilmadi');
        return this.prisma.securityCamera.update({
            where: { id: cameraId },
            data: dto,
        });
    }
    async deleteCamera(organizationId: string, cameraId: string, user: JwtPayload) {
        this.access.assertOrgAccess(user, organizationId);
        const camera = await this.prisma.securityCamera.findFirst({
            where: { id: cameraId, organizationId },
        });
        if (!camera)
            throw new NotFoundException('Kamera topilmadi');
        this.snapshots.delete(cameraId);
        await this.prisma.securityCamera.delete({ where: { id: cameraId } });
        return { ok: true };
    }
    getSnapshot(organizationId: string, cameraId: string, user: JwtPayload) {
        this.access.assertOrgAccess(user, organizationId);
        const entry = this.snapshots.get(cameraId);
        if (!entry)
            return null;
        return entry;
    }
    assertCameraAccess(organizationId: string, cameraId: string, user: JwtPayload) {
        this.access.assertOrgAccess(user, organizationId);
        return this.prisma.securityCamera.findFirst({
            where: { id: cameraId, organizationId, isActive: true },
        }).then((camera) => {
            if (!camera)
                throw new NotFoundException('Kamera topilmadi');
            const scopeBranch = this.branchScope.resolveListBranchId(user);
            if (scopeBranch && camera.branchId && camera.branchId !== scopeBranch) {
                throw new ForbiddenException('Kamera ko\'rish huquqi yo\'q');
            }
            return camera;
        });
    }
    getLiveStream(organizationId: string) {
        return this.realtime.streamAsSse(organizationId);
    }
    async streamLiveMjpeg(organizationId: string, cameraId: string, user: JwtPayload, res: Response) {
        await this.assertCameraAccess(organizationId, cameraId, user);
        const boundary = 'avtomaktab-frame';
        res.status(200);
        res.setHeader('Content-Type', `multipart/x-mixed-replace; boundary=${boundary}`);
        res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
        res.setHeader('Pragma', 'no-cache');
        res.setHeader('Connection', 'keep-alive');
        res.flushHeaders();
        const writeFrame = (buffer: Buffer) => {
            if (res.writableEnded || res.destroyed)
                return;
            try {
                res.write(`--${boundary}\r\nContent-Type: image/jpeg\r\nContent-Length: ${buffer.length}\r\n\r\n`);
                res.write(buffer);
                res.write('\r\n');
            }
            catch {
            }
        };
        const existing = this.snapshots.get(cameraId);
        if (existing)
            writeFrame(existing.buffer);
        const unsubscribe = this.liveStream.subscribe(cameraId, writeFrame);
        const cleanup = () => {
            clearInterval(keepAlive);
            unsubscribe();
        };
        const keepAlive = setInterval(() => {
            if (res.writableEnded || res.destroyed)
                cleanup();
        }, 1000);
        res.on('close', cleanup);
    }
}
