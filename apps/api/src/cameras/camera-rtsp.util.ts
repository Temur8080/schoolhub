import { CameraVendor } from '@prisma/client';
export function buildRtspUrl(opts: {
    vendor: CameraVendor;
    ipAddress: string;
    port?: number | null;
    username: string;
    password: string;
    channel?: number | null;
}): string {
    const user = encodeURIComponent(opts.username);
    const pass = encodeURIComponent(opts.password);
    const ip = opts.ipAddress;
    const port = opts.port ?? 554;
    const channel = opts.channel ?? 1;
    switch (opts.vendor) {
        case CameraVendor.HIKVISION:
            // Hikvision: kanal N asosiy oqimi = N*100+1 (1-kanal → 101, 2-kanal → 201).
            return `rtsp://${user}:${pass}@${ip}:${port}/Streaming/Channels/${channel * 100 + 1}`;
        case CameraVendor.DAHUA:
            return `rtsp://${user}:${pass}@${ip}:${port}/cam/realmonitor?channel=${channel}&subtype=0`;
        case CameraVendor.ONVIF:
        case CameraVendor.GENERIC:
        default:
            return `rtsp://${user}:${pass}@${ip}:${port}/`;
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
