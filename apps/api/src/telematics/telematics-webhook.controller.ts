import { Controller, Post, Body, Headers, UnauthorizedException } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiHeader } from '@nestjs/swagger';
import { ConfigService } from '@nestjs/config';
import { TelematicsService } from './telematics.service';
import { GpsWebhookDto } from './telematics.dto';
import { Public } from '../common/decorators';
import { PlatformSettingsService } from '../platform/platform-settings.service';
@ApiTags('telematics')
@Public()
@Controller('telematics')
export class TelematicsWebhookController {
    constructor(private service: TelematicsService, private config: ConfigService, private settings: PlatformSettingsService) { }
    @Post('webhook')
    @ApiOperation({ summary: 'GPS provayder webhook (IMEI)' })
    @ApiHeader({ name: 'x-webhook-secret', required: false })
    async webhook(
    @Body()
    dto: GpsWebhookDto, 
    @Headers('x-webhook-secret')
    secret?: string) {
        const expected = await this.settings.get('TELEMATICS_WEBHOOK_SECRET');
        if (expected) {
            if (!secret || secret !== expected) {
                throw new UnauthorizedException('Webhook secret noto‘g‘ri');
            }
        }
        else if (this.config.get('NODE_ENV') === 'production') {
            throw new UnauthorizedException('TELEMATICS_WEBHOOK_SECRET sozlanmagan');
        }
        return this.service.processWebhook(dto);
    }
}
