import { Module } from '@nestjs/common';
import { PayrollController } from './payroll.controller';
import { PayrollService } from './payroll.service';
import { OrgSettingsModule } from '../org-settings/org-settings.module';

@Module({
    imports: [OrgSettingsModule],
    controllers: [PayrollController],
    providers: [PayrollService],
    exports: [PayrollService],
})
export class PayrollModule {}
