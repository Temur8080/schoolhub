import { Module } from '@nestjs/common';
import { CrmService } from './crm.service';
import { CrmController } from './crm.controller';
import { SocialLeadsService } from './social-leads.service';
import { SocialLeadsWebhookController } from './social-leads-webhook.controller';
@Module({
    controllers: [CrmController, SocialLeadsWebhookController],
    providers: [CrmService, SocialLeadsService],
    exports: [CrmService, SocialLeadsService],
})
export class CrmModule {
}
