/** Sinfdagi o‘quvchilar soni chegarasi. */
export const MAX_GROUP_SIZE = 40;
export enum UserRole {
    SUPER_ADMIN = 'SUPER_ADMIN',
    SUPPORT = 'SUPPORT',
    DIRECTOR = 'DIRECTOR',
    REGISTRAR = 'REGISTRAR',
    CLASS_TEACHER = 'CLASS_TEACHER',
    ACCOUNTANT = 'ACCOUNTANT',
    TEACHER = 'TEACHER',
    DRIVER = 'DRIVER',
    MECHANIC = 'MECHANIC',
    MARKETOLOG = 'MARKETOLOG',
    MODERATOR = 'MODERATOR',
    HEAD_TEACHER = 'HEAD_TEACHER',
    STUDENT = 'STUDENT',
    PARENT = 'PARENT'
}
export enum StudentStatus {
    LEAD = 'LEAD',
    ENROLLED = 'ENROLLED',
    ACTIVE = 'ACTIVE',
    GRADUATED = 'GRADUATED',
    DROPPED = 'DROPPED',
    SUSPENDED = 'SUSPENDED'
}
export enum AttendanceStatus {
    PRESENT = 'PRESENT',
    ABSENT = 'ABSENT',
    LATE = 'LATE',
    EXCUSED = 'EXCUSED'
}
export enum PaymentStatus {
    PENDING = 'PENDING',
    COMPLETED = 'COMPLETED',
    FAILED = 'FAILED',
    REFUNDED = 'REFUNDED'
}
export enum PaymentProvider {
    CASH = 'CASH',
    CARD = 'CARD',
    PAYME = 'PAYME',
    CLICK = 'CLICK',
    UZUM = 'UZUM',
    UZUM_NASIYA = 'UZUM_NASIYA',
    APELSIN = 'APELSIN',
    PAYNET = 'PAYNET'
}
export enum SubscriptionPlan {
    BASIC = 'BASIC',
    PRO = 'PRO',
    ENTERPRISE = 'ENTERPRISE'
}
export interface PaginationQuery {
    page?: number;
    limit?: number;
}
export interface PaginatedResult<T> {
    data: T[];
    total: number;
    page: number;
    limit: number;
    totalPages: number;
}
export function normalizePhone(phone: string): string {
    const digits = phone.replace(/\D/g, '');
    if (digits.startsWith('998') && digits.length === 12)
        return `+${digits}`;
    if (digits.length === 9)
        return `+998${digits}`;
    throw new Error('Invalid phone number');
}
export function isPlatformRole(role: string): boolean {
    return role === UserRole.SUPER_ADMIN || role === UserRole.SUPPORT;
}
export * from './permissions';
export * from './map-region';
