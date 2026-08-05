import { Controller, Get, Post, Patch, Delete, Body, Param, Query } from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { Permission } from '@avtomaktab/shared';
import { SchedulesService } from './schedules.service';
import { CreateScheduleDto, UpdateScheduleDto } from './schedules.dto';
import { RequirePermissions } from '../common/decorators';
import { CurrentUser, JwtPayload } from '../common/current-user.decorator';
@ApiTags('schedules')
@ApiBearerAuth()
@Controller('schedules')
export class SchedulesController {
    constructor(private service: SchedulesService) { }
    @Post()
    @RequirePermissions(Permission.SCHEDULE_MANAGE)
    @ApiOperation({ summary: 'Dars jadvali yaratish (faqat tashkilotchilar)' })
    create(
    @Body()
    dto: CreateScheduleDto, 
    @CurrentUser()
    user: JwtPayload) {
        return this.service.create(dto, user);
    }
    @Get()
    @RequirePermissions(Permission.SCHEDULE_VIEW, Permission.SCHEDULE_MANAGE)
    @ApiOperation({ summary: 'Tashkilot dars jadvali (ixtiyoriy guruh/oy filtri)' })
    list(
    @CurrentUser()
    user: JwtPayload,
    @Query('groupId')
    groupId?: string,
    @Query('branchId')
    branchId?: string,
    @Query('from')
    from?: string,
    @Query('to')
    to?: string,
    @Query('lessonType')
    lessonType?: string) {
        return this.service.listForOrg(user, { groupId, branchId, from, to, lessonType });
    }
    @Get('group/:groupId')
    @RequirePermissions(Permission.SCHEDULE_VIEW, Permission.SCHEDULE_MANAGE)
    findByGroup(
    @Param('groupId')
    groupId: string, 
    @CurrentUser()
    user: JwtPayload, 
    @Query('branchId')
    branchId?: string,
    @Query('from')
    from?: string,
    @Query('to')
    to?: string) {
        return this.service.findByGroup(groupId, user, branchId, from, to);
    }
    @Get('instructor/:instructorId')
    @RequirePermissions(Permission.SCHEDULE_VIEW, Permission.SCHEDULE_MANAGE)
    findByInstructor(
    @Param('instructorId')
    instructorId: string, 
    @CurrentUser()
    user: JwtPayload, 
    @Query('from')
    from?: string, 
    @Query('to')
    to?: string) {
        return this.service.findByInstructor(instructorId, user, from, to);
    }
    @Get(':id')
    @RequirePermissions(Permission.SCHEDULE_VIEW, Permission.SCHEDULE_MANAGE)
    findOne(
    @Param('id')
    id: string, 
    @CurrentUser()
    user: JwtPayload) {
        return this.service.findOne(id, user);
    }
    @Patch(':id')
    @RequirePermissions(Permission.SCHEDULE_MANAGE)
    update(
    @Param('id')
    id: string, 
    @Body()
    dto: UpdateScheduleDto, 
    @CurrentUser()
    user: JwtPayload) {
        return this.service.update(id, dto, user);
    }
    @Delete(':id')
    @RequirePermissions(Permission.SCHEDULE_MANAGE)
    remove(
    @Param('id')
    id: string, 
    @CurrentUser()
    user: JwtPayload) {
        return this.service.remove(id, user);
    }
}
