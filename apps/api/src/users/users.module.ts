import { Module } from '@nestjs/common';
import { UsersService } from './users.service';
import { UsersController } from './users.controller';
import { PermissionsService } from '../common/permissions.service';
import { OnboardingModule } from '../onboarding/onboarding.module';
@Module({
    imports: [OnboardingModule],
    controllers: [UsersController],
    providers: [UsersService, PermissionsService],
    exports: [UsersService],
})
export class UsersModule {
}
