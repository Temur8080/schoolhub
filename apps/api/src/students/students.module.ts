import { Module } from '@nestjs/common';
import { StudentsService } from './students.service';
import { StudentsController } from './students.controller';
import { ContractsModule } from '../contracts/contracts.module';
import { BillingModule } from '../billing/billing.module';
@Module({
    imports: [ContractsModule, BillingModule],
    controllers: [StudentsController],
    providers: [StudentsService],
    exports: [StudentsService],
})
export class StudentsModule {
}
