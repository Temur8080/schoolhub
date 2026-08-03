import { Injectable, NotFoundException, UnauthorizedException, ForbiddenException, BadRequestException, } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CameraStatus, CameraVendor } from '@prisma/client';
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
const AGENT_OFFLINE_MS = 90000;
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
    async resolveAgent(token: string | undefined) {
        if (!token?.trim()) {
            throw new UnauthorizedException('Kamera agent token talab qilinadi');
        }
        const agent = await this.prisma.cameraAgent.findUnique({
            where: { token: token.trim() },
        });
        if (!agent || !agent.isActive) {
            throw new UnauthorizedException('Agent token noto\'g\'ri yoki faol emas');
        }
        return agent;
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
    async agentHeartbeat(token: string | undefined, dto: AgentHeartbeatDto) {
        const agent = await this.resolveAgent(token);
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
    async agentSyncCameras(token: string | undefined, dto: AgentSyncCamerasDto) {
        const agent = await this.resolveAgent(token);
        const lastSeenAt = this.markAgentSeen(agent.id, agent.organizationId);
        await this.prisma.cameraAgent.update({
            where: { id: agent.id },
            data: { lastSeenAt },
        });
        const synced: string[] = [];
        for (const cam of dto.cameras) {
            const status = cam.status ?? CameraStatus.OFFLINE;
            const vendor = vendorFromDiscoveryHint(cam.vendor ?? cam.manufacturer);
            const externalId = cam.externalId || cam.macAddress || (cam.ipAddress ? `ip-${cam.ipAddress}` : null);
            if (!externalId)
                continue;
            const existing = await this.prisma.securityCamera.findFirst({
                where: { agentId: agent.id, externalId },
            });
            if (existing) {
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
                        lastSeenAt: status === CameraStatus.ONLINE ? lastSeenAt : existing.lastSeenAt,
                        isActive: true,
                    },
                });
                synced.push(existing.id);
            }
            else {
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
                status,
                lastSeenAt: lastSeenAt.toISOString(),
            });
        }
        return { synced: synced.length };
    }
    async agentGetStreamConfig(token: string | undefined) {
        const agent = await this.resolveAgent(token);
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
    async agentUploadSnapshot(token: string | undefined, externalId: string, imageBase64: string) {
        const agent = await this.resolveAgent(token);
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
    async agentUpdateStatus(token: string | undefined, externalId: string, dto: AgentCameraStatusDto) {
        const agent = await this.resolveAgent(token);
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
    private effectiveAgentOnline(agent: {
        lastSeenAt: Date | null;
        isActive: boolean;
    }) {
        if (!agent.isActive || !agent.lastSeenAt)
            return false;
        return Date.now() - agent.lastSeenAt.getTime() < AGENT_OFFLINE_MS;
    }
    private effectiveCameraOnline(camera: {
        status: CameraStatus;
        lastSeenAt: Date | null;
        agent?: {
            lastSeenAt: Date | null;
            isActive: boolean;
        } | null;
    }) {
        if (camera.status === CameraStatus.ERROR)
            return false;
        if (!camera.lastSeenAt)
            return false;
        const snapshotFresh = Date.now() - camera.lastSeenAt.getTime() < AGENT_OFFLINE_MS;
        if (!camera.agent)
            return snapshotFresh && camera.status === CameraStatus.ONLINE;
        return snapshotFresh && this.effectiveAgentOnline(camera.agent);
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
        return agents.map((a) => ({
            id: a.id,
            name: a.name,
            branchId: a.branchId,
            branch: a.branch,
            hostname: a.hostname,
            version: a.version,
            publicUrl: a.publicUrl,
            lastSeenAt: a.lastSeenAt,
            isActive: a.isActive,
            isOnline: this.effectiveAgentOnline(a),
            cameraCount: a._count.cameras,
            tokenPreview: `${a.token.slice(0, 8)}…`,
        }));
    }
    async createAgent(organizationId: string, user: JwtPayload, dto: CreateCameraAgentDto) {
        this.access.assertOrgAccess(user, organizationId);
        const token = this.generateToken();
        const agent = await this.prisma.cameraAgent.create({
            data: {
                organizationId,
                branchId: dto.branchId,
                name: dto.name,
                token,
            },
        });
        return {
            id: agent.id,
            name: agent.name,
            branchId: agent.branchId,
            token,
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
        return this.prisma.cameraAgent.update({
            where: { id: agentId },
            data: dto,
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
        const passwordEnc = encryptCameraPassword(dto.password, this.cryptoSecret());
        const rtspUrl = buildRtspUrl({
            vendor,
            ipAddress: camera.ipAddress,
            port,
            username: dto.username,
            password: dto.password,
            channel,
        });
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
            },
        });
        return rooms.map((r) => ({
            id: r.id,
            name: r.name,
            branchId: r.branchId,
            branch: r.branch,
            group: r.group,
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
        return this.prisma.cameraRoom.create({
            data: {
                organizationId,
                branchId: dto.branchId,
                name: dto.name,
                groupId: dto.groupId,
                cameraId: dto.cameraId,
            },
            include: {
                group: { select: { id: true, name: true } },
                camera: { select: { id: true, name: true } },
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
        return this.prisma.cameraRoom.update({
            where: { id: roomId },
            data: dto,
            include: {
                group: { select: { id: true, name: true } },
                camera: { select: { id: true, name: true } },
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
