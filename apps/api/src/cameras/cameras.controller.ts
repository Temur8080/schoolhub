import { Controller, Get, Post, Patch, Delete, Body, Param, Query, Sse, Res, Headers, Req, NotFoundException, } from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation, ApiHeader } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { Permission } from '@avtomaktab/shared';
import { Observable } from 'rxjs';
import type { Request, Response } from 'express';
import { CamerasService } from './cameras.service';
import { CamerasHlsProxyService } from './cameras-hls-proxy.service';
import { AgentCameraStatusDto, AgentHeartbeatDto, AgentSnapshotDto, AgentSyncCamerasDto, CreateCameraAgentDto, CreateSecurityCameraDto, UpdateCameraAgentDto, CreateCameraRoomDto, UpdateCameraCredentialsDto, UpdateCameraRoomDto, UpdateSecurityCameraDto, } from './cameras.dto';
import { Roles, RequirePermissions, Public } from '../common/decorators';
import { CurrentUser, JwtPayload } from '../common/current-user.decorator';

function agentAuthFromRequest(
    req: Request,
    token?: string,
    wgIpHeader?: string,
) {
    return {
        token,
        wgIpHeader,
        clientIp: req.ip || req.socket.remoteAddress || undefined,
    };
}

@ApiTags('cameras')
@Public()
@ApiHeader({ name: 'X-Camera-Agent-Wg-Ip', required: false, description: 'WireGuard IP (token o‘rniga)' })
@ApiHeader({ name: 'X-Camera-Agent-Token', required: false, description: 'Legacy token (ixtiyoriy)' })
@Controller('camera-agent')
export class CamerasAgentController {
    constructor(private service: CamerasService) { }
    @Post('heartbeat')
    @ApiOperation({ summary: 'PC agent heartbeat' })
    heartbeat(
    @Req()
    req: Request, 
    @Headers('x-camera-agent-token')
    token: string | undefined, 
    @Headers('x-camera-agent-wg-ip')
    wgIp: string | undefined, 
    @Body()
    dto: AgentHeartbeatDto) {
        return this.service.agentHeartbeat(agentAuthFromRequest(req, token, wgIp), dto);
    }
    @Get('cameras/config')
    @ApiOperation({ summary: 'Agent uchun stream konfiguratsiyasi' })
    getStreamConfig(
    @Req()
    req: Request, 
    @Headers('x-camera-agent-token')
    token: string | undefined, 
    @Headers('x-camera-agent-wg-ip')
    wgIp: string | undefined) {
        return this.service.agentGetStreamConfig(agentAuthFromRequest(req, token, wgIp));
    }
    @Get('monitor/board')
    @ApiOperation({ summary: 'TV monitor: bugungi amaliy jadval + kameralar' })
    monitorBoard(
    @Req()
    req: Request, 
    @Headers('x-camera-agent-token')
    token: string | undefined, 
    @Headers('x-camera-agent-wg-ip')
    wgIp: string | undefined) {
        return this.service.agentMonitorBoard(agentAuthFromRequest(req, token, wgIp));
    }
    @Post('cameras/sync')
    @ApiOperation({ summary: 'Kameralar ro\'yxatini sinxronlash' })
    syncCameras(
    @Req()
    req: Request, 
    @Headers('x-camera-agent-token')
    token: string | undefined, 
    @Headers('x-camera-agent-wg-ip')
    wgIp: string | undefined, 
    @Body()
    dto: AgentSyncCamerasDto) {
        return this.service.agentSyncCameras(agentAuthFromRequest(req, token, wgIp), dto);
    }
    @Post('cameras/:externalId/snapshot')
    @ApiOperation({ summary: 'Kamera kadrini yuborish (base64 JPEG)' })
    uploadSnapshot(
    @Req()
    req: Request, 
    @Headers('x-camera-agent-token')
    token: string | undefined, 
    @Headers('x-camera-agent-wg-ip')
    wgIp: string | undefined, 
    @Param('externalId')
    externalId: string, 
    @Body()
    dto: AgentSnapshotDto) {
        return this.service.agentUploadSnapshot(agentAuthFromRequest(req, token, wgIp), externalId, dto.imageBase64);
    }
    @Patch('cameras/:externalId/status')
    @ApiOperation({ summary: 'Kamera holati' })
    updateStatus(
    @Req()
    req: Request, 
    @Headers('x-camera-agent-token')
    token: string | undefined, 
    @Headers('x-camera-agent-wg-ip')
    wgIp: string | undefined, 
    @Param('externalId')
    externalId: string, 
    @Body()
    dto: AgentCameraStatusDto) {
        return this.service.agentUpdateStatus(agentAuthFromRequest(req, token, wgIp), externalId, dto);
    }
}
@ApiTags('cameras')
@ApiBearerAuth()
@Roles(UserRole.DIRECTOR, UserRole.MODERATOR, UserRole.SUPER_ADMIN)
@Controller('organizations/:organizationId/cameras')
export class CamerasController {
    constructor(private service: CamerasService, private hlsProxy: CamerasHlsProxyService) { }
    @Sse('stream')
    @RequirePermissions(Permission.CAMERAS_VIEW)
    @ApiOperation({ summary: 'Real vaqt kamera holati (SSE)' })
    liveStream(
    @Param('organizationId')
    organizationId: string): Observable<{
        data: string;
    }> {
        return this.service.getLiveStream(organizationId);
    }
    @Get('rooms/list')
    @RequirePermissions(Permission.CAMERAS_VIEW)
    @ApiOperation({ summary: 'Xonalar ro\'yxati' })
    listRooms(
    @Param('organizationId')
    organizationId: string, 
    @CurrentUser()
    user: JwtPayload, 
    @Query('branchId')
    branchId?: string) {
        return this.service.listRooms(organizationId, user, branchId);
    }
    @Post('rooms')
    @Roles(UserRole.DIRECTOR, UserRole.MODERATOR, UserRole.SUPER_ADMIN)
    @RequirePermissions(Permission.CAMERAS_VIEW)
    createRoom(
    @Param('organizationId')
    organizationId: string, 
    @CurrentUser()
    user: JwtPayload, 
    @Body()
    dto: CreateCameraRoomDto) {
        return this.service.createRoom(organizationId, user, dto);
    }
    @Patch('rooms/:roomId')
    @Roles(UserRole.DIRECTOR, UserRole.MODERATOR, UserRole.SUPER_ADMIN)
    @RequirePermissions(Permission.CAMERAS_VIEW)
    updateRoom(
    @Param('organizationId')
    organizationId: string, 
    @Param('roomId')
    roomId: string, 
    @CurrentUser()
    user: JwtPayload, 
    @Body()
    dto: UpdateCameraRoomDto) {
        return this.service.updateRoom(organizationId, roomId, user, dto);
    }
    @Delete('rooms/:roomId')
    @Roles(UserRole.DIRECTOR, UserRole.MODERATOR, UserRole.SUPER_ADMIN)
    @RequirePermissions(Permission.CAMERAS_VIEW)
    deleteRoom(
    @Param('organizationId')
    organizationId: string, 
    @Param('roomId')
    roomId: string, 
    @CurrentUser()
    user: JwtPayload) {
        return this.service.deleteRoom(organizationId, roomId, user);
    }
    @Get('agents/list')
    @Roles(UserRole.DIRECTOR, UserRole.MODERATOR, UserRole.SUPER_ADMIN)
    @RequirePermissions(Permission.CAMERAS_VIEW)
    @ApiOperation({ summary: 'PC agentlar ro\'yxati' })
    listAgents(
    @Param('organizationId')
    organizationId: string, 
    @CurrentUser()
    user: JwtPayload) {
        return this.service.listAgents(organizationId, user);
    }
    @Post('agents')
    @Roles(UserRole.DIRECTOR, UserRole.MODERATOR, UserRole.SUPER_ADMIN)
    @RequirePermissions(Permission.CAMERAS_VIEW)
    @ApiOperation({ summary: 'Yangi PC agent yaratish (token)' })
    createAgent(
    @Param('organizationId')
    organizationId: string, 
    @CurrentUser()
    user: JwtPayload, 
    @Body()
    dto: CreateCameraAgentDto) {
        return this.service.createAgent(organizationId, user, dto);
    }
    @Patch('agents/:agentId')
    @Roles(UserRole.DIRECTOR, UserRole.MODERATOR, UserRole.SUPER_ADMIN)
    @RequirePermissions(Permission.CAMERAS_VIEW)
    updateAgent(
    @Param('organizationId')
    organizationId: string, 
    @Param('agentId')
    agentId: string, 
    @CurrentUser()
    user: JwtPayload, 
    @Body()
    dto: UpdateCameraAgentDto) {
        return this.service.updateAgent(organizationId, agentId, user, dto);
    }
    @Post('agents/:agentId/rotate-token')
    @Roles(UserRole.DIRECTOR, UserRole.MODERATOR, UserRole.SUPER_ADMIN)
    @RequirePermissions(Permission.CAMERAS_VIEW)
    @ApiOperation({ summary: 'Agent tokenini yangilash' })
    rotateToken(
    @Param('organizationId')
    organizationId: string, 
    @Param('agentId')
    agentId: string, 
    @CurrentUser()
    user: JwtPayload) {
        return this.service.rotateAgentToken(organizationId, agentId, user);
    }
    @Delete('agents/:agentId')
    @Roles(UserRole.DIRECTOR, UserRole.MODERATOR, UserRole.SUPER_ADMIN)
    @RequirePermissions(Permission.CAMERAS_VIEW)
    deleteAgent(
    @Param('organizationId')
    organizationId: string, 
    @Param('agentId')
    agentId: string, 
    @CurrentUser()
    user: JwtPayload) {
        return this.service.deleteAgent(organizationId, agentId, user);
    }
    @Post('discover')
    @Roles(UserRole.DIRECTOR, UserRole.MODERATOR, UserRole.SUPER_ADMIN)
    @RequirePermissions(Permission.CAMERAS_VIEW)
    @ApiOperation({ summary: 'SSDP/ONVIF: filial PC agentida barcha kameralarni qidirish' })
    triggerDiscover(
    @Param('organizationId')
    organizationId: string,
    @CurrentUser()
    user: JwtPayload,
    @Query('agentId')
    agentId?: string) {
        return this.service.triggerDiscover(organizationId, user, agentId);
    }
    @Get()
    @RequirePermissions(Permission.CAMERAS_VIEW)
    @ApiOperation({ summary: 'Kameralar ro\'yxati' })
    listCameras(
    @Param('organizationId')
    organizationId: string, 
    @CurrentUser()
    user: JwtPayload, 
    @Query('branchId')
    branchId?: string) {
        return this.service.listCameras(organizationId, user, branchId);
    }
    @Post()
    @Roles(UserRole.DIRECTOR, UserRole.MODERATOR, UserRole.SUPER_ADMIN)
    @RequirePermissions(Permission.CAMERAS_VIEW)
    @ApiOperation({ summary: 'Kamerani qo\'lda qo\'shish' })
    createCamera(
    @Param('organizationId')
    organizationId: string, 
    @CurrentUser()
    user: JwtPayload, 
    @Body()
    dto: CreateSecurityCameraDto) {
        return this.service.createCamera(organizationId, user, dto);
    }
    @Get(':cameraId/playback')
    @RequirePermissions(Permission.CAMERAS_VIEW)
    @ApiOperation({ summary: 'Video player URL (HLS)' })
    getPlayback(
    @Param('organizationId')
    organizationId: string, 
    @Param('cameraId')
    cameraId: string, 
    @CurrentUser()
    user: JwtPayload, 
    @Query('token')
    token?: string) {
        return this.hlsProxy.getPlaybackInfo(organizationId, cameraId, user, token);
    }
    @Get(':cameraId/hls/:fileName')
    @RequirePermissions(Permission.CAMERAS_VIEW)
    @ApiOperation({ summary: 'HLS proxy (RTSP → video player)' })
    async proxyHls(
    @Param('organizationId')
    organizationId: string, 
    @Param('cameraId')
    cameraId: string, 
    @Param('fileName')
    fileName: string, 
    @CurrentUser()
    user: JwtPayload, 
    @Res()
    res: Response, 
    @Query('token')
    token?: string) {
        await this.hlsProxy.proxySegment(organizationId, cameraId, user, fileName, res, token);
    }
    @Get(':cameraId/live')
    @RequirePermissions(Permission.CAMERAS_VIEW)
    @ApiOperation({ summary: 'Jonli MJPEG oqim' })
    async liveMjpeg(
    @Param('organizationId')
    organizationId: string, 
    @Param('cameraId')
    cameraId: string, 
    @CurrentUser()
    user: JwtPayload, 
    @Res()
    res: Response) {
        await this.service.streamLiveMjpeg(organizationId, cameraId, user, res);
    }
    @Get(':cameraId/snapshot')
    @RequirePermissions(Permission.CAMERAS_VIEW)
    @ApiOperation({ summary: 'Oxirgi kadr (JPEG)' })
    async getSnapshot(
    @Param('organizationId')
    organizationId: string, 
    @Param('cameraId')
    cameraId: string, 
    @CurrentUser()
    user: JwtPayload, 
    @Res()
    res: Response) {
        await this.service.assertCameraAccess(organizationId, cameraId, user);
        const entry = this.service.getSnapshot(organizationId, cameraId, user);
        if (!entry) {
            throw new NotFoundException('Hozircha kadr yo\'q — agent ishlayaptimi?');
        }
        res.setHeader('Content-Type', entry.contentType);
        res.setHeader('Cache-Control', 'no-store');
        res.send(entry.buffer);
    }
    @Patch(':cameraId/credentials')
    @Roles(UserRole.DIRECTOR, UserRole.MODERATOR, UserRole.SUPER_ADMIN)
    @RequirePermissions(Permission.CAMERAS_VIEW)
    @ApiOperation({ summary: 'Kamera login/parol' })
    updateCredentials(
    @Param('organizationId')
    organizationId: string, 
    @Param('cameraId')
    cameraId: string, 
    @CurrentUser()
    user: JwtPayload, 
    @Body()
    dto: UpdateCameraCredentialsDto) {
        return this.service.updateCameraCredentials(organizationId, cameraId, user, dto);
    }
    @Patch(':cameraId')
    @Roles(UserRole.DIRECTOR, UserRole.MODERATOR, UserRole.SUPER_ADMIN)
    @RequirePermissions(Permission.CAMERAS_VIEW)
    updateCamera(
    @Param('organizationId')
    organizationId: string, 
    @Param('cameraId')
    cameraId: string, 
    @CurrentUser()
    user: JwtPayload, 
    @Body()
    dto: UpdateSecurityCameraDto) {
        return this.service.updateCamera(organizationId, cameraId, user, dto);
    }
    @Delete(':cameraId')
    @Roles(UserRole.DIRECTOR, UserRole.MODERATOR, UserRole.SUPER_ADMIN)
    @RequirePermissions(Permission.CAMERAS_VIEW)
    deleteCamera(
    @Param('organizationId')
    organizationId: string, 
    @Param('cameraId')
    cameraId: string, 
    @CurrentUser()
    user: JwtPayload) {
        return this.service.deleteCamera(organizationId, cameraId, user);
    }
}
