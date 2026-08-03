import { Injectable, CanActivate, ExecutionContext, ForbiddenException, } from '@nestjs/common';
import { isPlatformRole } from '@avtomaktab/shared';
import { JwtPayload } from './current-user.decorator';
@Injectable()
export class TenantGuard implements CanActivate {
    canActivate(context: ExecutionContext): boolean {
        const request = context.switchToHttp().getRequest();
        const user = request.user as JwtPayload;
        if (!user)
            return true;
        if (isPlatformRole(user.role)) {
            return true;
        }
        const orgId = request.params.organizationId ||
            request.body?.organizationId ||
            request.query?.organizationId;
        if (orgId && user.organizationId && orgId !== user.organizationId) {
            throw new ForbiddenException('Boshqa tashkilot ma\'lumotlariga ruxsat yo\'q');
        }
        return true;
    }
}
