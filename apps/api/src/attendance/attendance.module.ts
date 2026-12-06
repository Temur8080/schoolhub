import { Module } from '@nestjs/common';
import { AttendanceService } from './attendance.service';
import { AppAttendanceController, AttendanceController, StudentAttendanceController } from './attendance.controller';

@Module({
    controllers: [AttendanceController, StudentAttendanceController, AppAttendanceController],
    providers: [AttendanceService],
    exports: [AttendanceService],
})
export class AttendanceModule {}
