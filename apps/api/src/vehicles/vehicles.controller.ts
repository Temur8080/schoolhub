import { Controller, Get, Post, Patch, Delete, Body, Param, Query } from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { Permission } from '@avtomaktab/shared';
import { VehiclesService } from './vehicles.service';
import { AddLicenseCategoryDto, CreateVehicleDto, UpdateVehicleDto } from './vehicles.dto';
import { Roles, RequirePermissions } from '../common/decorators';
import { CurrentUser, JwtPayload } from '../common/current-user.decorator';

@ApiTags('license-categories')
@ApiBearerAuth()
@Controller('organizations/:organizationId/license-categories')
export class LicenseCategoriesController {
    constructor(private service: VehiclesService) { }

    @Get()
    @Roles(UserRole.DIRECTOR, UserRole.MODERATOR, UserRole.REGISTRAR, UserRole.INSTRUCTOR, UserRole.GROUP_LEADER, UserRole.THEORY_TEACHER)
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
}

@ApiTags('vehicles')
@ApiBearerAuth()
@Controller('organizations/:organizationId/vehicles')
export class VehiclesController {
    constructor(private service: VehiclesService) { }
    @Post()
    @Roles(UserRole.DIRECTOR, UserRole.MODERATOR)
    create(
    @Param('organizationId')
    organizationId: string, 
    @Body()
    dto: CreateVehicleDto) {
        return this.service.create(organizationId, dto);
    }
    @Get()
    @RequirePermissions(Permission.FLEET_MANAGE)
    findAll(
    @Param('organizationId')
    organizationId: string, 
    @CurrentUser()
    user: JwtPayload, 
    @Query('branchId')
    branchId?: string) {
        return this.service.findAll(organizationId, user, branchId);
    }
    @Get(':id')
    findOne(
    @Param('id')
    id: string) {
        return this.service.findOne(id);
    }
    @Patch(':id')
    @Roles(UserRole.DIRECTOR, UserRole.MODERATOR, UserRole.INSTRUCTOR)
    update(
    @Param('id')
    id: string, 
    @Body()
    dto: UpdateVehicleDto) {
        return this.service.update(id, dto);
    }
    @Delete(':id')
    @Roles(UserRole.DIRECTOR, UserRole.MODERATOR)
    @ApiOperation({ summary: 'Mashinani o\'chirish' })
    remove(
    @Param('id')
    id: string) {
        return this.service.remove(id);
    }
}
