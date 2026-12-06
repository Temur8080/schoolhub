import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerModule } from '@nestjs/throttler';
import { AuthService } from './auth.service';
import { AuthController } from './auth.controller';
import { JwtStrategy } from './jwt.strategy';
import { JwtAuthGuard } from './jwt-auth.guard';
import { RolesGuard } from '../common/roles.guard';
import { PermissionsGuard } from '../common/permissions.guard';
import { PermissionsService } from '../common/permissions.service';
import { TenantGuard } from '../common/tenant.guard';
function requireJwtSecret(config: ConfigService): string {
    const secret = config.get<string>('JWT_SECRET');
    if (!secret || secret === 'secret' || secret.length < 16) {
        if (process.env.NODE_ENV === 'production') {
            throw new Error('JWT_SECRET productionda majburiy (kamida 16 belgi, "secret" emas)');
        }
        console.warn('[WARN] JWT_SECRET zaif yoki yo‘q — dev uchun vaqtinchalik qiymat ishlatilmoqda');
        return secret && secret.length >= 8 ? secret : 'dev-only-jwt-secret-change-me';
    }
    return secret;
}
@Module({
    imports: [
        PassportModule.register({ defaultStrategy: 'jwt' }),
        // Faqat AuthController'da (ThrottlerGuard) ishlatiladi — GPS/kiosk endpointlariga ta'sir qilmaydi.
        ThrottlerModule.forRoot([{ name: 'default', ttl: 60_000, limit: 20 }]),
        JwtModule.registerAsync({
            inject: [ConfigService],
            useFactory: (config: ConfigService) => ({
                secret: requireJwtSecret(config),
                signOptions: { expiresIn: config.get('JWT_EXPIRES_IN', '7d') },
            }),
        }),
    ],
    controllers: [AuthController],
    providers: [
        AuthService,
        JwtStrategy,
        PermissionsService,
        { provide: APP_GUARD, useClass: JwtAuthGuard },
        { provide: APP_GUARD, useClass: RolesGuard },
        { provide: APP_GUARD, useClass: PermissionsGuard },
        { provide: APP_GUARD, useClass: TenantGuard },
    ],
    exports: [AuthService, JwtModule],
})
export class AuthModule {
}
