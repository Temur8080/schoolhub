import { BadRequestException, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import type { Response } from 'express';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { PrismaService } from '../prisma/prisma.service';
import { JwtPayload } from '../common/current-user.decorator';
import { BranchScopeService } from '../common/branch-scope.service';
import { ResourceAccessService } from '../common/resource-access.service';
const DEFAULT_STREAM_PORT = 9191;
@Injectable()
export class CamerasHlsProxyService {
    constructor(private prisma: PrismaService, private branchScope: BranchScopeService, private access: ResourceAccessService) { }
    private async getCameraWithAgent(organizationId: string, cameraId: string, user: JwtPayload) {
        this.access.assertOrgAccess(user, organizationId);
        const camera = await this.prisma.securityCamera.findFirst({
            where: { id: cameraId, organizationId, isActive: true },
            include: { agent: true },
        });
        if (!camera)
            throw new NotFoundException('Kamera topilmadi');
        const scopeBranch = this.branchScope.resolveListBranchId(user);
        if (scopeBranch && camera.branchId && camera.branchId !== scopeBranch) {
            throw new NotFoundException('Kamera ko\'rish huquqi yo\'q');
        }
        if (!camera.agent) {
            throw new ServiceUnavailableException('PC agent ulanmagan');
        }
        if (!camera.externalId) {
            throw new ServiceUnavailableException('Kamera identifikatori yo\'q');
        }
        return camera;
    }
    private streamBases(publicUrl: string | null | undefined): string[] {
        const port = publicUrl?.match(/:(\d+)(?:\/|$)/)?.[1] ?? String(DEFAULT_STREAM_PORT);
        const candidates = [
            publicUrl?.replace(/\/$/, ''),
            `http://127.0.0.1:${port}`,
            `http://localhost:${port}`,
        ].filter((v): v is string => Boolean(v));
        return [...new Set(candidates)];
    }
    private async fetchFromAgent(bases: string[], path: string, retries = 4, retryDelayMs = 1500): Promise<globalThis.Response> {
        let lastError: unknown;
        for (let attempt = 0; attempt < retries; attempt += 1) {
            for (const base of bases) {
                const url = `${base}${path}`;
                try {
                    const res = await fetch(url, { signal: AbortSignal.timeout(10000) });
                    if (res.ok)
                        return res;
                    lastError = new Error(`${res.status} ${url}`);
                }
                catch (err) {
                    lastError = err;
                }
            }
            if (attempt < retries - 1) {
                await new Promise((r) => setTimeout(r, retryDelayMs));
            }
        }
        throw new ServiceUnavailableException(`Agent HLS serveriga ulanib bo'lmadi (${String(lastError)})`);
    }
    private rewritePlaylist(playlist: string, apiBase: string, orgId: string, cameraId: string, token?: string) {
        const q = token ? `?token=${encodeURIComponent(token)}` : '';
        const prefix = `${apiBase}/organizations/${orgId}/cameras/${cameraId}/hls`;
        return playlist
            .split('\n')
            .map((line) => {
            const trimmed = line.trim();
            if (!trimmed || trimmed.startsWith('#'))
                return line;
            if (trimmed.startsWith('http://') || trimmed.startsWith('https://'))
                return trimmed;
            return `${prefix}/${trimmed}${q}`;
        })
            .join('\n');
    }
    async proxySegment(organizationId: string, cameraId: string, user: JwtPayload, fileName: string, res: Response, token?: string) {
        // Agent yo'li shu nomdan quriladi: "../" orqali agentning boshqa endpointlariga chiqib ketmasin.
        if (!/^[A-Za-z0-9_-][A-Za-z0-9._-]{0,80}\.(m3u8|ts|m4s|mp4|aac)$/.test(fileName) || fileName.includes('..')) {
            throw new BadRequestException('Noto‘g‘ri fayl nomi');
        }
        const camera = await this.getCameraWithAgent(organizationId, cameraId, user);
        const safeId = camera.externalId!.replace(/[^a-zA-Z0-9._-]/g, '_');
        const bases = this.streamBases(camera.agent!.publicUrl);
        const path = `/hls/${safeId}/${fileName}`;
        const isPlaylist = fileName.endsWith('.m3u8');
        // Segment qisqa umrli: ko'p kutsak, agent uni o'chirib yuboradi — tez qayta urinamiz.
        const upstream = await this.fetchFromAgent(bases, path, isPlaylist ? 6 : 3, isPlaylist ? 1500 : 250);
        const contentType = fileName.endsWith('.m3u8')
            ? 'application/vnd.apple.mpegurl'
            : upstream.headers.get('content-type') || 'video/mp2t';
        if (fileName.endsWith('.m3u8')) {
            const text = await upstream.text();
            const fwdProto = (res.req.get('x-forwarded-proto') || '').split(',')[0].trim();
            const fwdHost = (res.req.get('x-forwarded-host') || '').split(',')[0].trim();
            const proto = fwdProto || res.req.protocol || 'https';
            const host = fwdHost || res.req.get('host') || 'localhost';
            // Always prefer https for public playlist URLs (mixed-content safe).
            const safeProto = proto === 'http' && !/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host) ? 'https' : proto;
            const apiBase = `${safeProto}://${host}/api/v1`;
            const body = this.rewritePlaylist(text, apiBase, organizationId, cameraId, token);
            res.setHeader('Content-Type', contentType);
            res.setHeader('Cache-Control', 'no-cache');
            res.setHeader('Access-Control-Allow-Origin', '*');
            res.send(body);
            return;
        }
        res.setHeader('Content-Type', contentType);
        res.setHeader('Cache-Control', 'no-cache');
        res.setHeader('Access-Control-Allow-Origin', '*');
        const length = upstream.headers.get('content-length');
        if (length)
            res.setHeader('Content-Length', length);
        if (!upstream.body) {
            res.end();
            return;
        }
        // Segmentni to'liq xotiraga yuklamasdan, kelgan zahoti pleyerga uzatamiz.
        try {
            await pipeline(Readable.fromWeb(upstream.body as never), res);
        }
        catch {
            // Pleyer ulanishni uzgan (keyingi segmentga o'tgan) — xato emas.
        }
    }
    async getPlaybackInfo(organizationId: string, cameraId: string, user: JwtPayload, token?: string) {
        await this.getCameraWithAgent(organizationId, cameraId, user);
        const q = token ? `?token=${encodeURIComponent(token)}` : '';
        return {
            type: 'hls' as const,
            url: `/organizations/${organizationId}/cameras/${cameraId}/hls/index.m3u8${q}`,
        };
    }
}
