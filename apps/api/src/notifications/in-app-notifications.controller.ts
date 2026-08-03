import { Controller, Get, Patch, Post, Param, Query, } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Roles } from '../common/decorators';
import { CurrentUser, JwtPayload } from '../common/current-user.decorator';
import { InAppNotificationsService, NOTIFICATION_INBOX_ROLES, } from './in-app-notifications.service';
@ApiTags('app-notifications')
@ApiBearerAuth()
@Controller('app/notifications')
export class InAppNotificationsController {
    constructor(private service: InAppNotificationsService) { }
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
}
