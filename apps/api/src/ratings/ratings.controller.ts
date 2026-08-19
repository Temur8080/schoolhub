import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { Roles } from '../common/decorators';
import { CurrentUser, JwtPayload } from '../common/current-user.decorator';
import { RatingsService } from './ratings.service';
import { NotifyStudentsDto, SubmitStaffRatingDto } from './ratings.dto';

@ApiTags('ratings')
@ApiBearerAuth()
@Controller()
export class RatingsController {
    constructor(private service: RatingsService) { }

    @Get('app/ratings/me')
    @ApiOperation({ summary: 'O‘z reytingim (dars + hodim baholari)' })
    myRating(@CurrentUser() user: JwtPayload) {
        return this.service.myRating(user);
    }

    @Get('app/ratings/staff')
    @Roles(
        UserRole.DIRECTOR,
        UserRole.MODERATOR,
        UserRole.SUPER_ADMIN,
        UserRole.INSTRUCTOR,
        UserRole.THEORY_TEACHER,
        UserRole.GROUP_LEADER,
        UserRole.REGISTRAR,
        UserRole.ACCOUNTANT,
        UserRole.MECHANIC,
    )
    @ApiOperation({ summary: 'Hodimlar reytingi' })
    listStaff(@CurrentUser() user: JwtPayload) {
        return this.service.listStaff(user);
    }

    @Post('app/ratings/staff/:userId')
    @Roles(UserRole.DIRECTOR, UserRole.MODERATOR, UserRole.SUPER_ADMIN)
    @ApiOperation({ summary: 'Hodimni 10 ballik tizimda baholash' })
    rateStaff(
        @Param('userId') userId: string,
        @Body() dto: SubmitStaffRatingDto,
        @CurrentUser() user: JwtPayload,
    ) {
        return this.service.rateStaff(userId, dto, user);
    }

    @Get('app/teacher/students')
    @Roles(
        UserRole.INSTRUCTOR,
        UserRole.THEORY_TEACHER,
        UserRole.GROUP_LEADER,
        UserRole.DIRECTOR,
        UserRole.MODERATOR,
        UserRole.SUPER_ADMIN,
    )
    @ApiOperation({ summary: 'O‘qituvchining o‘quvchilari' })
    myStudents(@CurrentUser() user: JwtPayload) {
        return this.service.myStudents(user);
    }

    @Post('app/teacher/notify-students')
    @Roles(
        UserRole.INSTRUCTOR,
        UserRole.THEORY_TEACHER,
        UserRole.GROUP_LEADER,
        UserRole.DIRECTOR,
        UserRole.MODERATOR,
        UserRole.SUPER_ADMIN,
    )
    @ApiOperation({ summary: 'O‘quvchilarga bildirishnoma' })
    notifyStudents(
        @Body() dto: NotifyStudentsDto,
        @CurrentUser() user: JwtPayload,
    ) {
        return this.service.notifyStudents(dto, user);
    }
}
