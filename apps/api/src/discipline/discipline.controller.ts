import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { Roles } from '../common/decorators';
import { CurrentUser, JwtPayload } from '../common/current-user.decorator';
import { DisciplineService } from './discipline.service';
import { IssueDisciplineDto, RevokeDisciplineDto } from './discipline.dto';

const STAFF = [
    UserRole.CLASS_TEACHER,
    UserRole.DIRECTOR,
    UserRole.MODERATOR,
    UserRole.SUPER_ADMIN,
] as const;

@ApiTags('discipline')
@ApiBearerAuth()
@Controller()
export class DisciplineController {
    constructor(private service: DisciplineService) {}

    @Get('app/student/standing')
    @Roles(UserRole.STUDENT)
    @ApiOperation({ summary: 'O‘quvchi intizom holati (10 ball)' })
    myStanding(@CurrentUser() user: JwtPayload) {
        return this.service.myStanding(user);
    }

    @Get('app/staff/students/standing')
    @Roles(...STAFF)
    @ApiOperation({ summary: 'O‘quvchilar intizom ro‘yxati' })
    list(@CurrentUser() user: JwtPayload) {
        return this.service.listForStaff(user);
    }

    @Get('app/staff/students/:studentId/standing')
    @Roles(...STAFF)
    @ApiOperation({ summary: 'O‘quvchi intizom holati (xodim)' })
    one(@Param('studentId') studentId: string, @CurrentUser() user: JwtPayload) {
        return this.service.standingForStaff(studentId, user);
    }

    @Post('app/staff/students/:studentId/discipline')
    @Roles(...STAFF)
    @ApiOperation({ summary: 'Ogohlantirish yoki jazo (1–3 ball)' })
    issue(
        @Param('studentId') studentId: string,
        @Body() dto: IssueDisciplineDto,
        @CurrentUser() user: JwtPayload,
    ) {
        return this.service.issue(studentId, dto, user);
    }

    @Post('app/staff/discipline/:eventId/revoke')
    @Roles(...STAFF)
    @ApiOperation({ summary: 'Intizom yozuvini bekor qilish' })
    revoke(
        @Param('eventId') eventId: string,
        @Body() dto: RevokeDisciplineDto,
        @CurrentUser() user: JwtPayload,
    ) {
        return this.service.revoke(eventId, dto.reason, user);
    }
}
