import { Module, Global } from '@nestjs/common';
import { PlatformService } from './platform.service';
import { PlatformController } from './platform.controller';
import { PlatformSettingsService } from './platform-settings.service';
import { PermissionsService } from '../common/permissions.service';
@Global()
@Module({
    controllers: [PlatformController],
    providers: [PlatformService, PlatformSettingsService, PermissionsService],
    exports: [PlatformService, PlatformSettingsService],
})
export class PlatformModule {
}
