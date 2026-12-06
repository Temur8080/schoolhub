'use client';

import type { ReactNode } from 'react';

export function SettingsCard({
  title,
  description,
  actions,
  children,
  className = '',
}: {
  title?: string;
  description?: string;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`settings-card ${className}`.trim()}>
      {(title || description || actions) && (
        <header className="settings-card__head">
          <div className="settings-card__titles">
            {title ? <h2 className="settings-card__title">{title}</h2> : null}
            {description ? <p className="settings-card__desc">{description}</p> : null}
          </div>
          {actions ? <div className="settings-card__actions">{actions}</div> : null}
        </header>
      )}
      <div className="settings-card__body">{children}</div>
    </section>
  );
}

export function SettingsPanel({ children }: { children: ReactNode }) {
  return <div className="settings-panel">{children}</div>;
}

export function SettingsAlert({
  type,
  children,
}: {
  type: 'error' | 'success';
  children: ReactNode;
}) {
  return (
    <div className={`settings-alert settings-alert--${type}`} role="status">
      {children}
    </div>
  );
}
