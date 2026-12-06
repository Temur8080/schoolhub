/**
 * Belgilar o‘lchami: ko‘cha darajasida (zoom ≥ 13) to‘liq o‘lcham, shahar/viloyat
 * ko‘rinishida biroz kichrayadi (0.8 gacha) — tiqilinch bo‘lmasin. Ilgari teskari
 * edi: yaqinlashganda belgilar 0.48 gacha kichrayib, yozuvlar o‘qilmay qolardi.
 */
export function mapPinScale(zoom: number): number {
    if (zoom >= 13)
        return 1;
    if (zoom <= 10)
        return 0.8;
    return Math.round((0.8 + (zoom - 10) * (0.2 / 3)) * 100) / 100;
}

export type MapPoint = { lat: number; lng: number };

function metersPerPixel(lat: number, zoom: number): number {
    return (40075016.686 * Math.cos((lat * Math.PI) / 180)) / (2 ** (zoom + 8));
}

function cellKey(lat: number, lng: number, zoom: number): string {
    const mpp = metersPerPixel(lat, zoom);
    const cellM = Math.max(28, mpp * 36);
    const latCell = Math.round((lat * 111320) / cellM);
    const lngCell = Math.round((lng * 111320 * Math.cos((lat * Math.PI) / 180)) / cellM);
    return `${latCell}:${lngCell}`;
}

export function spiderfyPoints<T extends MapPoint>(items: T[], zoom: number): Array<T & { clusterCount?: number; clustered?: boolean }> {
    if (items.length < 2)
        return items.map((item) => ({ ...item }));
    const groups = new Map<string, T[]>();
    for (const item of items) {
        const key = cellKey(item.lat, item.lng, zoom);
        const list = groups.get(key);
        if (list)
            list.push(item);
        else
            groups.set(key, [item]);
    }
    const out: Array<T & { clusterCount?: number; clustered?: boolean }> = [];
    for (const group of groups.values()) {
        if (group.length === 1) {
            out.push({ ...group[0] });
            continue;
        }
        if (zoom < 13) {
            const lat = group.reduce((s, p) => s + p.lat, 0) / group.length;
            const lng = group.reduce((s, p) => s + p.lng, 0) / group.length;
            out.push({ ...group[0], lat, lng, clusterCount: group.length, clustered: true });
            continue;
        }
        const mpp = metersPerPixel(group[0].lat, zoom);
        const radiusM = Math.min(42, 16 + group.length * 3) * mpp;
        const lat0 = group.reduce((s, p) => s + p.lat, 0) / group.length;
        const lng0 = group.reduce((s, p) => s + p.lng, 0) / group.length;
        const cos = Math.cos((lat0 * Math.PI) / 180) || 1;
        for (let i = 0; i < group.length; i++) {
            const angle = (i * 2 * Math.PI) / group.length - Math.PI / 2;
            out.push({
                ...group[i],
                lat: lat0 + (Math.sin(angle) * radiusM) / 111320,
                lng: lng0 + (Math.cos(angle) * radiusM) / (111320 * cos),
            });
        }
    }
    return out;
}
