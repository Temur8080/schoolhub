export function formatAttendanceDelta(delta: number | null) {
    if (delta == null)
        return '';
    if (delta === 0)
        return '[0]';
    const sign = delta > 0 ? '+' : '-';
    return `[${sign}${Math.abs(delta)}]`;
}
export function checkInDeltaClass(delta: number | null) {
    if (delta == null)
        return 'attendance-delta--empty';
    if (delta > 0)
        return 'attendance-delta--late';
    if (delta < 0)
        return 'attendance-delta--early';
    return 'attendance-delta--ontime';
}
export function checkOutDeltaClass(delta: number | null) {
    if (delta == null)
        return 'attendance-delta--empty';
    if (delta > 0)
        return 'attendance-delta--late';
    if (delta < 0)
        return 'attendance-delta--early-out';
    return 'attendance-delta--ontime';
}
