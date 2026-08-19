import { Controller, Get, Post, Patch, Body, Param, Query } from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { Permission } from '@avtomaktab/shared';
import { BranchesService } from './branches.service';
import { CreateBranchDto, UpdateBranchDto } from './branches.dto';
import { Roles, RequirePermissions } from '../common/decorators';
import { CurrentUser, JwtPayload } from '../common/current-user.decorator';
@ApiTags('branches')
@ApiBearerAuth()
@Controller('organizations/:organizationId/branches')
export class BranchesController {
    constructor(private service: BranchesService) { }
    @Post()
    @Roles(UserRole.SUPER_ADMIN)
    @RequirePermissions(Permission.PLATFORM_ALL)
    @ApiOperation({ summary: 'Filial yaratish (faqat Super Admin)' })
    create(
    @Param('organizationId')
    organizationId: string, 
    @Body()
    dto: CreateBranchDto, 
    @CurrentUser()
    user: JwtPayload) {
        return this.service.create(organizationId, dto, user);
    }
    @Get()
    @ApiOperation({ summary: "Filiallar ro'yxati" })
    findAll(
    @Param('organizationId')
    organizationId: string, 
    @CurrentUser()
    user: JwtPayload, 
    @Query('includeInactive')
    includeInactive?: string) {
        return this.service.findByOrg(organizationId, user, includeInactive === 'true');
    }
    @Get(':id')
    findOne(
    @Param('id')
    id: string) {
        return this.service.findOne(id);
    }
    @Patch(':id')
    @Roles(UserRole.SUPER_ADMIN, UserRole.DIRECTOR)
    @RequirePermissions(Permission.STAFF_MANAGE)
    update(
    @Param('organizationId')
    organizationId: string, 
    @Param('id')
    id: string, 
    @Body()
    dto: UpdateBranchDto, 
    @CurrentUser()
    user: JwtPayload) {
        return this.service.update(organizationId, id, dto, user);
    }
}
