import { Module } from '@nestjs/common';
import { PublicLeadController } from './public-lead.controller';

@Module({ controllers: [PublicLeadController] })
export class PublicLeadModule {}
