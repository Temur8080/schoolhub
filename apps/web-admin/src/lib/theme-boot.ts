/** Server va client uchun umumiy: <head> ichidagi tema skripti. */
export const DEFAULT_THEME = 'sapphire' as const;
export const KEY_THEME = 'sh-theme';
export const KEY_MODE = 'sh-mode';
export const KEY_NAV = 'sh-nav';

/**
 * Sahifa chizilishidan oldin <head> ichida ishlaydi (oq "miltillash" bo'lmasin).
 * layout.tsx shu matnni inline script sifatida qo'yadi.
 */
export const THEME_BOOT_SCRIPT = `(function(){try{var d=document.documentElement,l=localStorage;var t=l.getItem('${KEY_THEME}')||'${DEFAULT_THEME}';var m=l.getItem('${KEY_MODE}')||'light';if(m==='system'){m=matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'}d.setAttribute('data-theme',t);d.setAttribute('data-mode',m);d.setAttribute('data-nav',l.getItem('${KEY_NAV}')||'open');}catch(e){}})();`;

