import { Module } from '@nestjs/common';
import { StudentsService } from './students.service';
import { StudentsController } from './students.controller';
import { RetrainingController } from './retraining.controller';
import { RetrainingService } from './retraining.service';
import { IntegrationModule } from '../integration/integration.module';
import { ContractsModule } from '../contracts/contracts.module';
@Module({
    imports: [IntegrationModule, ContractsModule],
    controllers: [StudentsController, RetrainingController],
    providers: [StudentsService, RetrainingService],
    exports: [StudentsService],
})
export class StudentsModule {
}
