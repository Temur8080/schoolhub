import { Controller, Get, Post, Patch, Delete, Body, Param, Query } from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { Permission } from '@avtomaktab/shared';
import { VehiclesService } from './vehicles.service';
import { AddLicenseCategoryDto, CreateVehicleDto, CreateVehicleServiceRecordDto, SetLicenseCategoryPriceDto, UpdateVehicleDto, UpdateVehicleFuelRefillDto } from './vehicles.dto';
import { Roles, RequirePermissions } from '../common/decorators';
import { CurrentUser, JwtPayload } from '../common/current-user.decorator';

@ApiTags('license-categories')
@ApiBearerAuth()
@Controller('organizations/:organizationId/license-categories')
export class LicenseCategoriesController {
    constructor(private service: VehiclesService) { }

    @Get()
    @Roles(
        UserRole.DIRECTOR,
        UserRole.MODERATOR,
        UserRole.REGISTRAR,
        UserRole.INSTRUCTOR,
        UserRole.GROUP_LEADER,
        UserRole.THEORY_TEACHER,
        UserRole.MECHANIC,
        UserRole.ACCOUNTANT,
    )
    @ApiOperation({ summary: 'Tashkilot haydovchilik toifalari' })
    list(
    @Param('organizationId')
    organizationId: string) {
        return this.service.getLicenseCategories(organizationId);
    }

    @Post()
    @Roles(UserRole.DIRECTOR, UserRole.MODERATOR)
    @ApiOperation({ summary: 'Yangi toifa qo‘shish (masalan BC, B1)' })
    add(
    @Param('organizationId')
    organizationId: string, 
    @Body()
    dto: AddLicenseCategoryDto) {
        return this.service.addLicenseCategory(organizationId, dto);
    }

    @Patch('prices')
    @Roles(UserRole.DIRECTOR, UserRole.MODERATOR)
    @ApiOperation({ summary: 'Toifa kurs narxini belgilash' })
    setPrice(
    @Param('organizationId')
    organizationId: string,
    @Body()
    dto: SetLicenseCategoryPriceDto) {
        return this.service.setLicenseCategoryPrice(organizationId, dto);
    }

    @Delete(':category')
    @Roles(UserRole.DIRECTOR, UserRole.MODERATOR)
    @ApiOperation({ summary: 'Toifani olib tashlash' })
    remove(
    @Param('organizationId')
    organizationId: string,
    @Param('category')
    category: string) {
        return this.service.removeLicenseCategory(organizationId, category);
    }
}

@ApiTags('vehicles')
@ApiBearerAuth()
@Controller('organizations/:organizationId/vehicles')
export class VehiclesController {
    constructor(private service: VehiclesService) { }
    @Post()
    @Roles(UserRole.DIRECTOR, UserRole.MODERATOR, UserRole.MECHANIC)
    @RequirePermissions(Permission.VEHICLES_MANAGE)
    create(
    @Param('organizationId')
    organizationId: string, 
    @Body()
    dto: CreateVehicleDto) {
        return this.service.create(organizationId, dto);
    }
    @Get()
    @RequirePermissions(Permission.FLEET_MANAGE, Permission.VEHICLES_MANAGE)
    findAll(
    @Param('organizationId')
    organizationId: string, 
    @CurrentUser()
    user: JwtPayload, 
    @Query('branchId')
    branchId?: string) {
        return this.service.findAll(organizationId, user, branchId);
    }

    @Get('service-records')
    @Roles(UserRole.DIRECTOR, UserRole.MODERATOR, UserRole.MECHANIC)
    @RequirePermissions(Permission.VEHICLES_MANAGE, Permission.FLEET_MANAGE)
    @ApiOperation({ summary: 'Yoqilg‘i / km / ta’mir yozuvlari' })
    listServiceRecords(
    @Param('organizationId')
    organizationId: string,
    @Query('vehicleId')
    vehicleId?: string,
    @Query('kind')
    kind?: string,
    @Query('limit')
    limit?: string) {
        return this.service.listServiceRecords(organizationId, {
            vehicleId,
            kind,
            limit: limit ? Number(limit) : undefined,
        });
    }

    @Post(':id/service-records')
    @Roles(UserRole.DIRECTOR, UserRole.MODERATOR, UserRole.MECHANIC)
    @RequirePermissions(Permission.VEHICLES_MANAGE)
    @ApiOperation({ summary: 'Yoqilg‘i, km yoki ta’mir yozuvi qo‘shish' })
    createServiceRecord(
    @Param('organizationId')
    organizationId: string,
    @Param('id')
    id: string,
    @Body()
    dto: CreateVehicleServiceRecordDto,
    @CurrentUser()
    user: JwtPayload) {
        return this.service.createServiceRecord(organizationId, id, dto, user.sub);
    }

    @Patch(':id/fuel-refill-settings')
    @Roles(UserRole.DIRECTOR, UserRole.MODERATOR, UserRole.MECHANIC)
    @RequirePermissions(Permission.VEHICLES_MANAGE, Permission.FLEET_MANAGE)
    @ApiOperation({ summary: 'Yoqilg‘i quyish oralig‘i (km) sozlamasi' })
    updateFuelRefillSettings(
    @Param('organizationId')
    organizationId: string,
    @Param('id')
    id: string,
    @Body()
    dto: UpdateVehicleFuelRefillDto) {
        return this.service.updateFuelRefillSettings(organizationId, id, dto);
    }

    @Delete('service-records/:recordId')
    @Roles(UserRole.DIRECTOR, UserRole.MODERATOR, UserRole.MECHANIC)
    @RequirePermissions(Permission.VEHICLES_MANAGE)
    deleteServiceRecord(
    @Param('organizationId')
    organizationId: string,
    @Param('recordId')
    recordId: string) {
        return this.service.deleteServiceRecord(organizationId, recordId);
    }

    @Get(':id')
    @RequirePermissions(Permission.FLEET_MANAGE, Permission.VEHICLES_MANAGE)
    findOne(
    @Param('id')
    id: string) {
        return this.service.findOne(id);
    }
    @Patch(':id')
    @Roles(UserRole.DIRECTOR, UserRole.MODERATOR, UserRole.MECHANIC, UserRole.INSTRUCTOR)
    update(
    @Param('id')
    id: string, 
    @Body()
    dto: UpdateVehicleDto) {
        return this.service.update(id, dto);
    }
    @Delete(':id')
    @Roles(UserRole.DIRECTOR, UserRole.MODERATOR, UserRole.MECHANIC)
    @RequirePermissions(Permission.VEHICLES_MANAGE, Permission.FLEET_MANAGE)
    @ApiOperation({ summary: 'Mashinani o\'chirish' })
    remove(
    @Param('id')
    id: string) {
        return this.service.remove(id);
    }
}
