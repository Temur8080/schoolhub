import { Global, Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { PrismaService } from './prisma/prisma.service';
import { AuthModule } from './auth/auth.module';
import { BranchesModule } from './branches/branches.module';
import { UsersModule } from './users/users.module';
import { StudentsModule } from './students/students.module';
import { GroupsModule } from './groups/groups.module';
import { SchedulesModule } from './schedules/schedules.module';
import { VehiclesModule } from './vehicles/vehicles.module';
import { AttendanceModule } from './attendance/attendance.module';
import { LmsModule } from './lms/lms.module';
import { PaymentsModule } from './payments/payments.module';
import { IntegrationModule } from './integration/integration.module';
import { ReportsModule } from './reports/reports.module';
import { PlatformModule } from './platform/platform.module';
import { CoursesModule } from './courses/courses.module';
import { TelematicsModule } from './telematics/telematics.module';
import { BookingsModule } from './bookings/bookings.module';
import { CrmModule } from './crm/crm.module';
import { ClientAppModule } from './client-app/client-app.module';
import { StaffAttendanceModule } from './staff-attendance/staff-attendance.module';
import { OnboardingModule } from './onboarding/onboarding.module';
import { NotificationsModule } from './notifications/notifications.module';
import { CamerasModule } from './cameras/cameras.module';
import { CommonModule } from './common/common.module';
import { LocationsModule } from './locations/locations.module';
import { PayrollModule } from './payroll/payroll.module';
import { RatingsModule } from './ratings/ratings.module';
import { OrgSettingsModule } from './org-settings/org-settings.module';
import { ContractsModule } from './contracts/contracts.module';
import { DisciplineModule } from './discipline/discipline.module';
import { ExpensesModule } from './expenses/expenses.module';
import { FuelPrepaidModule } from './fuel-prepaid/fuel-prepaid.module';
import { ExamsModule } from './exams/exams.module';
import { WalkInsModule } from './walk-ins/walk-ins.module';
import { PublicOrgModule } from './public-org/public-org.module';
import { PublicPayModule } from './public-pay/public-pay.module';
@Global()
@Module({
    providers: [PrismaService],
    exports: [PrismaService],
})
export class PrismaModule {
}
@Module({
    imports: [
        ConfigModule.forRoot({ isGlobal: true }),
        PrismaModule,
        CommonModule,
        LocationsModule,
        PublicOrgModule,
        PublicPayModule,
        AuthModule,
        BranchesModule,
        UsersModule,
        StudentsModule,
        GroupsModule,
        SchedulesModule,
        VehiclesModule,
        AttendanceModule,
        LmsModule,
        PaymentsModule,
        ExpensesModule,
        FuelPrepaidModule,
        ExamsModule,
        WalkInsModule,
        IntegrationModule,
        ReportsModule,
        PlatformModule,
        CoursesModule,
        TelematicsModule,
        BookingsModule,
        CrmModule,
        NotificationsModule,
        ClientAppModule,
        StaffAttendanceModule,
        OnboardingModule,
        CamerasModule,
        PayrollModule,
        RatingsModule,
        OrgSettingsModule,
        ContractsModule,
        DisciplineModule,
    ],
})
export class AppModule {
}
