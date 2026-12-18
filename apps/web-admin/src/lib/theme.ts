'use client';
import { useCallback, useEffect, useState } from 'react';

export type ThemeId =
    | 'sapphire'
    | 'emerald'
    | 'topaz'
    | 'aquamarine'
    | 'amethyst'
    | 'ruby'
    | 'citrine'
    | 'tourmaline'
    | 'onyx'
    | 'diamond';
export type ThemeMode = 'light' | 'dark' | 'system';
export type NavMode = 'open' | 'collapsed' | 'dock';

export const THEMES: Array<{ id: ThemeId; name: string; hint: string; swatch: string }> = [
    { id: 'sapphire', name: 'Sapphire', hint: 'Moviy', swatch: '#4f6bff' },
    { id: 'emerald', name: 'Emerald', hint: 'Yashil', swatch: '#10b981' },
    { id: 'topaz', name: 'Topaz', hint: 'Iliq to‘q sariq', swatch: '#ea6a1f' },
    { id: 'aquamarine', name: 'Aquamarine', hint: 'Dengiz', swatch: '#2b9fc7' },
    { id: 'amethyst', name: 'Amethyst', hint: 'Binafsha', swatch: '#8b5cf6' },
    { id: 'ruby', name: 'Ruby', hint: 'Qizil', swatch: '#e11d48' },
    { id: 'citrine', name: 'Citrine', hint: 'Oltin', swatch: '#c98a04' },
    { id: 'tourmaline', name: 'Tourmaline', hint: 'Firuza', swatch: '#0f7a7a' },
    { id: 'onyx', name: 'Onyx', hint: 'Grafit', swatch: '#3a3f4b' },
    { id: 'diamond', name: 'Diamond', hint: 'Oq-qora', swatch: '#111318' },
];

import { DEFAULT_THEME, KEY_MODE, KEY_NAV, KEY_THEME } from './theme-boot';
export { DEFAULT_THEME };

function read<T extends string>(key: string, fallback: T): T {
    try {
        return (window.localStorage.getItem(key) as T) || fallback;
    }
    catch {
        return fallback;
    }
}
function write(key: string, value: string) {
    try {
        window.localStorage.setItem(key, value);
    }
    catch {
    }
}
function resolveMode(mode: ThemeMode): 'light' | 'dark' {
    if (mode !== 'system')
        return mode;
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}
function animate() {
    const el = document.documentElement;
    el.classList.add('theme-anim');
    window.setTimeout(() => el.classList.remove('theme-anim'), 380);
}
function applyMeta(mode: 'light' | 'dark') {
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta)
        meta.setAttribute('content', mode === 'dark' ? '#07090f' : '#f4f5f9');
}

/** Tema, rejim va menyu ko'rinishi — localStorage'da saqlanadi, <html> atributlarida qo'llanadi. */
export function useThemePrefs() {
    const [theme, setThemeState] = useState<ThemeId>(DEFAULT_THEME);
    const [mode, setModeState] = useState<ThemeMode>('light');
    const [nav, setNavState] = useState<NavMode>('open');

    useEffect(() => {
        setThemeState(read(KEY_THEME, DEFAULT_THEME));
        setModeState(read<ThemeMode>(KEY_MODE, 'light'));
        // eski "sidebar-collapsed" sozlamasini ko'chiramiz
        let n = read<NavMode | ''>(KEY_NAV, '');
        if (!n) {
            n = read<string>('sidebar-collapsed', '0') === '1' ? 'collapsed' : 'open';
        }
        setNavState(n as NavMode);
        document.documentElement.setAttribute('data-nav', n);
    }, []);

    useEffect(() => {
        if (mode !== 'system')
            return;
        const mq = window.matchMedia('(prefers-color-scheme: dark)');
        const onChange = () => {
            const m = resolveMode('system');
            document.documentElement.setAttribute('data-mode', m);
            applyMeta(m);
        };
        mq.addEventListener('change', onChange);
        return () => mq.removeEventListener('change', onChange);
    }, [mode]);

    const setTheme = useCallback((t: ThemeId) => {
        animate();
        setThemeState(t);
        write(KEY_THEME, t);
        document.documentElement.setAttribute('data-theme', t);
    }, []);
    const setMode = useCallback((m: ThemeMode) => {
        animate();
        setModeState(m);
        write(KEY_MODE, m);
        const r = resolveMode(m);
        document.documentElement.setAttribute('data-mode', r);
        applyMeta(r);
    }, []);
    const setNav = useCallback((n: NavMode) => {
        setNavState(n);
        write(KEY_NAV, n);
        write('sidebar-collapsed', n === 'collapsed' ? '1' : '0');
        document.documentElement.setAttribute('data-nav', n);
    }, []);

    return { theme, mode, nav, setTheme, setMode, setNav };
}
