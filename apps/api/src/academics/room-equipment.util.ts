import { NotFoundException } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

/** Xona jihozlari: { items: [{ name, qty }] }. Eski formatdagi (desks/tables/... + extras) ma’lumot ham o‘qiladi. */
type RoomEquipmentItem = { name: string; qty: number };

export type RoomEquipment = {
    items: RoomEquipmentItem[];
};

const LEGACY_EQUIP_LABELS: Array<{ key: string; label: string }> = [
    { key: 'desks', label: 'Parta' },
    { key: 'tables', label: 'Stol' },
    { key: 'chairs', label: 'Stul' },
    { key: 'boards', label: 'Doska' },
    { key: 'cabinets', label: 'Shkaf' },
    { key: 'computers', label: 'Kompyuter' },
    { key: 'projectors', label: 'Proyektor' },
];

function qty(n: unknown): number {
    const v = typeof n === 'number' ? n : Number(n);
    if (!Number.isFinite(v) || v < 0)
        return 0;
    return Math.min(Math.floor(v), 9999);
}

function normalizeItems(raw: unknown): RoomEquipmentItem[] {
    if (!Array.isArray(raw))
        return [];
    const out: RoomEquipmentItem[] = [];
    const seen = new Set<string>();
    for (const item of raw) {
        if (!item || typeof item !== 'object')
            continue;
        const name = String((item as { name?: unknown }).name ?? '').trim().slice(0, 80);
        if (!name)
            continue;
        const key = name.toLocaleLowerCase('uz');
        if (seen.has(key))
            continue;
        seen.add(key);
        const n = qty((item as { qty?: unknown }).qty);
        if (n <= 0)
            continue;
        out.push({ name, qty: n });
        if (out.length >= 60)
            break;
    }
    return out;
}

function itemsFromLegacy(raw: Record<string, unknown>): RoomEquipmentItem[] {
    const items: RoomEquipmentItem[] = [];
    for (const { key, label } of LEGACY_EQUIP_LABELS) {
        const n = qty(raw[key]);
        if (n > 0)
            items.push({ name: label, qty: n });
    }
    items.push(...normalizeItems(raw.extras));
    return normalizeItems(items);
}

export function normalizeEquipment(raw?: Record<string, unknown> | null): RoomEquipment {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
        return { items: [] };
    }
    if (Array.isArray(raw.items)) {
        return { items: normalizeItems(raw.items) };
    }
    return { items: itemsFromLegacy(raw) };
}

export function parseEquipment(raw: unknown): RoomEquipment {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
        return { items: [] };
    }
    return normalizeEquipment(raw as Record<string, unknown>);
}

export async function assertResponsibleStaff(
    prisma: PrismaService,
    organizationId: string,
    staffId: string | undefined | null,
): Promise<string | null | undefined> {
    if (staffId === undefined)
        return undefined;
    if (!staffId)
        return null;
    const staff = await prisma.user.findFirst({
        where: {
            id: staffId,
            organizationId,
            role: { notIn: [UserRole.STUDENT, UserRole.PARENT] },
            isActive: true,
        },
        select: { id: true },
    });
    if (!staff)
        throw new NotFoundException('Mas\'ul hodim topilmadi');
    return staff.id;
}
