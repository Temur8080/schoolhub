export const STUDENT_STATUS_LABELS: Record<string, string> = {
    LEAD: 'Ariza',
    ENROLLED: 'Guruhga yozilgan',
    ACTIVE: 'Faol',
    GRADUATED: 'Tugatgan',
    DROPPED: 'Chiqarilgan',
    SUSPENDED: 'To‘xtatilgan',
};
export const TRANSMISSION_LABELS: Record<string, string> = {
    AUTOMATIC: 'Avtomat',
    MANUAL: 'Mexanik',
};
export const FUEL_TYPE_LABELS: Record<string, string> = {
    PETROL: 'Metan',
    ELECTRIC: 'Elektr',
};
export const DRIVER_GENDER_LABELS: Record<string, string> = {
    FEMALE: 'Ayol',
    MALE: 'Erkak',
};
const PAYMENT_STATUS_LABELS: Record<string, string> = {
    PENDING: 'Kutilmoqda',
    COMPLETED: 'To‘langan',
    FAILED: 'Muvaffaqiyatsiz',
    REFUNDED: 'Qaytarilgan',
};
const CRM_STATUS_LABELS: Record<string, string> = {
    LEAD: 'Ariza',
    CONTACTED: 'Bog‘lanilgan',
    QUALIFIED: 'Mos',
    ENROLLED: 'Yozilgan',
    LOST: 'Yo‘qotilgan',
    REJECTED: 'Rad etilgan',
};
const BOOKING_STATUS_LABELS: Record<string, string> = {
    PENDING: 'Kutilmoqda',
    CONFIRMED: 'Tasdiqlangan',
    COMPLETED: 'Yakunlangan',
    CANCELLED: 'Bekor qilingan',
};
const VEHICLE_STATUS_LABELS: Record<string, string> = {
    ACTIVE: 'Faol',
    MAINTENANCE: 'Ta’mirda',
    INACTIVE: 'Nofaol',
};
const GPS_ALERT_LABELS: Record<string, string> = {
    OFF_ROUTE: 'Yo‘ldan chiqish',
    PERSONAL_USE: 'Shaxsiy foydalanish',
    SPEEDING: 'Tezlik oshirish',
    DEVICE_OFFLINE: 'Qurilma o‘chiq',
    GEOFENCE_EXIT: 'Hududdan chiqish',
    FUEL_VISIT: 'Yoqilg‘i quyish',
    PRACTICE_AREA_ENTER: 'Mashq poligoni',
};
const REQUEST_STATUS_LABELS: Record<string, string> = {
    OPEN: 'Yangi',
    IN_PROGRESS: 'Jarayonda',
    RESOLVED: 'Yechilgan',
    REJECTED: 'Rad etilgan',
};
const ATTENDANCE_STATUS_LABELS: Record<string, string> = {
    PRESENT: 'Qatnashgan',
    LATE: 'Kechikkan',
    ABSENT: 'Yo‘q',
    EXCUSED: 'Sababli',
    UNMARKED: 'Belgilanmagan',
};
const ALL_STATUS_LABELS: Record<string, string> = {
    ...STUDENT_STATUS_LABELS,
    ...PAYMENT_STATUS_LABELS,
    ...CRM_STATUS_LABELS,
    ...BOOKING_STATUS_LABELS,
    ...VEHICLE_STATUS_LABELS,
    ...GPS_ALERT_LABELS,
    ...REQUEST_STATUS_LABELS,
    ...ATTENDANCE_STATUS_LABELS,
    CASH: 'Naqd',
    CLICK: 'Click',
    PAYME: 'Payme',
    UZUM: 'Uzum',
    UZUM_NASIYA: 'Uzum Nasiya',
    NASIYA: 'Nasiya',
    APELSIN: 'Apelsin',
    PAYNET: 'Paynet',
    CARD: 'Karta',
    BANK: 'Bank',
    THEORY: 'Nazariy',
    PRACTICAL: 'Amaliy',
    DRIVER: 'Avtobus haydovchisi',
    TEACHER: 'O‘qituvchi',
    HEAD_TEACHER: 'O‘quv ishlari bo‘yicha o‘rinbosar',
    DIRECTOR: 'Direktor',
    MODERATOR: 'Moderator',
    CLASS_TEACHER: 'Sinf rahbari',
    ACCOUNTANT: 'Hisobchi',
    REGISTRAR: 'Qabul bo‘limi',
    MECHANIC: 'Mexanik',
};
export function statusLabel(status: string | null | undefined): string {
    if (!status)
        return '—';
    return ALL_STATUS_LABELS[status] ?? status;
}
