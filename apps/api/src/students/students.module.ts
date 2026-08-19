import { Module } from '@nestjs/common';
import { StudentsService } from './students.service';
import { StudentsController } from './students.controller';
import { IntegrationModule } from '../integration/integration.module';
import { ContractsModule } from '../contracts/contracts.module';
@Module({
    imports: [IntegrationModule, ContractsModule],
    controllers: [StudentsController],
    providers: [StudentsService],
    exports: [StudentsService],
})
export class StudentsModule {
}
