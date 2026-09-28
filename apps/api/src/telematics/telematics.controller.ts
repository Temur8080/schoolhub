import { Controller, Get, Post, Patch, Delete, Body, Param, Query, Sse, Res, StreamableFile, NotFoundException } from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { Permission } from '@avtomaktab/shared';
import { Observable } from 'rxjs';
import { TelematicsService } from './telematics.service';
import { RegisterGpsDeviceDto, CreateRouteDto, UpdateRouteDto, AssignVehicleRouteDto, AssignVehicleInstructorDto, RouteGeometryDto, CreateFuelLocationDto, UpdateFuelLocationDto, CreatePracticeAreaDto, UpdatePracticeAreaDto, MaterializeApproachDto, UpdateStaffMonitoringSettingsDto, } from './telematics.dto';
import { Roles, RequirePermissions } from '../common/decorators';
import { CurrentUser, JwtPayload } from '../common/current-user.decorator';
import type { Response } from 'express';

/** Sidebar Xarita/Avtopark bilan bir xil — ko‘rsa, o‘qiy olishi kerak */
const FLEET_VIEW_ROLES: UserRole[] = [
    UserRole.DIRECTOR,
    UserRole.MODERATOR,
    UserRole.MECHANIC,
    UserRole.INSTRUCTOR,
    UserRole.GROUP_LEADER,
    UserRole.REGISTRAR,
    UserRole.THEORY_TEACHER,
    UserRole.SUPER_ADMIN,
    UserRole.SUPPORT,
];
const FLEET_VIEW_PERMS: Permission[] = [
    Permission.FLEET_MANAGE,
    Permission.VEHICLES_MANAGE,
    Permission.STAFF_MANAGE,
];

@ApiTags('telematics')
@ApiBearerAuth()
@Controller('organizations/:organizationId/telematics')
export class TelematicsController {
    constructor(private service: TelematicsService) { }
    @Post('devices')
    @Roles(UserRole.DIRECTOR, UserRole.MODERATOR, UserRole.MECHANIC, UserRole.SUPER_ADMIN)
    @ApiOperation({ summary: 'GPS tregger ulash' })
    registerDevice(
    @Param('organizationId')
    organizationId: string, 
    @Body()
    dto: RegisterGpsDeviceDto) {
        return this.service.registerDevice(organizationId, dto);
    }
    @Get('live')
    @Roles(...FLEET_VIEW_ROLES)
    @RequirePermissions(...FLEET_VIEW_PERMS)
    @ApiOperation({ summary: 'Real vaqt GPS (polling)' })
    getLive(
    @Param('organizationId')
    organizationId: string, 
    @CurrentUser()
    user: JwtPayload, 
    @Query('branchId')
    branchId?: string) {
        return this.service.getLiveFleet(organizationId, user, branchId);
    }
    @Sse('live/stream')
    @Roles(...FLEET_VIEW_ROLES)
    @RequirePermissions(...FLEET_VIEW_PERMS)
    @ApiOperation({ summary: 'Real vaqt GPS (SSE stream, ?token= JWT)' })
    liveStream(
    @Param('organizationId')
    organizationId: string, 
    @CurrentUser()
    _user: JwtPayload): Observable<{
        data: string;
    }> {
        return this.service.getLiveStream(organizationId);
    }
    @Get('avatar/:kind/:id')
    @Roles(UserRole.DIRECTOR, UserRole.MODERATOR, UserRole.MECHANIC, UserRole.INSTRUCTOR, UserRole.SUPER_ADMIN, UserRole.SUPPORT, UserRole.REGISTRAR, UserRole.GROUP_LEADER)
    @ApiOperation({ summary: 'Xarita avatar (hodim/o‘quvchi)' })
    async mapAvatar(
    @Param('organizationId')
    organizationId: string, 
    @Param('kind')
    kind: string, 
    @Param('id')
    id: string, 
    @Res({ passthrough: true })
    response: Response) {
        if (kind !== 'staff' && kind !== 'student') {
            throw new NotFoundException('Avatar topilmadi');
        }
        const buf = await this.service.getMapAvatar(organizationId, kind, id);
        if (!buf)
            throw new NotFoundException('Rasm topilmadi');
        response.setHeader('Cache-Control', 'private, max-age=300');
        response.setHeader('Content-Type', 'image/jpeg');
        return new StreamableFile(buf);
    }
    @Get('routes')
    @Roles(UserRole.DIRECTOR, UserRole.MODERATOR, UserRole.MECHANIC, UserRole.REGISTRAR, UserRole.GROUP_LEADER, UserRole.INSTRUCTOR, UserRole.SUPER_ADMIN)
    @ApiOperation({ summary: 'Marshrutlar ro\'yxati' })
    listRoutes(
    @Param('organizationId')
    organizationId: string) {
        return this.service.listRoutes(organizationId);
    }
    @Post('routes')
    @Roles(UserRole.DIRECTOR, UserRole.MODERATOR, UserRole.MECHANIC, UserRole.INSTRUCTOR)
    @ApiOperation({ summary: 'Yangi marshrut yaratish' })
    createRoute(
    @Param('organizationId')
    organizationId: string, 
    @Body()
    dto: CreateRouteDto) {
        return this.service.createRoute(organizationId, dto);
    }
    @Patch('routes/:routeId')
    @Roles(UserRole.DIRECTOR, UserRole.MODERATOR, UserRole.MECHANIC, UserRole.INSTRUCTOR)
    @ApiOperation({ summary: 'Marshrutni tahrirlash' })
    updateRoute(
    @Param('organizationId')
    organizationId: string, 
    @Param('routeId')
    routeId: string, 
    @Body()
    dto: UpdateRouteDto) {
        return this.service.updateRoute(organizationId, routeId, dto);
    }
    @Delete('routes/:routeId')
    @Roles(UserRole.DIRECTOR, UserRole.MODERATOR, UserRole.MECHANIC)
    @ApiOperation({ summary: 'Marshrutni o\'chirish' })
    deleteRoute(
    @Param('organizationId')
    organizationId: string, 
    @Param('routeId')
    routeId: string) {
        return this.service.deleteRoute(organizationId, routeId);
    }
    @Post('routes/:routeId/assign-all')
    @Roles(UserRole.DIRECTOR, UserRole.MODERATOR, UserRole.MECHANIC)
    @ApiOperation({ summary: 'Marshrutni barcha mashinalarga biriktirish' })
    assignRouteToAll(
    @Param('organizationId')
    organizationId: string, 
    @Param('routeId')
    routeId: string) {
        return this.service.assignRouteToAllVehicles(organizationId, routeId);
    }
    @Patch('vehicles/:vehicleId/route')
    @Roles(UserRole.DIRECTOR, UserRole.MODERATOR, UserRole.MECHANIC)
    @ApiOperation({ summary: 'Mashinaga marshrut biriktirish' })
    assignRoute(
    @Param('organizationId')
    organizationId: string, 
    @Param('vehicleId')
    vehicleId: string, 
    @Body()
    dto: AssignVehicleRouteDto) {
        return this.service.assignRouteToVehicle(organizationId, vehicleId, dto.routeId);
    }
    @Patch('vehicles/:vehicleId/instructor')
    @Roles(UserRole.DIRECTOR, UserRole.MODERATOR, UserRole.MECHANIC)
    @ApiOperation({ summary: 'Mashinaga instruktor biriktirish' })
    assignInstructor(
    @Param('organizationId')
    organizationId: string, 
    @Param('vehicleId')
    vehicleId: string, 
    @Body()
    dto: AssignVehicleInstructorDto) {
        return this.service.assignInstructorToVehicle(organizationId, vehicleId, dto.instructorId);
    }
    @Get('assignments')
    @Roles(...FLEET_VIEW_ROLES)
    @RequirePermissions(...FLEET_VIEW_PERMS)
    @ApiOperation({ summary: 'Mashina — instruktor — marshrut biriktirish' })
    getAssignments(
    @Param('organizationId')
    organizationId: string, 
    @CurrentUser()
    user: JwtPayload, 
    @Query('branchId')
    branchId?: string) {
        return this.service.getFleetAssignments(organizationId, user, branchId);
    }
    @Get('routes-progress')
    @RequirePermissions(Permission.FLEET_MANAGE)
    @ApiOperation({ summary: 'Marshrut bo\'yicha progress (GPS)' })
    getRoutesProgress(
    @Param('organizationId')
    organizationId: string, 
    @CurrentUser()
    user: JwtPayload, 
    @Query('branchId')
    branchId?: string) {
        return this.service.getRoutesProgress(organizationId, user, branchId);
    }
    @Post('route-geometry')
    @RequirePermissions(Permission.FLEET_MANAGE)
    @ApiOperation({ summary: 'A–B nuqtalar orasida avtomobil yo‘li (OSRM)' })
    routeGeometry(
    @Body()
    dto: RouteGeometryDto) {
        return this.service.getRouteGeometry(dto.waypoints);
    }
    @Get('devices/:deviceId/tracks')
    @RequirePermissions(Permission.FLEET_MANAGE)
    getTracks(
    @Param('deviceId')
    deviceId: string, 
    @Query('hours')
    hours?: string) {
        return this.service.getDeviceTracks(deviceId, Number(hours) || 24);
    }
    @Get('alerts')
    @RequirePermissions(Permission.FLEET_MANAGE)
    getAlerts(
    @Param('organizationId')
    organizationId: string, 
    @CurrentUser()
    user: JwtPayload, 
    @Query('resolved')
    resolved?: string, 
    @Query('branchId')
    branchId?: string, 
    @Query('from')
    from?: string, 
    @Query('to')
    to?: string, 
    @Query('alertType')
    alertType?: string, 
    @Query('vehicleId')
    vehicleId?: string) {
        return this.service.getAlerts(organizationId, resolved === 'true', user, branchId, { from, to, alertType: alertType as import('@prisma/client').GpsAlertType | undefined, vehicleId });
    }
    @Get('fuel-locations')
    @Roles(...FLEET_VIEW_ROLES)
    @RequirePermissions(...FLEET_VIEW_PERMS)
    @ApiOperation({ summary: 'Yoqilg\'i quyish joylari' })
    listFuelLocations(
    @Param('organizationId')
    organizationId: string, 
    @CurrentUser()
    user: JwtPayload, 
    @Query('branchId')
    branchId?: string) {
        return this.service.listFuelLocations(organizationId, user, branchId);
    }
    @Get('fuel-locations/:id/visits')
    @Roles(...FLEET_VIEW_ROLES)
    @RequirePermissions(...FLEET_VIEW_PERMS)
    @ApiOperation({ summary: 'Yoqilg‘i joyiga kunlik kirishlar (mashina / vaqt)' })
    getFuelLocationVisits(
    @Param('organizationId')
    organizationId: string,
    @Param('id')
    id: string,
    @CurrentUser()
    user: JwtPayload,
    @Query('date')
    date?: string) {
        return this.service.getFuelLocationVisits(organizationId, id, user, date);
    }
    @Post('fuel-locations')
    @Roles(UserRole.DIRECTOR, UserRole.MODERATOR, UserRole.MECHANIC)
    @ApiOperation({ summary: 'Yoqilg\'i quyish joyi qo\'shish' })
    createFuelLocation(
    @Param('organizationId')
    organizationId: string, 
    @Body()
    dto: CreateFuelLocationDto) {
        return this.service.createFuelLocation(organizationId, dto);
    }
    @Patch('fuel-locations/:id')
    @Roles(UserRole.DIRECTOR, UserRole.MODERATOR, UserRole.MECHANIC)
    @ApiOperation({ summary: 'Yoqilg\'i quyish joyini tahrirlash' })
    updateFuelLocation(
    @Param('organizationId')
    organizationId: string, 
    @Param('id')
    id: string, 
    @Body()
    dto: UpdateFuelLocationDto) {
        return this.service.updateFuelLocation(organizationId, id, dto);
    }
    @Delete('fuel-locations/:id')
    @Roles(UserRole.DIRECTOR, UserRole.MODERATOR, UserRole.MECHANIC)
    @ApiOperation({ summary: 'Yoqilg\'i quyish joyini o\'chirish' })
    deleteFuelLocation(
    @Param('organizationId')
    organizationId: string, 
    @Param('id')
    id: string) {
        return this.service.deleteFuelLocation(organizationId, id);
    }
    @Get('practice-areas')
    @Roles(...FLEET_VIEW_ROLES)
    @RequirePermissions(...FLEET_VIEW_PERMS, Permission.SCHEDULE_MANAGE, Permission.SCHEDULE_VIEW)
    @ApiOperation({ summary: 'Mashq poligonlari' })
    listPracticeAreas(
    @Param('organizationId')
    organizationId: string,
    @CurrentUser()
    user: JwtPayload,
    @Query('branchId')
    branchId?: string) {
        return this.service.listPracticeAreas(organizationId, user, branchId);
    }
    @Post('practice-areas')
    @Roles(UserRole.DIRECTOR, UserRole.MODERATOR, UserRole.MECHANIC)
    @ApiOperation({ summary: 'Mashq poligoni qo\'shish' })
    createPracticeArea(
    @Param('organizationId')
    organizationId: string,
    @Body()
    dto: CreatePracticeAreaDto) {
        return this.service.createPracticeArea(organizationId, dto);
    }
    @Get('practice-areas/:id/approaches')
    @Roles(UserRole.DIRECTOR, UserRole.MODERATOR, UserRole.MECHANIC, UserRole.INSTRUCTOR, UserRole.SUPER_ADMIN)
    @RequirePermissions(Permission.FLEET_MANAGE, Permission.SCHEDULE_MANAGE)
    @ApiOperation({ summary: 'Poligonga yondashuv yo‘nalishlari (avto + muqobil)' })
    suggestApproaches(
    @Param('organizationId')
    organizationId: string,
    @Param('id')
    id: string,
    @Query('vehicleId')
    vehicleId?: string,
    @Query('startLat')
    startLat?: string,
    @Query('startLng')
    startLng?: string) {
        return this.service.suggestApproachesToPracticeArea(organizationId, id, {
            vehicleId,
            startLat: startLat != null ? Number(startLat) : undefined,
            startLng: startLng != null ? Number(startLng) : undefined,
        });
    }
    @Post('practice-areas/approaches')
    @RequirePermissions(Permission.FLEET_MANAGE, Permission.SCHEDULE_MANAGE)
    @ApiOperation({ summary: 'Tanlangan yondashuvni marshrut sifatida saqlash' })
    materializeApproach(
    @Param('organizationId')
    organizationId: string,
    @Body()
    dto: MaterializeApproachDto) {
        return this.service.materializeApproachRoute(organizationId, dto);
    }
    @Patch('practice-areas/:id')
    @Roles(UserRole.DIRECTOR, UserRole.MODERATOR, UserRole.MECHANIC)
    @ApiOperation({ summary: 'Mashq poligonini tahrirlash' })
    updatePracticeArea(
    @Param('organizationId')
    organizationId: string,
    @Param('id')
    id: string,
    @Body()
    dto: UpdatePracticeAreaDto) {
        return this.service.updatePracticeArea(organizationId, id, dto);
    }
    @Delete('practice-areas/:id')
    @Roles(UserRole.DIRECTOR, UserRole.MODERATOR, UserRole.MECHANIC)
    @ApiOperation({ summary: 'Mashq poligonini o\'chirish' })
    deletePracticeArea(
    @Param('organizationId')
    organizationId: string,
    @Param('id')
    id: string) {
        return this.service.deletePracticeArea(organizationId, id);
    }
    @Get('vehicles/:vehicleId/daily-stats')
    @RequirePermissions(Permission.FLEET_MANAGE)
    @ApiOperation({ summary: 'Kunlik masofa (km) va trek — GPS yoki telefon' })
    getVehicleDailyStats(
    @Param('organizationId')
    organizationId: string, 
    @Param('vehicleId')
    vehicleId: string, 
    @CurrentUser()
    user: JwtPayload, 
    @Query('date')
    date?: string) {
        return this.service.getVehicleDailyStats(organizationId, vehicleId, user, date);
    }
    @Get('vehicles/:vehicleId/history')
    @RequirePermissions(Permission.FLEET_MANAGE)
    @ApiOperation({ summary: 'Mashina tarixi (marshrutdan chiqish, yoqilg\'i)' })
    getVehicleHistory(
    @Param('organizationId')
    organizationId: string, 
    @Param('vehicleId')
    vehicleId: string, 
    @CurrentUser()
    user: JwtPayload, 
    @Query('from')
    from?: string, 
    @Query('to')
    to?: string, 
    @Query('eventType')
    eventType?: string) {
        return this.service.getVehicleHistory(organizationId, vehicleId, user, {
            from,
            to,
            eventType: eventType as import('@prisma/client').VehicleEventType | undefined,
        });
    }
    @Get('staff/:userId/fleet-events')
    @RequirePermissions(Permission.FLEET_MANAGE)
    @ApiOperation({ summary: 'Hodim avtopark voqealari tarixi' })
    getStaffFleetEvents(
    @Param('organizationId')
    organizationId: string, 
    @Param('userId')
    userId: string, 
    @CurrentUser()
    user: JwtPayload, 
    @Query('from')
    from?: string, 
    @Query('to')
    to?: string, 
    @Query('eventType')
    eventType?: string) {
        return this.service.getStaffFleetEvents(organizationId, userId, user, {
            from,
            to,
            eventType: eventType as import('@prisma/client').VehicleEventType | undefined,
        });
    }
    @Get('staff/:userId/monitoring-settings')
    @Roles(UserRole.DIRECTOR, UserRole.MODERATOR, UserRole.MECHANIC)
    @ApiOperation({ summary: 'Hodim kuzatuv sozlamalari' })
    getStaffMonitoringSettings(
    @Param('organizationId')
    organizationId: string, 
    @Param('userId')
    userId: string, 
    @CurrentUser()
    user: JwtPayload) {
        return this.service.getStaffMonitoringSettings(organizationId, userId, user);
    }
    @Patch('staff/:userId/monitoring-settings')
    @Roles(UserRole.DIRECTOR, UserRole.MODERATOR, UserRole.MECHANIC)
    @ApiOperation({ summary: 'Hodim kuzatuv sozlamalarini yangilash' })
    updateStaffMonitoringSettings(
    @Param('organizationId')
    organizationId: string, 
    @Param('userId')
    userId: string, 
    @Body()
    dto: UpdateStaffMonitoringSettingsDto, 
    @CurrentUser()
    user: JwtPayload) {
        return this.service.updateStaffMonitoringSettings(organizationId, userId, dto, user);
    }
    @Get('staff/:userId/daily-monitor')
    @Roles(UserRole.DIRECTOR, UserRole.MODERATOR, UserRole.MECHANIC, UserRole.INSTRUCTOR)
    @ApiOperation({ summary: 'Hodim kunlik kuzatuvi (km, tezlik, marshrut, yoqilg‘i)' })
    getStaffDailyMonitor(
    @Param('organizationId')
    organizationId: string, 
    @Param('userId')
    userId: string, 
    @CurrentUser()
    user: JwtPayload, 
    @Query('date')
    date?: string) {
        return this.service.getStaffDailyMonitor(organizationId, userId, user, date);
    }
    @Patch('alerts/:id/resolve')
    @Roles(UserRole.DIRECTOR, UserRole.MODERATOR, UserRole.MECHANIC)
    resolveAlert(
    @Param('organizationId')
    organizationId: string, 
    @Param('id')
    id: string) {
        return this.service.resolveAlert(organizationId, id);
    }
}
