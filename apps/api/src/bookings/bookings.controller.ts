import { Controller, Get, Post, Patch, Delete, Body, Param, Query } from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { Permission } from '@avtomaktab/shared';
import { BookingsService } from './bookings.service';
import { CreateBookingDto, CreateMonthlyPlanDto, CreatePracticalSessionDto, DeletePracticalSessionDto, UpdatePracticalSessionDto, PracticalLessonsQueryDto, QrAttendanceDto, SetAvailabilityDto, StudentLessonCheckDto, SubmitLessonReviewDto, MechanicSwapStudentDto, MechanicClearDepartureDto, MechanicDeparturesQueryDto, } from './bookings.dto';
import { Roles, RequirePermissions } from '../common/decorators';
import { CurrentUser, JwtPayload } from '../common/current-user.decorator';
@ApiTags('bookings')
@ApiBearerAuth()
@Controller()
export class BookingsController {
    constructor(private service: BookingsService) { }
    @Get('organizations/:organizationId/bookings/practical')
    @Roles(
        UserRole.MECHANIC,
        UserRole.DIRECTOR,
        UserRole.MODERATOR,
        UserRole.INSTRUCTOR,
        UserRole.THEORY_TEACHER,
        UserRole.REGISTRAR,
        UserRole.GROUP_LEADER,
        UserRole.ACCOUNTANT,
    )
    @RequirePermissions(Permission.SCHEDULE_VIEW, Permission.SCHEDULE_MANAGE)
    @ApiOperation({ summary: 'Amaliy mashg‘ulotlar (ko‘rish)' })
    getPracticalLessons(
    @Param('organizationId')
    organizationId: string, 
    @Query()
    query: PracticalLessonsQueryDto, 
    @CurrentUser()
    user: JwtPayload) {
        return this.service.getPracticalLessons(organizationId, query, user);
    }
    @Get('organizations/:organizationId/bookings/mechanic/departures')
    @Roles(UserRole.MECHANIC, UserRole.DIRECTOR, UserRole.MODERATOR)
    @RequirePermissions(Permission.VEHICLES_MANAGE)
    @ApiOperation({ summary: 'Mexanik: bugungi chiqishlar va o‘quvchilar' })
    mechanicDepartures(
    @Param('organizationId')
    organizationId: string,
    @Query()
    query: MechanicDeparturesQueryDto,
    @CurrentUser()
    user: JwtPayload) {
        return this.service.getMechanicDepartures(organizationId, query, user);
    }
    @Post('organizations/:organizationId/bookings/mechanic/swap-student')
    @Roles(UserRole.MECHANIC, UserRole.DIRECTOR, UserRole.MODERATOR)
    @RequirePermissions(Permission.VEHICLES_MANAGE)
    @ApiOperation({ summary: 'Mexanik: kelmagan o‘quvchini almashtirish' })
    mechanicSwapStudent(
    @Param('organizationId')
    organizationId: string,
    @Body()
    dto: MechanicSwapStudentDto,
    @CurrentUser()
    user: JwtPayload) {
        return this.service.mechanicSwapStudent(organizationId, dto, user);
    }
    @Get('organizations/:organizationId/bookings/group-leader/swaps')
    @Roles(
        UserRole.GROUP_LEADER,
        UserRole.DIRECTOR,
        UserRole.MODERATOR,
        UserRole.REGISTRAR,
        UserRole.MECHANIC,
        UserRole.INSTRUCTOR,
        UserRole.THEORY_TEACHER,
        UserRole.ACCOUNTANT,
    )
    @RequirePermissions(Permission.SCHEDULE_MANAGE)
    @ApiOperation({ summary: 'Jadval: kelmagan o‘quvchini almashtirish uchun slotlar' })
    groupLeaderSwaps(
    @Param('organizationId')
    organizationId: string,
    @Query()
    query: MechanicDeparturesQueryDto,
    @CurrentUser()
    user: JwtPayload) {
        return this.service.getGroupLeaderSwaps(organizationId, query, user);
    }
    @Post('organizations/:organizationId/bookings/group-leader/swap-student')
    @Roles(
        UserRole.GROUP_LEADER,
        UserRole.DIRECTOR,
        UserRole.MODERATOR,
        UserRole.REGISTRAR,
        UserRole.MECHANIC,
        UserRole.INSTRUCTOR,
        UserRole.THEORY_TEACHER,
        UserRole.ACCOUNTANT,
    )
    @RequirePermissions(Permission.SCHEDULE_MANAGE)
    @ApiOperation({ summary: 'Jadval: o‘quvchini almashtirish (faqat startAt dan oldin)' })
    groupLeaderSwapStudent(
    @Param('organizationId')
    organizationId: string,
    @Body()
    dto: MechanicSwapStudentDto,
    @CurrentUser()
    user: JwtPayload) {
        return this.service.groupLeaderSwapStudent(organizationId, dto, user);
    }
    @Post('organizations/:organizationId/bookings/mechanic/clear-departure')
    @Roles(UserRole.MECHANIC, UserRole.DIRECTOR, UserRole.MODERATOR)
    @RequirePermissions(Permission.VEHICLES_MANAGE)
    @ApiOperation({ summary: 'Mexanik: amaliy mashg‘ulotga chiqishga ruxsat' })
    mechanicClearDeparture(
    @Param('organizationId')
    organizationId: string,
    @Body()
    dto: MechanicClearDepartureDto,
    @CurrentUser()
    user: JwtPayload) {
        return this.service.mechanicClearDeparture(organizationId, dto, user);
    }
    @Get('organizations/:organizationId/bookings/availability')
    @RequirePermissions(Permission.SCHEDULE_MANAGE, Permission.WALK_IN_MANAGE)
    @ApiOperation({ summary: 'Vaqt oralig‘ida bo‘sh instruktor va mashinalar' })
    getResourceAvailability(
    @Param('organizationId')
    organizationId: string,
    @Query('startAt')
    startAt: string,
    @Query('endAt')
    endAt: string,
    @Query('excludeBookingIds')
    excludeBookingIds: string | undefined,
    @Query('excludeWalkInId')
    excludeWalkInId: string | undefined,
    @CurrentUser()
    user: JwtPayload) {
        return this.service.getResourceAvailability(organizationId, { startAt, endAt, excludeBookingIds, excludeWalkInId }, user);
    }
    @Get('organizations/:organizationId/bookings/slots')
    @Roles(UserRole.STUDENT, UserRole.DIRECTOR, UserRole.REGISTRAR, UserRole.GROUP_LEADER, UserRole.MODERATOR, UserRole.INSTRUCTOR, UserRole.THEORY_TEACHER, UserRole.ACCOUNTANT, UserRole.MECHANIC)
    @ApiOperation({ summary: 'Bo\'sh vaqt slotlari' })
    getSlots(
    @Query('instructorId')
    instructorId: string, 
    @Query('date')
    date: string, 
    @Query('vehicleId')
    vehicleId: string | undefined, 
    @Param('organizationId')
    organizationId: string, 
    @CurrentUser()
    user: JwtPayload) {
        return this.service.getAvailableSlots(organizationId, instructorId, date, user, vehicleId);
    }
    @Get('organizations/:organizationId/bookings/vehicle-day')
    @Roles(UserRole.STUDENT, UserRole.DIRECTOR, UserRole.REGISTRAR, UserRole.GROUP_LEADER, UserRole.MODERATOR, UserRole.INSTRUCTOR, UserRole.THEORY_TEACHER, UserRole.ACCOUNTANT, UserRole.MECHANIC)
    @ApiOperation({ summary: 'Mashinada kunlik kimlar band' })
    vehicleDay(
    @Param('organizationId')
    organizationId: string, 
    @Query('vehicleId')
    vehicleId: string, 
    @Query('date')
    date: string, 
    @CurrentUser()
    user: JwtPayload) {
        return this.service.getVehicleDayOccupancy(organizationId, vehicleId, date, user);
    }
    @Post('organizations/:organizationId/bookings')
    @Roles(UserRole.STUDENT, UserRole.DIRECTOR, UserRole.REGISTRAR, UserRole.MODERATOR, UserRole.GROUP_LEADER, UserRole.INSTRUCTOR, UserRole.THEORY_TEACHER, UserRole.ACCOUNTANT, UserRole.MECHANIC)
    @ApiOperation({ summary: 'Amaliy dars band qilish (o‘quvchi yoki tashkilotchi)' })
    create(
    @Param('organizationId')
    organizationId: string, 
    @Body()
    dto: CreateBookingDto, 
    @CurrentUser()
    user: JwtPayload) {
        return this.service.createBooking(organizationId, dto, user);
    }
    @Get('organizations/:organizationId/bookings/practical/create-window')
    @Roles(
        UserRole.MECHANIC,
        UserRole.DIRECTOR,
        UserRole.MODERATOR,
        UserRole.INSTRUCTOR,
        UserRole.REGISTRAR,
        UserRole.GROUP_LEADER,
    )
    @RequirePermissions(Permission.SCHEDULE_MANAGE)
    @ApiOperation({ summary: 'Amaliy dars qo‘shish vaqt chegarasi (ochiqmi / yopiqmi)' })
    getPracticalCreateWindow(
    @Param('organizationId')
    organizationId: string, 
    @CurrentUser()
    user: JwtPayload) {
        return this.service.getPracticalCreateWindow(organizationId, user);
    }
    @Post('organizations/:organizationId/bookings/session')
    @Roles(
        UserRole.MECHANIC,
        UserRole.DIRECTOR,
        UserRole.MODERATOR,
        UserRole.INSTRUCTOR,
        UserRole.REGISTRAR,
        UserRole.GROUP_LEADER,
    )
    @RequirePermissions(Permission.SCHEDULE_MANAGE)
    @ApiOperation({ summary: 'Bir slotda bir nechta o‘quvchi + marshrut' })
    createSession(
    @Param('organizationId')
    organizationId: string, 
    @Body()
    dto: CreatePracticalSessionDto, 
    @CurrentUser()
    user: JwtPayload) {
        return this.service.createPracticalSession(organizationId, dto, user);
    }
    @Patch('organizations/:organizationId/bookings/session')
    @Roles(
        UserRole.MECHANIC,
        UserRole.DIRECTOR,
        UserRole.MODERATOR,
        UserRole.INSTRUCTOR,
        UserRole.REGISTRAR,
        UserRole.GROUP_LEADER,
    )
    @RequirePermissions(Permission.SCHEDULE_MANAGE)
    @ApiOperation({ summary: 'Amaliy mashg‘ulotni tahrirlash' })
    updateSession(
    @Param('organizationId')
    organizationId: string,
    @Body()
    dto: UpdatePracticalSessionDto,
    @CurrentUser()
    user: JwtPayload) {
        return this.service.updatePracticalSession(organizationId, dto, user);
    }
    @Delete('organizations/:organizationId/bookings/session')
    @Roles(
        UserRole.MECHANIC,
        UserRole.DIRECTOR,
        UserRole.MODERATOR,
        UserRole.INSTRUCTOR,
        UserRole.REGISTRAR,
        UserRole.GROUP_LEADER,
    )
    @RequirePermissions(Permission.SCHEDULE_MANAGE)
    @ApiOperation({ summary: 'Amaliy mashg‘ulotni o‘chirish' })
    deleteSession(
    @Param('organizationId')
    organizationId: string,
    @Body()
    dto: DeletePracticalSessionDto,
    @CurrentUser()
    user: JwtPayload) {
        return this.service.deletePracticalSession(organizationId, dto.bookingIds, user);
    }
    @Post('organizations/:organizationId/bookings/monthly-plan')
    @Roles(
        UserRole.MECHANIC,
        UserRole.DIRECTOR,
        UserRole.MODERATOR,
        UserRole.INSTRUCTOR,
        UserRole.REGISTRAR,
        UserRole.GROUP_LEADER,
    )
    @RequirePermissions(Permission.SCHEDULE_MANAGE)
    @ApiOperation({ summary: 'Oylik amaliy grafik (tanlangan kunlar)' })
    createMonthlyPlan(
    @Param('organizationId')
    organizationId: string, 
    @Body()
    dto: CreateMonthlyPlanDto, 
    @CurrentUser()
    user: JwtPayload) {
        return this.service.createMonthlyPlan(organizationId, dto, user);
    }
    @Get('app/student/lessons')
    @Roles(UserRole.STUDENT)
    @ApiOperation({ summary: 'O‘quvchi amaliy va nazariy darslari' })
    studentLessons(
    @CurrentUser()
    user: JwtPayload, 
    @Query('from')
    from?: string, 
    @Query('to')
    to?: string) {
        return this.service.getStudentLessons(user, from, to);
    }
    @Post('app/student/lessons/:scheduleId/check-in')
    @Roles(UserRole.STUDENT)
    @ApiOperation({ summary: 'O‘quvchi keldi' })
    studentCheckIn(
    @Param('scheduleId')
    scheduleId: string, 
    @Body()
    dto: StudentLessonCheckDto, 
    @CurrentUser()
    user: JwtPayload) {
        return this.service.studentCheckIn(scheduleId, user, dto);
    }
    @Post('app/student/lessons/:scheduleId/check-out')
    @Roles(UserRole.STUDENT)
    @ApiOperation({ summary: 'O‘quvchi ketdi' })
    studentCheckOut(
    @Param('scheduleId')
    scheduleId: string, 
    @Body()
    dto: StudentLessonCheckDto, 
    @CurrentUser()
    user: JwtPayload) {
        return this.service.studentCheckOut(scheduleId, user, dto);
    }
    @Get('students/:studentId/bookings')
    @Roles(UserRole.STUDENT, UserRole.DIRECTOR, UserRole.REGISTRAR, UserRole.INSTRUCTOR, UserRole.GROUP_LEADER, UserRole.MODERATOR, UserRole.THEORY_TEACHER, UserRole.ACCOUNTANT)
    getStudentBookings(
    @Param('studentId')
    studentId: string, 
    @CurrentUser()
    user: JwtPayload) {
        return this.service.getStudentBookings(studentId, user);
    }
    @Get('instructors/:instructorId/bookings')
    @RequirePermissions(Permission.SCHEDULE_VIEW, Permission.SCHEDULE_MANAGE)
    getInstructorBookings(
    @Param('instructorId')
    instructorId: string, 
    @CurrentUser()
    user: JwtPayload, 
    @Query('from')
    from?: string, 
    @Query('to')
    to?: string) {
        return this.service.getInstructorBookings(instructorId, user, from, to);
    }
    @Post('instructors/:instructorId/availability')
    @Roles(UserRole.INSTRUCTOR, UserRole.DIRECTOR)
    setAvailability(
    @Param('instructorId')
    instructorId: string, 
    @Body()
    dto: SetAvailabilityDto, 
    @CurrentUser()
    user: JwtPayload) {
        return this.service.setAvailability(instructorId, dto, user);
    }
    @Get('instructors/:instructorId/availability')
    @Roles(UserRole.INSTRUCTOR, UserRole.DIRECTOR, UserRole.STUDENT, UserRole.REGISTRAR, UserRole.MODERATOR, UserRole.GROUP_LEADER)
    getAvailability(
    @Param('instructorId')
    instructorId: string, 
    @CurrentUser()
    user: JwtPayload) {
        return this.service.getAvailability(instructorId, user);
    }
    @Post('bookings/:bookingId/review')
    @Roles(UserRole.STUDENT)
    @ApiOperation({ summary: 'Yakunlangan dars uchun instruktorni baholash' })
    submitReview(
    @Param('bookingId')
    bookingId: string, 
    @Body()
    dto: SubmitLessonReviewDto, 
    @CurrentUser()
    user: JwtPayload) {
        return this.service.submitReview(bookingId, dto, user);
    }
    @Post('app/student/lessons/:scheduleId/review')
    @Roles(UserRole.STUDENT)
    @ApiOperation({ summary: 'Yakunlangan amaliy yoki nazariy darsni baholash' })
    submitScheduleReview(
    @Param('scheduleId')
    scheduleId: string,
    @Body()
    dto: SubmitLessonReviewDto,
    @CurrentUser()
    user: JwtPayload) {
        return this.service.submitScheduleReview(scheduleId, dto, user);
    }
    @Post('attendance/qr')
    @Roles(UserRole.INSTRUCTOR)
    @ApiOperation({ summary: 'QR kod orqali davomat' })
    qrAttendance(
    @Body()
    dto: QrAttendanceDto, 
    @CurrentUser()
    user: JwtPayload) {
        return this.service.verifyQrAttendance(dto.scheduleId, dto.qrCode, dto.studentId, user.sub);
    }
}
