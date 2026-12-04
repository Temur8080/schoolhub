import { Module } from '@nestjs/common';
import { AppTimetableController, TimetableController } from './timetable.controller';
import { TimetableService } from './timetable.service';

@Module({
    controllers: [TimetableController, AppTimetableController],
    providers: [TimetableService],
    exports: [TimetableService],
})
export class TimetableModule {}
