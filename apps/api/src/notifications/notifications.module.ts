import { Module, Global } from '@nestjs/common';
import { NotificationsService } from './notifications.service';
import { InAppNotificationsService } from './in-app-notifications.service';
import { InAppNotificationsController } from './in-app-notifications.controller';
import { LessonRemindersService } from './lesson-reminders.service';
import { PushService } from './push.service';
@Global()
@Module({
    controllers: [InAppNotificationsController],
    providers: [NotificationsService, InAppNotificationsService, LessonRemindersService, PushService],
    exports: [NotificationsService, InAppNotificationsService, LessonRemindersService, PushService],
})
export class NotificationsModule {
}
