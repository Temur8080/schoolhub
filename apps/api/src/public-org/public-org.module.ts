import { Module } from '@nestjs/common';
import { PublicOrgController } from './public-org.controller';
import { PublicOrgService } from './public-org.service';

@Module({
    controllers: [PublicOrgController],
    providers: [PublicOrgService],
})
export class PublicOrgModule {}
