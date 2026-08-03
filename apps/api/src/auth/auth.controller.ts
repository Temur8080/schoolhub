import { Controller, Post, Body, Get, UseGuards } from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { AuthService } from './auth.service';
import { RequestOtpDto, VerifyOtpDto, OneIdCallbackDto, LoginDto } from './auth.dto';
import { Public } from '../common/decorators';
import { JwtAuthGuard } from './jwt-auth.guard';
import { CurrentUser, JwtPayload } from '../common/current-user.decorator';
@ApiTags('auth')
@Controller('auth')
export class AuthController {
    constructor(private authService: AuthService) { }
    @Public()
    @Post('login')
    @ApiOperation({ summary: 'Login va parol bilan kirish' })
    login(
    @Body()
    dto: LoginDto) {
        return this.authService.loginWithPassword(dto.login, dto.password, dto.client ?? 'panel');
    }
    @Public()
    @Post('otp/request')
    @ApiOperation({ summary: 'OTP so\'rash' })
    requestOtp(
    @Body()
    dto: RequestOtpDto) {
        return this.authService.requestOtp(dto.phone);
    }
    @Public()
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
    @UseGuards(JwtAuthGuard)
    @Get('me')
    @ApiBearerAuth()
    @ApiOperation({ summary: 'Joriy foydalanuvchi profili' })
    getProfile(
    @CurrentUser()
    user: JwtPayload) {
        return this.authService.getProfile(user.sub);
    }
}
