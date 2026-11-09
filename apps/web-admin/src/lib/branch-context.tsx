'use client';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode, } from 'react';
import { api, getUser } from '@/lib/api';
import { hasMultipleBranches, isOrgWideRole, shouldShowBranchColumn, shouldShowBranchFilter, shouldShowGlobalBranchSelector, soleBranchId, } from '@/lib/branch-ui';

const STORAGE_KEY = 'avtomaktab.activeBranchId';

export type Branch = {
    id: string;
    name: string;
    address?: string | null;
    phone?: string | null;
    isActive?: boolean;
    _count?: {
        students: number;
        groups: number;
        users: number;
    };
};

type BranchContextValue = {
    branches: Branch[];
    activeBranchId: string;
    setActiveBranchId: (id: string) => void;
    branchQuery: string;
    isMultiBranch: boolean;
    showBranchFilter: boolean;
    showBranchColumn: boolean;
    showGlobalSelector: boolean;
    createBranchId: string;
    refreshBranches: (opts?: {
        includeInactive?: boolean;
    }) => Promise<Branch[]>;
    loading: boolean;
};

const BranchContext = createContext<BranchContextValue | null>(null);

function readStoredBranchId(): string {
    if (typeof window === 'undefined')
        return '';
    try {
        return localStorage.getItem(STORAGE_KEY) ?? '';
    }
    catch {
        return '';
    }
}

function writeStoredBranchId(id: string) {
    if (typeof window === 'undefined')
        return;
    try {
        if (id)
            localStorage.setItem(STORAGE_KEY, id);
        else
            localStorage.removeItem(STORAGE_KEY);
    }
    catch {
    }
}

export function BranchProvider({ children }: {
    children: ReactNode;
}) {
    const user = getUser();
    const orgId = user?.organizationId;
    const role = user?.role;
    const orgWide = isOrgWideRole(role);
    const [branches, setBranches] = useState<Branch[]>([]);
    const [storedBranchId, setStoredBranchId] = useState('');
    const [loading, setLoading] = useState(false);
    const [hydrated, setHydrated] = useState(false);

    useEffect(() => {
        setStoredBranchId(readStoredBranchId());
        setHydrated(true);
    }, []);

    const refreshBranches = useCallback(async (opts?: {
        includeInactive?: boolean;
    }) => {
        if (!orgId) {
            setBranches([]);
            return [];
        }
        setLoading(true);
        try {
            const q = opts?.includeInactive ? '?includeInactive=true' : '';
            const list = await api<Branch[]>(`/organizations/${orgId}/branches${q}`);
            setBranches(list);
            return list;
        }
        catch (e) {
            console.error(e);
            return [];
        }
        finally {
            setLoading(false);
        }
    }, [orgId]);

    useEffect(() => {
        if (!orgId) {
            setBranches([]);
            return;
        }
        void refreshBranches();
    }, [orgId, refreshBranches]);

    const setActiveBranchId = useCallback((id: string) => {
        setStoredBranchId((prev) => {
            if (prev === id)
                return prev;
            writeStoredBranchId(id);
            return id;
        });
    }, []);

    const isMultiBranch = hasMultipleBranches(branches);
    const userBranchId = user?.branchId ?? '';

    // Bitta effekt — bir-birini bekor qiladigan setState siklidan qochish
    // (eski: force branchId + single-branch clear → Maximum update depth).
    useEffect(() => {
        if (!hydrated)
            return;
        let next = storedBranchId;
        if (!isMultiBranch) {
            next = '';
        }
        else if (!orgWide && userBranchId) {
            next = userBranchId;
        }
        else if (storedBranchId && branches.length > 0 && !branches.some((b) => b.id === storedBranchId)) {
            next = '';
        }
        if (next !== storedBranchId) {
            setActiveBranchId(next);
        }
    }, [
        hydrated,
        isMultiBranch,
        orgWide,
        userBranchId,
        branches,
        storedBranchId,
        setActiveBranchId,
    ]);

    const activeBranchId = isMultiBranch ? storedBranchId : '';
    const branchQuery = activeBranchId
        ? `?branchId=${encodeURIComponent(activeBranchId)}`
        : '';
    const createBranchId = (isMultiBranch ? storedBranchId : '') || soleBranchId(branches);

    const value = useMemo<BranchContextValue>(() => ({
        branches,
        activeBranchId,
        setActiveBranchId,
        branchQuery,
        isMultiBranch,
        showBranchFilter: shouldShowBranchFilter(role, branches),
        showBranchColumn: shouldShowBranchColumn(branches),
        showGlobalSelector: shouldShowGlobalBranchSelector(role, branches) && !!orgId,
        createBranchId,
        refreshBranches,
        loading,
    }), [
        branches,
        activeBranchId,
        setActiveBranchId,
        branchQuery,
        isMultiBranch,
        role,
        orgId,
        createBranchId,
        refreshBranches,
        loading,
    ]);

    return <BranchContext.Provider value={value}>{children}</BranchContext.Provider>;
}

export function useBranchContext(): BranchContextValue {
    const ctx = useContext(BranchContext);
    if (!ctx) {
        throw new Error('useBranchContext must be used within BranchProvider');
    }
    return ctx;
}
