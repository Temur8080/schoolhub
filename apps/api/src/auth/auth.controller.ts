import { Controller, Post, Body, Get, Patch, UseGuards } from '@nestjs/common';
import { SkipThrottle, Throttle, ThrottlerGuard } from '@nestjs/throttler';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { AuthService } from './auth.service';
import { RequestOtpDto, VerifyOtpDto, OneIdCallbackDto, LoginDto, UpdateAvatarDto } from './auth.dto';
import { Public } from '../common/decorators';
import { JwtAuthGuard } from './jwt-auth.guard';
import { CurrentUser, JwtPayload } from '../common/current-user.decorator';
@ApiTags('auth')
@UseGuards(ThrottlerGuard)
@Controller('auth')
export class AuthController {
    constructor(private authService: AuthService) { }
    @Public()
    @Throttle({ default: { limit: 10, ttl: 60_000 } })
    @Post('login')
    @ApiOperation({ summary: 'Login va parol bilan kirish' })
    login(
    @Body()
    dto: LoginDto) {
        return this.authService.loginWithPassword(dto.login, dto.password, dto.client ?? 'panel');
    }
    @Public()
    @Throttle({ default: { limit: 5, ttl: 60_000 } })
    @Post('otp/request')
    @ApiOperation({ summary: 'OTP so\'rash' })
    requestOtp(
    @Body()
    dto: RequestOtpDto) {
        return this.authService.requestOtp(dto.phone);
    }
    @Public()
    @Throttle({ default: { limit: 10, ttl: 60_000 } })
    @Post('otp/verify')
    @ApiOperation({ summary: 'OTP tasdiqlash' })
    verifyOtp(
    @Body()
    dto: VerifyOtpDto) {
        return this.authService.verifyOtp(dto.phone, dto.code);
    }
    @Public()
    @Post('oneid/callback')
    @ApiOperation({ summary: 'OneID callback (mock — ONEID_MOCK_SECRET talab qilinadi)' })
    oneIdCallback(
    @Body()
    dto: OneIdCallbackDto) {
        return this.authService.oneIdCallback(dto.oneIdSub, {
            firstName: dto.firstName,
            lastName: dto.lastName,
            pinfl: dto.pinfl,
        }, dto.mockSecret);
    }
    @SkipThrottle()
    @UseGuards(JwtAuthGuard)
    @Get('me')
    @ApiBearerAuth()
    @ApiOperation({ summary: 'Joriy foydalanuvchi profili' })
    getProfile(
    @CurrentUser()
    user: JwtPayload) {
        return this.authService.getProfile(user.sub);
    }
    @UseGuards(JwtAuthGuard)
    @Patch('me/avatar')
    @ApiBearerAuth()
    @ApiOperation({ summary: 'Panel avatarini yangilash yoki o\'chirish (yuz shart emas)' })
    updateAvatar(
    @CurrentUser()
    user: JwtPayload,
    @Body()
    dto: UpdateAvatarDto) {
        return this.authService.updateAvatar(user.sub, dto.avatarBase64);
    }
}
