import { createParamDecorator, ExecutionContext } from '@nestjs/common';
export interface JwtPayload {
    sub: string;
    phone: string;
    role: string;
    organizationId?: string;
    branchId?: string;
    studentId?: string;
    permissions?: string[];
    /** Tashkilot darajasida bloklangan huquqlar (platforma qo'ygan). */
    lockedPermissions?: string[];
    isAccessLocked?: boolean;
    position?: string;
}
export const CurrentUser = createParamDecorator((_data: unknown, ctx: ExecutionContext): JwtPayload => {
    const request = ctx.switchToHttp().getRequest();
    return request.user;
});
