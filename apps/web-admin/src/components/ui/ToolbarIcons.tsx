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

export function IconWallet({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M19 7V6a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-5" />
      <path d="M19 7H9a2 2 0 0 0-2 2v1" />
      <path d="M21 12h-4a1 1 0 0 0 0 2h4v-2Z" />
    </svg>
  );
}

export function IconUserPlus({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
      <circle cx="9" cy="7" r="4" />
      <line x1="19" y1="8" x2="19" y2="14" />
      <line x1="22" y1="11" x2="16" y2="11" />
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

/** Soft outlined square icon button (restocontrol-style toolbar). */
export function SoftIconButton({
  label,
  onClick,
  disabled,
  children,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      className="toolbar-soft-btn"
      title={label}
      aria-label={label}
      onClick={onClick}
      disabled={disabled}
    >
      {children}
    </button>
  );
}

/** Primary “+” toolbar button for creating records. */
export function ToolbarAddButton({
  label,
  onClick,
  disabled,
  soft = false,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  soft?: boolean;
}) {
  if (soft) {
    return (
      <SoftIconButton label={label} onClick={onClick} disabled={disabled}>
        <IconUserPlus size={18} />
      </SoftIconButton>
    );
  }
  return (
    <IconActionButton label={label} onClick={onClick} disabled={disabled}>
      <IconPlus />
    </IconActionButton>
  );
}

/** Lavozim / ish haqqi — soft wallet icon */
export function ToolbarSalaryButton({
  label = 'Lavozim va ish haqqi',
  onClick,
  disabled,
}: {
  label?: string;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <SoftIconButton label={label} onClick={onClick} disabled={disabled}>
      <IconWallet size={18} />
    </SoftIconButton>
  );
}

/** Download / export toolbar button. */
export function ToolbarDownloadButton({
  label = 'Yuklab olish',
  onClick,
  disabled,
}: {
  label?: string;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <IconActionButton label={label} variant="ghost" onClick={onClick} disabled={disabled}>
      <IconDownload />
    </IconActionButton>
  );
}
