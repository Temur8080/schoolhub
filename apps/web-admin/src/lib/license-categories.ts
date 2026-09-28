'use client';
import { api } from '@/lib/api';

export const DEFAULT_LICENSE_CATEGORIES = ['A1', 'A', 'B', 'C', 'D', 'BE', 'CE', 'DE'];

type Listener = () => void;

let orgIdCache: string | null = null;
let categoriesCache: string[] = [...DEFAULT_LICENSE_CATEGORIES];
let loadPromise: Promise<string[]> | null = null;
const listeners = new Set<Listener>();

function emit() {
    listeners.forEach((listener) => listener());
}

function normalizeList(list: string[], extra?: string): string[] {
    const next: string[] = [];
    for (const item of list) {
        const value = item.trim().toUpperCase().replace(/\s+/g, '');
        if (value && !next.includes(value)) next.push(value);
    }
    if (extra) {
        const value = extra.trim().toUpperCase().replace(/\s+/g, '');
        if (value && !next.includes(value)) next.push(value);
    }
    return next.length > 0 ? next : [...DEFAULT_LICENSE_CATEGORIES];
}

export function getLicenseCategoriesSnapshot(): string[] {
    return categoriesCache;
}

export function subscribeLicenseCategories(listener: Listener): () => void {
    listeners.add(listener);
    return () => {
        listeners.delete(listener);
    };
}

export async function ensureLicenseCategoriesLoaded(orgId: string): Promise<string[]> {
    if (!orgId) return categoriesCache;
    if (orgIdCache === orgId) {
        if (loadPromise) return loadPromise;
        return categoriesCache;
    }
    orgIdCache = orgId;
    loadPromise = api<{ categories: string[]; defaults?: string[] }>(
        `/organizations/${orgId}/license-categories`,
    )
        .then((data) => {
            const fromApi = data.categories?.length
                ? data.categories
                : (data.defaults ?? DEFAULT_LICENSE_CATEGORIES);
            categoriesCache = normalizeList(fromApi);
            emit();
            return categoriesCache;
        })
        .catch(() => {
            categoriesCache = [...DEFAULT_LICENSE_CATEGORIES];
            emit();
            return categoriesCache;
        })
        .finally(() => {
            loadPromise = null;
        });
    return loadPromise;
}

export async function addLicenseCategory(orgId: string, raw: string): Promise<{
    categories: string[];
    category: string;
}> {
    const category = raw.trim().toUpperCase().replace(/\s+/g, '');
    if (!category) throw new Error('Toifa kiriting');
    const res = await api<{ categories: string[]; category: string }>(
        `/organizations/${orgId}/license-categories`,
        { method: 'POST', body: JSON.stringify({ category }) },
    );
    categoriesCache = normalizeList(res.categories ?? [], res.category);
    orgIdCache = orgId;
    emit();
    return { categories: categoriesCache, category: res.category };
}

export async function removeLicenseCategory(orgId: string, raw: string): Promise<{
    categories: string[];
    category: string;
}> {
    const category = raw.trim().toUpperCase().replace(/\s+/g, '');
    if (!category) throw new Error('Toifa kiriting');
    const res = await api<{ categories: string[]; category: string }>(
        `/organizations/${orgId}/license-categories/${encodeURIComponent(category)}`,
        { method: 'DELETE' },
    );
    categoriesCache = normalizeList(res.categories ?? []);
    orgIdCache = orgId;
    emit();
    return { categories: categoriesCache, category: res.category };
}

export function includeLicenseCategoryLocally(value: string) {
    const category = value.trim().toUpperCase().replace(/\s+/g, '');
    if (!category || categoriesCache.includes(category)) return;
    categoriesCache = [...categoriesCache, category];
    emit();
}
