import { Controller, Get, Param, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags, } from '@nestjs/swagger';
import type { Response } from 'express';
import { UserRole } from '@prisma/client';
import { Roles } from '../common/decorators';
import { CurrentUser, JwtPayload } from '../common/current-user.decorator';
import { LocationsService } from './locations.service';
@ApiTags('locations')
@ApiBearerAuth()
@Controller('app')
export class LocationsController {
    constructor(private service: LocationsService) { }
    @Get('group-leader/today')
    @Roles(UserRole.CLASS_TEACHER)
    @ApiOperation({
        summary: 'Sinf rahbari: ish vaqti, bugungi darslar va davomat, qarzdorlar',
    })
    async leaderToday(
    @CurrentUser()
    user: JwtPayload, 
    @Res({ passthrough: true })
    response: Response) {
        response.setHeader('Cache-Control', 'private, no-store');
        return this.service.getLeaderToday(user);
    }
    @Get('group-leader/students/:studentId/finance')
    @Roles(UserRole.CLASS_TEACHER)
    @ApiOperation({
        summary: 'Sinf rahbari: o‘quvchi qarzdorligi va to‘lovlar tarixi',
    })
    async leaderStudentFinance(
    @CurrentUser()
    user: JwtPayload, 
    @Param('studentId')
    studentId: string, 
    @Res({ passthrough: true })
    response: Response) {
        response.setHeader('Cache-Control', 'private, no-store');
        return this.service.getLeaderStudentFinance(user, studentId);
    }
}
