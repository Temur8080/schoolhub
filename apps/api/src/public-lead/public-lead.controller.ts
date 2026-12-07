import { BadRequestException, Body, Controller, HttpCode, HttpException, HttpStatus, Ip, Logger, Post, ServiceUnavailableException } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Public } from '../common/decorators';
import { CreateLeadDto } from './public-lead.dto';

/**
 * Bosh sahifadagi "Bog‘lanish va buyurtma" formasi.
 * Bazaga yozilmaydi — Telegram botga yuboriladi (RestoControl bilan bir bot bo‘lishi mumkin):
 * LEAD_TELEGRAM_BOT_TOKEN (yoki TELEGRAM_BOT_TOKEN) + LEAD_TELEGRAM_CHAT_ID.
 */
const WINDOW_MS = 10 * 60 * 1000;
const MAX_PER_WINDOW = 5;

function clean(v: string | undefined, max: number): string {
    return String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max);
}

@ApiTags('public')
@Controller('public')
export class PublicLeadController {
    private readonly logger = new Logger('PublicLead');
    private readonly hits = new Map<string, number[]>();

    private rateLimited(ip: string): boolean {
        const now = Date.now();
        const list = (this.hits.get(ip) ?? []).filter((t) => now - t < WINDOW_MS);
        const limited = list.length >= MAX_PER_WINDOW;
        if (!limited)
            list.push(now);
        this.hits.set(ip, list);
        if (this.hits.size > 5000) {
            for (const [k, v] of this.hits)
                if (!v.some((t) => now - t < WINDOW_MS))
                    this.hits.delete(k);
        }
        return limited;
    }

    @Post('lead')
    @Public()
    @HttpCode(200)
    @ApiOperation({ summary: 'Saytdan buyurtma / savol — Telegramga yuboriladi' })
    async create(@Body() dto: CreateLeadDto, @Ip() ip: string) {
        if (clean(dto.website, 200))
            return { ok: true };
        if (this.rateLimited(ip || 'unknown'))
            throw new HttpException('Juda ko‘p so‘rov. Birozdan keyin qayta urinib ko‘ring', HttpStatus.TOO_MANY_REQUESTS);

        const lead = {
            name: clean(dto.name, 120),
            phone: clean(dto.phone, 40),
            company: clean(dto.company, 160),
            branches: clean(dto.branches, 20),
            students: clean(dto.students, 20),
            message: clean(dto.message, 2000),
        };
        if (!lead.name || lead.phone.replace(/\D/g, '').length < 9)
            throw new BadRequestException('Ism va telefon raqam majburiy');
        if (dto.kind === 'contact' && !lead.message)
            throw new BadRequestException('Savolingizni yozing');

        const text = [
            dto.kind === 'order' ? '🛒 Yangi buyurtma (schoolhub.uz)' : '✉️ Yangi savol (schoolhub.uz)',
            `👤 ${lead.name}`,
            `📞 ${lead.phone}`,
            lead.company && `🏫 ${lead.company}`,
            lead.branches && `📍 Filiallar: ${lead.branches}`,
            lead.students && `🎒 O‘quvchilar: ${lead.students}`,
            lead.message && `💬 ${lead.message}`,
        ].filter(Boolean).join('\n');
        this.logger.log(`lead ${dto.kind} from ${ip}: ${lead.name} ${lead.phone}`);

        const token = (process.env.LEAD_TELEGRAM_BOT_TOKEN || process.env.TELEGRAM_BOT_TOKEN || '').trim();
        const chatId = (process.env.LEAD_TELEGRAM_CHAT_ID || '').trim();
        if (!token || !chatId) {
            this.logger.warn('LEAD_TELEGRAM_* sozlanmagan — lead faqat logda');
            throw new ServiceUnavailableException('Hozircha yuborib bo‘lmadi. Iltimos, telefon yoki Telegram orqali bog‘laning');
        }
        try {
            const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ chat_id: chatId, text, disable_web_page_preview: true }),
                signal: AbortSignal.timeout(10000),
            });
            if (!res.ok)
                throw new Error(`telegram ${res.status}: ${(await res.text()).slice(0, 200)}`);
        }
        catch (e) {
            this.logger.error(`telegram: ${e instanceof Error ? e.message : e}`);
            throw new ServiceUnavailableException('Hozircha yuborib bo‘lmadi. Iltimos, telefon yoki Telegram orqali bog‘laning');
        }
        return { ok: true };
    }
}
