import { Body, Controller, Get, Headers, Param, Post, Query, Req, Res, UnauthorizedException, } from '@nestjs/common';
import { ApiExcludeController, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { Public } from '../common/decorators';
import { SocialLeadsService } from './social-leads.service';
import { PrismaService } from '../prisma/prisma.service';
@ApiTags('webhooks')
@ApiExcludeController()
@Public()
@Controller('webhooks')
export class SocialLeadsWebhookController {
    constructor(private social: SocialLeadsService, private prisma: PrismaService) { }
    @Post('telegram/:organizationId')
    @ApiOperation({ summary: 'Telegram Bot webhook' })
    async telegram(
    @Param('organizationId')
    organizationId: string, 
    @Body()
    body: unknown) {
        return this.social.handleTelegramUpdate(organizationId, body);
    }
    @Get('meta/:organizationId')
    @ApiOperation({ summary: 'Meta / Instagram webhook verification' })
    async metaVerify(
    @Param('organizationId')
    organizationId: string, 
    @Query('hub.mode')
    mode: string, 
    @Query('hub.verify_token')
    verifyToken: string, 
    @Query('hub.challenge')
    challenge: string, 
    @Res()
    res: Response) {
        const ok = await this.social.verifyMetaChallenge(organizationId, mode, verifyToken, challenge);
        if (ok)
            return res.status(200).send(ok);
        return res.status(403).send('Forbidden');
    }
    @Post('meta/:organizationId')
    @ApiOperation({ summary: 'Meta / Instagram Lead Ads webhook' })
    async metaEvent(
    @Param('organizationId')
    organizationId: string, 
    @Body()
    body: unknown, 
    @Req()
    req: Request & {
        rawBody?: Buffer;
    }, 
    @Headers('x-hub-signature-256')
    signature?: string) {
        const org = await this.prisma.organization.findUnique({
            where: { id: organizationId },
            select: { metaAppSecret: true },
        });
        if (org?.metaAppSecret) {
            const raw = req.rawBody?.toString('utf8') ||
                (typeof body === 'string' ? body : JSON.stringify(body));
            const valid = this.social.verifyMetaSignature(org.metaAppSecret, raw, signature);
            if (!valid) {
                throw new UnauthorizedException('Meta signature noto‘g‘ri');
            }
        }
        return this.social.handleMetaWebhook(organizationId, body);
    }
}
