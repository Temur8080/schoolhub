import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Permission } from '@avtomaktab/shared';
import { RequirePermissions } from '../common/decorators';
import { CurrentUser, JwtPayload } from '../common/current-user.decorator';
import { CreateStudentDto } from './students.dto';
import { RetrainingService } from './retraining.service';

@ApiTags('retraining')
@ApiBearerAuth()
@Controller('organizations/:organizationId/retraining')
export class RetrainingController {
    constructor(private service: RetrainingService) { }

    @Get('students')
    @RequirePermissions(Permission.STUDENTS_MANAGE, Permission.GROUPS_MANAGE)
    @ApiOperation({ summary: 'Qayta tayyorlash o‘quvchilari ro‘yxati' })
    list(
        @Param('organizationId') organizationId: string,
        @CurrentUser() user: JwtPayload,
        @Query('branchId') branchId?: string,
    ) {
        return this.service.list(organizationId, user, branchId);
    }

    @Post('students')
    @RequirePermissions(Permission.STUDENTS_MANAGE)
    @ApiOperation({ summary: 'Qayta tayyorlashga o‘quvchi qo‘shish (guruhsiz)' })
    add(
        @Param('organizationId') organizationId: string,
        @Body() dto: CreateStudentDto,
        @CurrentUser() user: JwtPayload,
    ) {
        return this.service.add(organizationId, dto, user);
    }
}
