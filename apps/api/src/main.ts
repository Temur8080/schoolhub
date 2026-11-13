import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { json, urlencoded, NextFunction, Request, Response } from 'express';
import helmet from 'helmet';
import { AppModule } from './app.module';
function isAllowedCorsOrigin(origin: string | undefined): boolean {
    if (!origin)
        return true;
    // Some clients may include a trailing slash (e.g. `http://localhost:60274/`).
    // Normalize before regex checks so dev origins work reliably.
    origin = origin.trim().replace(/\/$/, '');
    if (/^https?:\/\/(localhost|127\.0\.0\.1):\d+$/.test(origin))
        return true;
    const staticOrigins = [
        'http://localhost:3000',
        'http://localhost:3002',
        'http://127.0.0.1:3000',
        'http://127.0.0.1:3002',
        'https://mcontrol.uz',
        'https://www.mcontrol.uz',
        'http://mcontrol.uz',
        'http://www.mcontrol.uz',
        ...(process.env.CORS_ORIGINS?.split(',').map((s) => s.trim()).filter(Boolean) ?? []),
    ];
    if (staticOrigins.includes(origin))
        return true;
    if (process.env.NODE_ENV === 'production')
        return false;
    return /^https?:\/\/(192\.168\.\d{1,3}\.\d{1,3}|10\.\d{1,3}\.\d{1,3}\.\d{1,3}|172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3}):\d+$/.test(origin);
}
async function bootstrap() {
    const isProd = process.env.NODE_ENV === 'production';
    if (isProd) {
        const mocksOn = [
            process.env.SMS_MOCK === 'true' && 'SMS_MOCK',
            process.env.ONEID_MOCK === 'true' && 'ONEID_MOCK',
            process.env.E_AVTOTALIM_MOCK === 'true' && 'E_AVTOTALIM_MOCK',
            process.env.UZUM_MOCK === 'true' && 'UZUM_MOCK',
            process.env.UZUM_NASIYA_MOCK === 'true' && 'UZUM_NASIYA_MOCK',
        ].filter(Boolean);
        if (mocksOn.length) {
            throw new Error(`Productionda mock yoqilgan: ${mocksOn.join(', ')}. O‘chiring yoki NODE_ENV=development qiling.`);
        }
        const jwt = process.env.JWT_SECRET;
        if (!jwt || jwt === 'secret' || jwt.length < 16) {
            throw new Error('Productionda JWT_SECRET majburiy (kamida 16 belgi)');
        }
    }
    const app = await NestFactory.create(AppModule, { bodyParser: false });
    // nginx → Node: X-Forwarded-Proto/Host ishonchli bo‘lsin (HLS https URL).
    app.getHttpAdapter().getInstance().set('trust proxy', 1);
    app.use(helmet({
        // API JSON/HLS beradi; CSP Swagger UI'ni buzadi, CORP esa web-admin'dan HLS/rasm yuklashni to‘sadi.
        contentSecurityPolicy: false,
        crossOriginEmbedderPolicy: false,
        crossOriginResourcePolicy: { policy: 'cross-origin' },
    }));
    app.use(json({ limit: '15mb' }));
    // Paynet JSON-RPC: buzilgan JSON uchun ham HTTP 200 + -32700 (Parse error) kutiladi
    app.use((err: { type?: string } | undefined, req: Request, res: Response, next: NextFunction) => {
        if (err?.type === 'entity.parse.failed' && req.path.includes('/payments/paynet/')) {
            return res.status(200).json({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } });
        }
        return next(err);
    });
    app.use(urlencoded({ extended: true, limit: '15mb' }));
    app.enableCors({
        origin: (origin, callback) => {
            if (isAllowedCorsOrigin(origin)) {
                callback(null, true);
                return;
            }
            callback(new Error(`CORS blocked origin: ${origin}`), false);
        },
        credentials: true,
        methods: ['GET', 'HEAD', 'PUT', 'PATCH', 'POST', 'DELETE', 'OPTIONS'],
        allowedHeaders: [
            'Content-Type',
            'Authorization',
            'X-Camera-Agent-Token',
            'X-Camera-Agent-Wg-Ip',
            'Cache-Control',
            'Pragma',
            'Accept',
            'X-Requested-With',
        ],
    });
    app.useGlobalPipes(new ValidationPipe({
        whitelist: true,
        transform: true,
        forbidNonWhitelisted: true,
    }));
    app.setGlobalPrefix('api/v1');
    const swaggerEnabled = !isProd || process.env.SWAGGER_ENABLED === 'true';
    if (swaggerEnabled) {
        const config = new DocumentBuilder()
            .setTitle('Avtomaktab API')
            .setDescription('Driving school SaaS platform API')
            .setVersion('0.1.0')
            .addBearerAuth()
            .build();
        const document = SwaggerModule.createDocument(app, config);
        SwaggerModule.setup('api/docs', app, document);
    }
    const port = process.env.PORT || 3001;
    const host = process.env.HOST || '0.0.0.0';
    await app.listen(port, host);
    console.log(`API running on http://${host}:${port}`);
    if (swaggerEnabled)
        console.log(`Swagger: http://localhost:${port}/api/docs`);
}
bootstrap();
