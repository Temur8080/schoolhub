import { Body, Controller, Get, Patch, Post, Param, Query, } from '@nestjs/common';
import { IsIn, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { PushService } from './push.service';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Roles } from '../common/decorators';
import { CurrentUser, JwtPayload } from '../common/current-user.decorator';
import { InAppNotificationsService, NOTIFICATION_INBOX_ROLES, } from './in-app-notifications.service';
export class RegisterPushDeviceDto {
    @IsString()
    @MinLength(20)
    @MaxLength(4096)
    token!: string;
    @IsIn(['android', 'ios'])
    platform!: 'android' | 'ios';
    @IsOptional()
    @IsString()
    @MaxLength(40)
    appVersion?: string;
    @IsOptional()
    @IsString()
    @MaxLength(10)
    locale?: string;
}
export class UnregisterPushDeviceDto {
    @IsString()
    @MaxLength(4096)
    token!: string;
}
@ApiTags('app-notifications')
@ApiBearerAuth()
@Controller('app/notifications')
export class InAppNotificationsController {
    constructor(private service: InAppNotificationsService, private push: PushService) { }
    @Get()
    @Roles(...NOTIFICATION_INBOX_ROLES)
    @ApiOperation({ summary: 'Mening bildirishnomalarim' })
    list(
    @CurrentUser()
    user: JwtPayload, 
    @Query('unreadOnly')
    unreadOnly?: string, 
    @Query('limit')
    limit?: string) {
        return this.service.listForUser(user, {
            unreadOnly: unreadOnly === 'true',
            limit: limit ? Number(limit) : undefined,
        });
    }
    @Get('unread-count')
    @Roles(...NOTIFICATION_INBOX_ROLES)
    unreadCount(
    @CurrentUser()
    user: JwtPayload) {
        return this.service.unreadCount(user);
    }
    @Patch(':id/read')
    @Roles(...NOTIFICATION_INBOX_ROLES)
    markRead(
    @CurrentUser()
    user: JwtPayload, 
    @Param('id')
    id: string) {
        return this.service.markRead(user, id);
    }
    @Post('read-all')
    @Roles(...NOTIFICATION_INBOX_ROLES)
    markAllRead(
    @CurrentUser()
    user: JwtPayload) {
        return this.service.markAllRead(user);
    }
    @Post('push-devices')
    @Roles(...NOTIFICATION_INBOX_ROLES)
    @ApiOperation({ summary: 'Qurilmani push bildirishnomalar uchun ro‘yxatdan o‘tkazish (FCM token)' })
    registerPushDevice(
    @CurrentUser()
    user: JwtPayload, 
    @Body()
    dto: RegisterPushDeviceDto) {
        return this.push.registerDevice(user.sub, dto);
    }
    @Post('push-devices/unregister')
    @Roles(...NOTIFICATION_INBOX_ROLES)
    @ApiOperation({ summary: 'Chiqishda qurilma tokenini o‘chirish' })
    unregisterPushDevice(
    @CurrentUser()
    user: JwtPayload, 
    @Body()
    dto: UnregisterPushDeviceDto) {
        return this.push.unregisterDevice(user.sub, dto.token);
    }
}
