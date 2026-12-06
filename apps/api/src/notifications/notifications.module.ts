import { Module, Global } from '@nestjs/common';
import { NotificationsService } from './notifications.service';
import { InAppNotificationsService } from './in-app-notifications.service';
import { InAppNotificationsController } from './in-app-notifications.controller';
import { PushService } from './push.service';
@Global()
@Module({
    controllers: [InAppNotificationsController],
    providers: [NotificationsService, InAppNotificationsService, PushService],
    exports: [NotificationsService, InAppNotificationsService, PushService],
})
export class NotificationsModule {
}
