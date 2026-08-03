import { Module } from '@nestjs/common';
import { ClientAppController } from './client-app.controller';
import { UsersModule } from '../users/users.module';
import { VehiclesModule } from '../vehicles/vehicles.module';
import { AuthModule } from '../auth/auth.module';
import { TelematicsModule } from '../telematics/telematics.module';
import { StudentsModule } from '../students/students.module';
import { PaymentsModule } from '../payments/payments.module';
@Module({
    imports: [
        UsersModule,
        VehiclesModule,
        AuthModule,
        TelematicsModule,
        StudentsModule,
        PaymentsModule,
    ],
    controllers: [ClientAppController],
})
export class ClientAppModule {
}
