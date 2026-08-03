import { Module } from '@nestjs/common';
import { StaffAttendanceService } from './staff-attendance.service';
import { StaffAttendanceController } from './staff-attendance.controller';
import { StaffAttendanceRealtimeService } from './staff-attendance-realtime.service';
@Module({
    controllers: [StaffAttendanceController],
    providers: [StaffAttendanceService, StaffAttendanceRealtimeService],
    exports: [StaffAttendanceService, StaffAttendanceRealtimeService],
})
export class StaffAttendanceModule {
}
