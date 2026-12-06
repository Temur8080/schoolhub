import { Module } from '@nestjs/common';
import { AttendanceModule } from '../attendance/attendance.module';
import { GradesModule } from '../grades/grades.module';
import { TimetableModule } from '../timetable/timetable.module';
import { StudentsModule } from '../students/students.module';
import { GuardiansController, ParentController } from './guardians.controller';
import { GuardiansService } from './guardians.service';

@Module({
    imports: [AttendanceModule, GradesModule, TimetableModule, StudentsModule],
    controllers: [GuardiansController, ParentController],
    providers: [GuardiansService],
    exports: [GuardiansService],
})
export class GuardiansModule {}
