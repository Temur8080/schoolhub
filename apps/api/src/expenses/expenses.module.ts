import { Module } from '@nestjs/common';
import { FuelPrepaidModule } from '../fuel-prepaid/fuel-prepaid.module';
import { ExpensesService } from './expenses.service';
import { ExpensesController } from './expenses.controller';

@Module({
    imports: [FuelPrepaidModule],
    controllers: [ExpensesController],
    providers: [ExpensesService],
    exports: [ExpensesService],
})
export class ExpensesModule {}
