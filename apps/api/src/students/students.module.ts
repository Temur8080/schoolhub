import { Module } from '@nestjs/common';
import { StudentsService } from './students.service';
import { StudentsController } from './students.controller';
import { RetrainingController } from './retraining.controller';
import { RetrainingService } from './retraining.service';
import { ContractsModule } from '../contracts/contracts.module';
@Module({
    imports: [ContractsModule],
    controllers: [StudentsController, RetrainingController],
    providers: [StudentsService, RetrainingService],
    exports: [StudentsService],
})
export class StudentsModule {
}
