import { Module, Global } from '@nestjs/common';
import { NotificationsService } from './notifications.service';
import { InAppNotificationsService } from './in-app-notifications.service';
import { InAppNotificationsController } from './in-app-notifications.controller';
import { LessonRemindersService } from './lesson-reminders.service';
@Global()
@Module({
    controllers: [InAppNotificationsController],
    providers: [NotificationsService, InAppNotificationsService, LessonRemindersService],
    exports: [NotificationsService, InAppNotificationsService, LessonRemindersService],
})
export class NotificationsModule {
}
