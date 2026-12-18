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
    <section className={`panel settings-card settings-card--glass ${className}`.trim()}>
      {(title || description || actions) && (
        <header className="panel__head settings-card__head">
          <div className="panel__titles settings-card__titles">
            {title ? <h2 className="panel__title settings-card__title">{title}</h2> : null}
            {description ? <p className="panel__sub settings-card__desc">{description}</p> : null}
          </div>
          {actions ? <div className="panel__actions settings-card__actions">{actions}</div> : null}
        </header>
      )}
      <div className="panel__body settings-card__body">{children}</div>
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
