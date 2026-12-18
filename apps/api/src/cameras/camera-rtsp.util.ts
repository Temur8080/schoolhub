import { CameraVendor } from '@prisma/client';
/**
 * Asosiy oqim (yuqori sifat, katta bitrate). Jonli ko'rish va thumbnail uchun
 * sub oqim ishlatiladi — buildRtspSubUrl. Sub oqim noma'lum vendor uchun null.
 */
export function buildRtspUrl(opts: {
    vendor: CameraVendor;
    ipAddress: string;
    port?: number | null;
    username: string;
    password: string;
    channel?: number | null;
}): string {
    return buildStreamUrl({ ...opts, stream: 'main' }) as string;
}

/** Sub oqim URL'i yoki null (vendor sub oqimni qo'llamasa). */
export function buildRtspSubUrl(opts: {
    vendor: CameraVendor;
    ipAddress: string;
    port?: number | null;
    username: string;
    password: string;
    channel?: number | null;
}): string | null {
    return buildStreamUrl({ ...opts, stream: 'sub' });
}

function buildStreamUrl(opts: {
    vendor: CameraVendor;
    ipAddress: string;
    port?: number | null;
    username: string;
    password: string;
    channel?: number | null;
    stream: 'main' | 'sub';
}): string | null {
    const user = encodeURIComponent(opts.username);
    const pass = encodeURIComponent(opts.password);
    const ip = opts.ipAddress;
    const port = opts.port ?? 554;
    const channel = opts.channel ?? 1;
    const sub = opts.stream === 'sub';
    switch (opts.vendor) {
        case CameraVendor.HIKVISION:
            // Hikvision: kanal N oqimlari = N*100+1 (asosiy), N*100+2 (sub).
            return `rtsp://${user}:${pass}@${ip}:${port}/Streaming/Channels/${channel * 100 + (sub ? 2 : 1)}`;
        case CameraVendor.DAHUA:
            return `rtsp://${user}:${pass}@${ip}:${port}/cam/realmonitor?channel=${channel}&subtype=${sub ? 1 : 0}`;
        case CameraVendor.ONVIF:
        case CameraVendor.GENERIC:
        default:
            return sub ? null : `rtsp://${user}:${pass}@${ip}:${port}/`;
    }
}
export function vendorFromDiscoveryHint(hint?: string | null): CameraVendor {
    const h = (hint ?? '').toLowerCase();
    if (h.includes('hikvision') || h.includes('hiksemi') || /(^|[^a-z])hik([^a-z]|$)/.test(h))
        return CameraVendor.HIKVISION;
    if (h.includes('dahua') || h.includes('amcrest'))
        return CameraVendor.DAHUA;
    if (h.includes('onvif'))
        return CameraVendor.ONVIF;
    return CameraVendor.GENERIC;
}
