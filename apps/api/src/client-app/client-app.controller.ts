import { BadRequestException, Body, Controller, Get, Param, Post, Res, StreamableFile, UploadedFile, UseInterceptors, } from '@nestjs/common';
import { ApiBearerAuth, ApiConsumes, ApiOperation, ApiTags, } from '@nestjs/swagger';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { UserRole } from '@prisma/client';
import { Public, Roles } from '../common/decorators';
import { CurrentUser, JwtPayload } from '../common/current-user.decorator';
import { UsersService } from '../users/users.service';
import { VehiclesService } from '../vehicles/vehicles.service';
import { AuthService } from '../auth/auth.service';
import { TelematicsService } from '../telematics/telematics.service';
import { InstructorLocationDto } from '../telematics/telematics.dto';
import { StudentsService, STAFF_REFERRAL_ROLES } from '../students/students.service';
import { UploadDocumentDto, StaffReferralStudentDto } from '../students/students.dto';
import { PaymentsService } from '../payments/payments.service';
import { InitiateStudentPaymentDto } from '../payments/payments.dto';
@ApiTags('app')
@ApiBearerAuth()
@Controller('app')
export class ClientAppController {
    constructor(private users: UsersService, private vehiclesService: VehiclesService, private auth: AuthService, private telematics: TelematicsService, private students: StudentsService, private payments: PaymentsService) { }
    @Get('mobile-version')
    @Public()
    @ApiOperation({ summary: 'Mobil ilova versiyasi va do‘kon havolalari' })
    mobileVersion() {
        const latestBuild = Number(process.env.MOBILE_LATEST_BUILD ?? 7);
        const minBuild = Number(process.env.MOBILE_MIN_BUILD ?? 1);
        return {
            latestVersion: process.env.MOBILE_LATEST_VERSION ?? '1.0.1',
            latestBuild: Number.isFinite(latestBuild) ? latestBuild : 7,
            minBuild: Number.isFinite(minBuild) ? minBuild : 1,
            androidStoreUrl: process.env.MOBILE_ANDROID_STORE_URL ??
                'https://play.google.com/store/apps/details?id=uz.mcontrol.mobile',
            iosStoreUrl: process.env.MOBILE_IOS_STORE_URL ??
                'https://apps.apple.com/app/id6806567814',
        };
    }
    @Get('me')
    @ApiOperation({ summary: 'Joriy foydalanuvchi (mobil)' })
    me(
    @CurrentUser()
    user: JwtPayload) {
        return this.auth.getProfile(user.sub);
    }
    @Get('license-categories')
    @Roles(...STAFF_REFERRAL_ROLES, UserRole.MECHANIC)
    @ApiOperation({ summary: 'Tashkilot haydovchilik toifalari (mobil)' })
    licenseCategories(
    @CurrentUser()
    user: JwtPayload) {
        if (!user.organizationId) {
            return { defaults: [], categories: [] };
        }
        return this.vehiclesService.getLicenseCategories(user.organizationId);
    }
    @Get('staff/student-referrals')
    @Roles(...STAFF_REFERRAL_ROLES)
    @ApiOperation({ summary: 'Men olib kelgan o‘quvchilar (bonus)' })
    myStudentReferrals(
    @CurrentUser()
    user: JwtPayload) {
        return this.students.listMyReferrals(user);
    }
    @Post('staff/student-referrals')
    @Roles(...STAFF_REFERRAL_ROLES)
    @ApiOperation({ summary: 'O‘qishga yozish — o‘quvchini olib kelish' })
    createStudentReferral(
    @CurrentUser()
    user: JwtPayload, 
    @Body()
    dto: StaffReferralStudentDto) {
        return this.students.createStaffReferral(user, dto);
    }
    @Post('staff/student-referrals/:studentId/documents')
    @Roles(...STAFF_REFERRAL_ROLES)
    @ApiConsumes('multipart/form-data')
    @UseInterceptors(FileInterceptor('file', {
        limits: { fileSize: 20 * 1024 * 1024, files: 1 },
    }))
    @ApiOperation({ summary: 'Olib kelgan o‘quvchi hujjatini yuklash' })
    uploadReferralDocument(
    @CurrentUser()
    user: JwtPayload, 
    @Param('studentId')
    studentId: string, 
    @Body()
    dto: UploadDocumentDto, 
    @UploadedFile()
    file: Express.Multer.File | undefined) {
        return this.students.addDocument(studentId, dto, file, user, user.organizationId ?? undefined);
    }
    @Get('instructors')
    @Roles(UserRole.STUDENT, UserRole.INSTRUCTOR, UserRole.DIRECTOR, UserRole.MODERATOR, UserRole.REGISTRAR, UserRole.GROUP_LEADER, UserRole.THEORY_TEACHER, UserRole.MECHANIC, UserRole.PRACTICE_DESK)
    @ApiOperation({ summary: 'Tashkilot instruktorlari (mobil bandlov)' })
    instructors(
    @CurrentUser()
    user: JwtPayload) {
        if (!user.organizationId) {
            return [];
        }
        return this.users.findInstructorsForApp(user.organizationId, user);
    }
    @Get('teachers')
    @Roles(UserRole.DIRECTOR, UserRole.MODERATOR, UserRole.REGISTRAR, UserRole.GROUP_LEADER, UserRole.THEORY_TEACHER, UserRole.INSTRUCTOR, UserRole.MECHANIC)
    @ApiOperation({ summary: 'Nazariy o‘qituvchilar (jadval)' })
    teachers(
    @CurrentUser()
    user: JwtPayload) {
        if (!user.organizationId) {
            return [];
        }
        return this.users.findTheoryTeachersForApp(user.organizationId, user);
    }
    @Get('vehicles')
    @Roles(UserRole.STUDENT, UserRole.INSTRUCTOR, UserRole.DIRECTOR, UserRole.MODERATOR, UserRole.REGISTRAR, UserRole.GROUP_LEADER, UserRole.MECHANIC, UserRole.PRACTICE_DESK)
    @ApiOperation({ summary: 'Tashkilot avtomobillari (mobil bandlov)' })
    listVehicles(
    @CurrentUser()
    user: JwtPayload) {
        if (!user.organizationId) {
            return [];
        }
        return this.vehiclesService.findAll(user.organizationId, user);
    }
    @Get('staff/gps-tracking')
    @Roles(UserRole.DIRECTOR, UserRole.MODERATOR, UserRole.REGISTRAR, UserRole.GROUP_LEADER, UserRole.ACCOUNTANT, UserRole.THEORY_TEACHER, UserRole.INSTRUCTOR, UserRole.MECHANIC)
    @ApiOperation({ summary: 'Hodim GPS hozir kerakmi (ish/dars oynasi)' })
    staffGpsTracking(
    @CurrentUser()
    user: JwtPayload) {
        if (!user.organizationId) {
            return { trackingRequired: false, reason: 'off' };
        }
        return this.telematics.getStaffGpsWindow(user.organizationId, user.sub);
    }
    @Post(['instructor/location', 'staff/location'])
    @Roles(UserRole.DIRECTOR, UserRole.MODERATOR, UserRole.REGISTRAR, UserRole.GROUP_LEADER, UserRole.ACCOUNTANT, UserRole.THEORY_TEACHER, UserRole.INSTRUCTOR, UserRole.MECHANIC)
    @ApiOperation({ summary: 'Hodim jonli joylashuvi (web xaritada real-time)' })
    instructorLocation(
    @CurrentUser()
    user: JwtPayload, 
    @Body()
    dto: InstructorLocationDto) {
        if (!user.organizationId) {
            return { ok: false };
        }
        return this.telematics.updateStaffLocation(user.sub, user.organizationId, dto);
    }
    @Get('instructor/drive-today')
    @Roles(UserRole.INSTRUCTOR)
    @ApiOperation({
        summary: 'Instruktor: tezlik, kunlik km, marshrut, yoqilg‘i masofasi, bugungi o‘quvchilar',
    })
    instructorDriveToday(
    @CurrentUser()
    user: JwtPayload) {
        return this.telematics.getInstructorDriveToday(user);
    }
    @Get('student/documents')
    @Roles(UserRole.STUDENT)
    @ApiOperation({ summary: 'O‘quvchining shaxsiy hujjatlari' })
    studentDocuments(
    @CurrentUser()
    user: JwtPayload) {
        if (!user.studentId) {
            throw new BadRequestException('O‘quvchi profili topilmadi');
        }
        return this.students.listDocuments(user.studentId, user);
    }
    @Post('student/documents')
    @Roles(UserRole.STUDENT)
    @ApiConsumes('multipart/form-data')
    @UseInterceptors(FileInterceptor('file', {
        limits: { fileSize: 20 * 1024 * 1024, files: 1 },
    }))
    @ApiOperation({ summary: 'Pasport yoki 086 ma’lumotnoma rasmini yuklash' })
    uploadStudentDocument(
    @Body()
    dto: UploadDocumentDto, 
    @UploadedFile()
    file: Express.Multer.File | undefined, 
    @CurrentUser()
    user: JwtPayload) {
        if (!user.studentId) {
            throw new BadRequestException('O‘quvchi profili topilmadi');
        }
        return this.students.addDocument(user.studentId, dto, file, user, undefined, true);
    }
    @Get('student/documents/:documentId/content')
    @Roles(UserRole.STUDENT)
    @ApiOperation({ summary: 'Shaxsiy hujjat rasmini ko‘rish' })
    async studentDocumentContent(
    @Param('documentId')
    documentId: string, 
    @CurrentUser()
    user: JwtPayload, 
    @Res({ passthrough: true })
    response: Response) {
        if (!user.studentId) {
            throw new BadRequestException('O‘quvchi profili topilmadi');
        }
        const content = await this.students.getDocumentContent(user.studentId, documentId, user);
        response.setHeader('Cache-Control', 'private, no-store');
        response.setHeader('X-Content-Type-Options', 'nosniff');
        response.setHeader('Content-Disposition', `inline; filename*=UTF-8''${encodeURIComponent(content.fileName)}`);
        return new StreamableFile(content.buffer, { type: content.mimeType });
    }
    @Get('student/finance')
    @Roles(UserRole.STUDENT)
    @ApiOperation({ summary: 'O‘quvchi to‘lovlari va qarz' })
    studentFinance(
    @CurrentUser()
    user: JwtPayload) {
        return this.students.getStudentFinance(user);
    }
    @Get('student/study')
    @Roles(UserRole.STUDENT)
    @ApiOperation({ summary: 'O‘qish muddati va dars statistikasi' })
    studentStudy(
    @CurrentUser()
    user: JwtPayload) {
        return this.students.getStudySummary(user);
    }
    @Get('student/payments/providers')
    @Roles(UserRole.STUDENT)
    @ApiOperation({ summary: 'O‘quvchi uchun mavjud onlayn to‘lov usullari' })
    studentPaymentProviders(
    @CurrentUser()
    user: JwtPayload) {
        if (!user.organizationId) {
            throw new BadRequestException('Tashkilot topilmadi');
        }
        return this.payments.getAvailableProviders(user.organizationId);
    }
    @Post('student/payments/initiate')
    @Roles(UserRole.STUDENT)
    @ApiOperation({ summary: 'Click/Payme/Uzum/Nasiya orqali to‘lovni boshlash' })
    initiateStudentPayment(
    @CurrentUser()
    user: JwtPayload, 
    @Body()
    dto: InitiateStudentPaymentDto) {
        if (!user.studentId || !user.organizationId) {
            throw new BadRequestException('O‘quvchi profili topilmadi');
        }
        return this.payments.initiateForStudent(user.organizationId, user.studentId, dto);
    }
    @Post('student/payments/:paymentId/confirm-nasiya')
    @Roles(UserRole.STUDENT)
    @ApiOperation({ summary: 'Uzum Nasiya shartnomasini tasdiqlash (WebView’dan keyin)' })
    confirmNasiya(
    @CurrentUser()
    user: JwtPayload, 
    @Param('paymentId')
    paymentId: string) {
        if (!user.studentId || !user.organizationId) {
            throw new BadRequestException('O‘quvchi profili topilmadi');
        }
        return this.payments.confirmNasiya(user.organizationId, paymentId, user.studentId);
    }
    @Post('student/payments/:paymentId/sync-uzum')
    @Roles(UserRole.STUDENT)
    @ApiOperation({ summary: 'Uzum Checkout holatini sinxronlash' })
    syncUzum(
    @CurrentUser()
    user: JwtPayload, 
    @Param('paymentId')
    paymentId: string) {
        if (!user.studentId || !user.organizationId) {
            throw new BadRequestException('O‘quvchi profili topilmadi');
        }
        return this.payments.syncUzum(user.organizationId, paymentId, user.studentId);
    }
}
