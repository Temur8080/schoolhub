'use client';

import { useEffect, useRef, type InputHTMLAttributes } from 'react';

const PHONE_PREFIX = '+998';

export function moneyDigits(raw: string | null | undefined): string {
  return String(raw ?? '').replace(/\D/g, '').replace(/^0+(?=\d)/, '');
}

export function groupThousands(digits: string): string {
  if (!digits) return '';
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}

/** Bo‘sh yoki faqat prefiks bo‘lsa bo‘sh qator. Aks holda +998 va 9 tagacha raqam. */
export function formatUzPhone(raw: string | null | undefined): string {
  let digits = String(raw ?? '').replace(/\D/g, '');
  if (digits.startsWith('998')) digits = digits.slice(3);
  digits = digits.slice(0, 9);
  return `${PHONE_PREFIX}${digits}`;
}

export function phonePayload(raw: string | null | undefined): string {
  const formatted = formatUzPhone(raw);
  return formatted.length > PHONE_PREFIX.length ? formatted : '';
}

type MoneyProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type'> & {
  value: string;
  onChange: (digits: string) => void;
};

export function MoneyInput({ value, onChange, className, onFocus, ...rest }: MoneyProps) {
  const ref = useRef<HTMLInputElement>(null);
  const digits = moneyDigits(value);
  const shown = groupThousands(digits);

  return (
    <input
      {...rest}
      ref={ref}
      className={className ?? 'input'}
      inputMode="numeric"
      autoComplete="off"
      value={shown}
      onFocus={(e) => {
        onFocus?.(e);
      }}
      onChange={(e) => {
        const el = e.target;
        const caret = el.selectionStart ?? el.value.length;
        const digitsBefore = moneyDigits(el.value.slice(0, caret)).length;
        const next = moneyDigits(el.value);
        onChange(next);
        const formatted = groupThousands(next);
        requestAnimationFrame(() => {
          const input = ref.current;
          if (!input) return;
          let seen = 0;
          let pos = formatted.length;
          if (digitsBefore <= 0) {
            pos = 0;
          } else {
            for (let i = 0; i < formatted.length; i++) {
              if (/\d/.test(formatted[i])) seen += 1;
              if (seen >= digitsBefore) {
                pos = i + 1;
                break;
              }
            }
          }
          input.setSelectionRange(pos, pos);
        });
      }}
    />
  );
}

type PhoneProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type'> & {
  value: string | null | undefined;
  onChange: (phone: string) => void;
};

export function PhoneInput({ value, onChange, className, onFocus, onKeyDown, required, ...rest }: PhoneProps) {
  const ref = useRef<HTMLInputElement>(null);
  const shown = formatUzPhone(value);

  useEffect(() => {
    const input = ref.current;
    if (!input || !required) return;
    input.setCustomValidity(phonePayload(value) ? '' : 'Telefon raqamini to‘liq kiriting');
  }, [value, required]);

  function localDigitsBefore(raw: string, caret: number) {
    let digits = raw.slice(0, caret).replace(/\D/g, '');
    if (digits.startsWith('998')) digits = digits.slice(3);
    return digits.length;
  }

  return (
    <input
      {...rest}
      ref={ref}
      className={className ?? 'input'}
      type="tel"
      inputMode="tel"
      autoComplete="tel"
      required={required}
      value={shown}
      onFocus={(e) => {
        onFocus?.(e);
        const input = e.currentTarget;
        requestAnimationFrame(() => {
          const start = input.selectionStart ?? 0;
          if (start < PHONE_PREFIX.length) {
            input.setSelectionRange(PHONE_PREFIX.length, PHONE_PREFIX.length);
          }
        });
      }}
      onKeyDown={(e) => {
        onKeyDown?.(e);
        if (e.defaultPrevented) return;
        const input = e.currentTarget;
        const start = input.selectionStart ?? 0;
        const end = input.selectionEnd ?? 0;
        const hitsPrefix = start < PHONE_PREFIX.length || (start === PHONE_PREFIX.length && end === PHONE_PREFIX.length);
        if (e.key === 'Backspace' && start <= PHONE_PREFIX.length && end <= PHONE_PREFIX.length) {
          e.preventDefault();
        } else if (e.key === 'Delete' && start < PHONE_PREFIX.length) {
          e.preventDefault();
        } else if ((e.key === 'ArrowLeft' || e.key === 'Home') && hitsPrefix) {
          e.preventDefault();
          input.setSelectionRange(PHONE_PREFIX.length, PHONE_PREFIX.length);
        }
      }}
      onChange={(e) => {
        const el = e.target;
        const caret = el.selectionStart ?? el.value.length;
        const before = localDigitsBefore(el.value, caret);
        const nextShown = formatUzPhone(el.value);
        onChange(phonePayload(nextShown));
        requestAnimationFrame(() => {
          const input = ref.current;
          if (!input) return;
          let seen = 0;
          let pos = PHONE_PREFIX.length;
          if (before > 0) {
            for (let i = PHONE_PREFIX.length; i < nextShown.length; i++) {
              if (/\d/.test(nextShown[i])) seen += 1;
              if (seen >= before) {
                pos = i + 1;
                break;
              }
            }
            if (seen < before) pos = nextShown.length;
          }
          input.setSelectionRange(pos, pos);
        });
      }}
    />
  );
}
