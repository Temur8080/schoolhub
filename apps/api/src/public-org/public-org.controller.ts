import { Controller, Get, Header, Param, StreamableFile } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Public } from '../common/decorators';
import { PublicOrgService } from './public-org.service';

@ApiTags('public')
@Controller('public')
export class PublicOrgController {
    constructor(private service: PublicOrgService) {}

    @Get('orgs/:slug/passport')
    @Public()
    @ApiOperation({ summary: 'Tashkilot public passport (slug bo‘yicha)' })
    getPassport(@Param('slug') slug: string) {
        return this.service.getPassport(slug);
    }

    @Get('orgs/:slug/passport-card')
    @Public()
    @ApiOperation({ summary: 'Tashrif qog‘ozi ma’lumoti + QR (data URL)' })
    getPassportCard(@Param('slug') slug: string) {
        return this.service.getPassportCard(slug);
    }

    @Get('orgs/:slug/passport-qr.png')
    @Public()
    @Header('Content-Type', 'image/png')
    @Header('Cache-Control', 'public, max-age=300')
    @ApiOperation({ summary: 'Passport QR PNG (skaner uchun)' })
    async getPassportQr(@Param('slug') slug: string) {
        const buf = await this.service.getPassportQrPng(slug);
        return new StreamableFile(buf, {
            type: 'image/png',
            disposition: `inline; filename="${slug}-passport-qr.png"`,
        });
    }
}
