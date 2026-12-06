'use client';

export type SalaryPeriod = 'HOUR' | 'DAY' | 'WEEK' | 'MONTH';

export const PERIOD_OPTIONS: Array<{
    value: SalaryPeriod;
    label: string;
    hint: string;
}> = [
    { value: 'HOUR', label: 'Soat', hint: 'Haqiqiy ishlangan soat × stavka' },
    { value: 'DAY', label: 'Kun', hint: 'Har kelgan ish kuni uchun' },
    { value: 'WEEK', label: 'Hafta', hint: 'Haftalik ÷ ish kunlari (kuniga)' },
    { value: 'MONTH', label: 'Oy', hint: 'Oylik ÷ oy ish kunlari (kuniga)' },
];
