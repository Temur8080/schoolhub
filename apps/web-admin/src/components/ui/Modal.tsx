'use client';
import { ReactNode } from 'react';
export function Modal({ title, onClose, children, maxWidth = 440, }: {
    title: string;
    onClose: () => void;
    children: ReactNode;
    maxWidth?: number;
}) {
    return (<div className="modal-overlay" onClick={onClose} role="presentation">
      <div className="modal-panel" style={{ maxWidth }} onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label={title}>
        <div className="modal-header">
          <h2 style={{ margin: 0, fontSize: 18, fontWeight: 700 }}>{title}</h2>
          <button type="button" className="btn btn-secondary" onClick={onClose} aria-label="Yopish">
            ✕
          </button>
        </div>
        <div className="modal-body">
          {children}
        </div>
      </div>
    </div>);
}
