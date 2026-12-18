'use client';
import type { ButtonHTMLAttributes, CSSProperties, ReactNode } from 'react';

/** O‘lcham app/controls.css dagi --control-h / --control-r bilan bir xil. */
const squareStyle: CSSProperties = {
  width: 'var(--control-h)',
  height: 'var(--control-h)',
  padding: 0,
  borderRadius: 'var(--control-r)',
  fontSize: 18,
  lineHeight: 1,
  flexShrink: 0,
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
};

export function IconPlus({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden>
      <line x1="12" y1="5" x2="12" y2="19" />
      <line x1="5" y1="12" x2="19" y2="12" />
    </svg>
  );
}

export function IconDownload({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
      <polyline points="7 10 12 15 17 10" />
      <line x1="12" y1="15" x2="12" y2="3" />
    </svg>
  );
}

export function IconEdit({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
      <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
      <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
    </svg>
  );
}

export function IconDelete({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
      <polyline points="3 6 5 6 21 6" />
      <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
      <line x1="10" y1="11" x2="10" y2="17" />
      <line x1="14" y1="11" x2="14" y2="17" />
    </svg>
  );
}

type IconActionButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  label: string;
  variant?: 'primary' | 'secondary' | 'ghost';
  children: ReactNode;
};

/** Square icon-only toolbar action (add / download / etc.). */
export function IconActionButton({
  label,
  variant = 'primary',
  children,
  className = '',
  style,
  ...rest
}: IconActionButtonProps) {
  const variantClass =
    variant === 'primary'
      ? 'btn btn-primary'
      : variant === 'secondary'
        ? 'btn btn-secondary'
        : 'icon-btn icon-btn-copy';
  return (
    <button
      type="button"
      className={`${variantClass} ${className}`.trim()}
      title={label}
      aria-label={label}
      style={{ ...squareStyle, ...style }}
      {...rest}
    >
      {children}
    </button>
  );
}

/** Download / export toolbar button. */
export function ToolbarDownloadButton({
  label = 'Excelga yuklab olish',
  onClick,
  disabled,
}: {
  label?: string;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button type="button" className="icon-btn icon-btn-excel" title={label} aria-label={label} onClick={onClick} disabled={disabled} style={squareStyle}>
      {/* jadval fayli (xlsx) — Excel yashil rangida */}
      <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
        <path d="M14 3v5h5" />
        <rect x="8" y="11.5" width="8" height="6" rx="1" />
        <path d="M8 14.5h8M12 11.5v6" />
      </svg>
    </button>
  );
}
