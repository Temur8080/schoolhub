'use client';

import { FormEvent, ReactNode, useMemo, useState } from 'react';
import { Modal, FormRow } from '@/components/ui/Modal';
import {
  ORG_PERMISSIONS,
  PERMISSION_LABELS,
  STAFF_ROLE_OPTIONS,
  ROLE_LABELS,
  Permission,
} from '@/lib/permissions';
import { ROLE_DEFAULT_PERMISSIONS } from '@avtomaktab/shared';
import type { UserRole } from '@avtomaktab/shared';
import { PhoneInput } from '@/components/ui/FormattedInputs';
import { normalizePosition } from '@/lib/format-text';

export type StaffFormMode = 'create' | 'edit';

export type StaffFormValues = {
  firstName: string;
  lastName: string;
  middleName: string;
  phone: string;
  login: string;
  password: string;
  role: string;
  position: string;
  permissions: Permission[];
  isActive: boolean;
  isAccessLocked: boolean;
  authAllowFingerprint: boolean;
  branchId: string;
};

type BranchOption = { id: string; name: string };

type StaffMeta = {
  login?: string;
  appPasswordPlain?: string | null;
};

function IconEye({ off }: { off?: boolean }) {
  if (off) {
    return (
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden>
        <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94" />
        <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19" />
        <line x1="1" y1="1" x2="23" y2="23" />
      </svg>
    );
  }
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden>
      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8Z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="staff-form-section">
      <h3 className="staff-form-section__title">{title}</h3>
      <div className="staff-form-section__body">{children}</div>
    </section>
  );
}

export function StaffFormModal({
  mode,
  form,
  onChange,
  onClose,
  onSubmit,
  loading,
  error,
  branches,
  showBranch,
  positionHints,
  canAssignPermission,
  staffMeta,
}: {
  mode: StaffFormMode;
  form: StaffFormValues;
  onChange: (next: StaffFormValues) => void;
  onClose: () => void;
  onSubmit: (e: FormEvent) => void;
  loading: boolean;
  error: string;
  branches: BranchOption[];
  showBranch: boolean;
  positionHints?: string[];
  canAssignPermission: (p: Permission) => boolean;
  staffMeta?: StaffMeta;
}) {
  const isEdit = mode === 'edit';
  const formId = isEdit ? 'edit-staff-form' : 'add-staff-form';
  const [showPass, setShowPass] = useState(false);
  const [showCurrentPass, setShowCurrentPass] = useState(false);

  const assignable = useMemo(
    () => ORG_PERMISSIONS.filter(canAssignPermission),
    [canAssignPermission],
  );

  const hints = useMemo(() => {
    const set = new Set<string>();
    for (const h of positionHints ?? []) {
      const v = normalizePosition(String(h));
      if (v) set.add(v);
    }
    for (const r of STAFF_ROLE_OPTIONS) set.add(r.label);
    return [...set];
  }, [positionHints]);

  function setRole(role: string) {
    const defaults = ROLE_DEFAULT_PERMISSIONS[role as UserRole] ?? [];
    onChange({
      ...form,
      role,
      position: form.position.trim()
        ? form.position
        : (ROLE_LABELS[role as keyof typeof ROLE_LABELS] ?? role),
      permissions: defaults.filter((p) => canAssignPermission(p)),
    });
  }

  function togglePerm(p: Permission) {
    const next = form.permissions.includes(p)
      ? form.permissions.filter((x) => x !== p)
      : [...form.permissions, p];
    onChange({ ...form, permissions: next });
  }

  return (
    <Modal
      title={isEdit ? 'Xodimni tahrirlash' : 'Yangi xodim'}
      size="md"
      maxWidth={520}
      closeDisabled={loading}
      onClose={() => {
        if (!loading) onClose();
      }}
      footer={(
        <div className="staff-form-footer">
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={loading}>
            Bekor qilish
          </button>
          <button className="btn btn-primary" type="submit" form={formId} disabled={loading}>
            {loading ? 'Saqlanmoqda...' : isEdit ? 'Saqlash' : 'Qo‘shish'}
          </button>
        </div>
      )}
    >
      <form id={formId} className="staff-form" onSubmit={onSubmit}>
        {error ? <div className="alert alert-error">{error}</div> : null}

        <Section title="Shaxs">
          <FormRow>
            <div>
              <label className="field-label" htmlFor={`${formId}-first`}>Ism <span className="req">*</span></label>
              <input
                id={`${formId}-first`}
                className="input"
                value={form.firstName}
                onChange={(e) => onChange({ ...form, firstName: e.target.value })}
                required
                disabled={loading}
                autoComplete="given-name"
              />
            </div>
            <div>
              <label className="field-label" htmlFor={`${formId}-last`}>Familiya <span className="req">*</span></label>
              <input
                id={`${formId}-last`}
                className="input"
                value={form.lastName}
                onChange={(e) => onChange({ ...form, lastName: e.target.value })}
                required
                disabled={loading}
                autoComplete="family-name"
              />
            </div>
          </FormRow>
          {isEdit ? (
            <FormRow>
              <div>
                <label className="field-label" htmlFor={`${formId}-middle`}>Otasining ismi</label>
                <input
                  id={`${formId}-middle`}
                  className="input"
                  value={form.middleName}
                  onChange={(e) => onChange({ ...form, middleName: e.target.value })}
                  disabled={loading}
                />
              </div>
              <div>
                <label className="field-label" htmlFor={`${formId}-phone`}>Telefon <span className="req">*</span></label>
                <PhoneInput
                  id={`${formId}-phone`}
                  value={form.phone}
                  onChange={(phone) => onChange({ ...form, phone })}
                  required
                  disabled={loading}
                />
              </div>
            </FormRow>
          ) : (
            <div>
              <label className="field-label" htmlFor={`${formId}-phone`}>Telefon</label>
              <PhoneInput
                id={`${formId}-phone`}
                value={form.phone}
                onChange={(phone) => onChange({ ...form, phone })}
                disabled={loading}
              />
            </div>
          )}
        </Section>

        <Section title="Kirish">
          {isEdit ? (
            <>
              <div>
                <label className="field-label">Login</label>
                <input className="input" value={staffMeta?.login ?? '—'} readOnly disabled />
              </div>
              <div>
                <label className="field-label" htmlFor={`${formId}-current-pass`}>Joriy parol</label>
                <div className="staff-form-pass">
                  <input
                    id={`${formId}-current-pass`}
                    className="input"
                    type={showCurrentPass ? 'text' : 'password'}
                    value={staffMeta?.appPasswordPlain || ''}
                    placeholder="Ko‘rsatilmagan"
                    readOnly
                    disabled
                  />
                  <button
                    type="button"
                    className="staff-form-pass__btn"
                    aria-label={showCurrentPass ? 'Yashirish' : 'Ko‘rsatish'}
                    disabled={!staffMeta?.appPasswordPlain}
                    onClick={() => setShowCurrentPass((v) => !v)}
                  >
                    <IconEye off={showCurrentPass} />
                  </button>
                </div>
              </div>
              <div>
                <label className="field-label" htmlFor={`${formId}-pass`}>Yangi parol</label>
                <div className="staff-form-pass">
                  <input
                    id={`${formId}-pass`}
                    className="input"
                    type={showPass ? 'text' : 'password'}
                    value={form.password}
                    onChange={(e) => onChange({ ...form, password: e.target.value })}
                    disabled={loading}
                    placeholder="Bo‘sh = o‘zgarmaydi"
                    autoComplete="new-password"
                  />
                  <button
                    type="button"
                    className="staff-form-pass__btn"
                    aria-label={showPass ? 'Yashirish' : 'Ko‘rsatish'}
                    onClick={() => setShowPass((v) => !v)}
                  >
                    <IconEye off={showPass} />
                  </button>
                </div>
              </div>
            </>
          ) : (
            <FormRow>
              <div>
                <label className="field-label" htmlFor={`${formId}-login`}>Login <span className="req">*</span></label>
                <input
                  id={`${formId}-login`}
                  className="input"
                  value={form.login}
                  onChange={(e) => onChange({ ...form, login: e.target.value })}
                  required
                  disabled={loading}
                  autoComplete="username"
                />
              </div>
              <div>
                <label className="field-label" htmlFor={`${formId}-pass`}>Parol <span className="req">*</span></label>
                <div className="staff-form-pass">
                  <input
                    id={`${formId}-pass`}
                    className="input"
                    type={showPass ? 'text' : 'password'}
                    value={form.password}
                    onChange={(e) => onChange({ ...form, password: e.target.value })}
                    required
                    minLength={6}
                    disabled={loading}
                    placeholder="Min. 6"
                    autoComplete="new-password"
                  />
                  <button
                    type="button"
                    className="staff-form-pass__btn"
                    aria-label={showPass ? 'Yashirish' : 'Ko‘rsatish'}
                    onClick={() => setShowPass((v) => !v)}
                  >
                    <IconEye off={showPass} />
                  </button>
                </div>
              </div>
            </FormRow>
          )}
        </Section>

        <Section title="Lavozim">
          <datalist id={`${formId}-positions`}>
            {hints.map((h) => (
              <option key={h} value={h} />
            ))}
          </datalist>
          <FormRow>
            <div>
              <label className="field-label" htmlFor={`${formId}-role`}>Rol</label>
              <select
                id={`${formId}-role`}
                className="select"
                value={form.role}
                onChange={(e) => setRole(e.target.value)}
                disabled={loading}
              >
                {STAFF_ROLE_OPTIONS.map((r) => (
                  <option key={r.value} value={r.value}>{r.label}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="field-label" htmlFor={`${formId}-position`}>
                Lavozim{isEdit ? null : <span className="req">*</span>}
              </label>
              <input
                id={`${formId}-position`}
                className="input"
                list={`${formId}-positions`}
                value={form.position}
                onChange={(e) => onChange({ ...form, position: e.target.value })}
                onBlur={() => {
                  const normalized = normalizePosition(form.position);
                  if (normalized !== form.position) onChange({ ...form, position: normalized });
                }}
                required={!isEdit}
                disabled={loading}
                placeholder="Masalan: Instructor"
              />
            </div>
          </FormRow>
          {showBranch ? (
            <div>
              <label className="field-label" htmlFor={`${formId}-branch`}>Filial</label>
              <select
                id={`${formId}-branch`}
                className="select"
                value={form.branchId}
                onChange={(e) => onChange({ ...form, branchId: e.target.value })}
                disabled={loading}
              >
                <option value="">Tanlanmagan</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>{b.name}</option>
                ))}
              </select>
            </div>
          ) : null}
        </Section>

        {isEdit ? (
          <Section title="Holat">
            <div className="staff-form-checks">
              <label className="staff-form-check">
                <input
                  type="checkbox"
                  checked={form.isActive}
                  onChange={(e) => onChange({ ...form, isActive: e.target.checked })}
                  disabled={loading}
                />
                Faol
              </label>
              <label className="staff-form-check">
                <input
                  type="checkbox"
                  checked={form.isAccessLocked}
                  onChange={(e) => onChange({ ...form, isAccessLocked: e.target.checked })}
                  disabled={loading}
                />
                Bloklangan
              </label>
              <label className="staff-form-check">
                <input
                  type="checkbox"
                  checked={form.authAllowFingerprint}
                  onChange={(e) => onChange({ ...form, authAllowFingerprint: e.target.checked })}
                  disabled={loading}
                />
                Barmoq izi (keldi/ketdi)
              </label>
            </div>
          </Section>
        ) : null}

        <Section title="Huquqlar">
          <div className="staff-form-perms-head">
            <button
              type="button"
              className="staff-form-link"
              disabled={loading}
              onClick={() => {
                const defaults = ROLE_DEFAULT_PERMISSIONS[form.role as UserRole] ?? [];
                onChange({
                  ...form,
                  permissions: defaults.filter((p) => canAssignPermission(p)),
                });
              }}
            >
              Rol standarti
            </button>
            <span className="staff-form-perms-count">{form.permissions.length} ta</span>
          </div>
          <div className="staff-form-perms">
            {assignable.map((p) => (
              <label key={p} className="staff-form-check">
                <input
                  type="checkbox"
                  checked={form.permissions.includes(p)}
                  onChange={() => togglePerm(p)}
                  disabled={loading}
                />
                {PERMISSION_LABELS[p]}
              </label>
            ))}
          </div>
        </Section>
      </form>
    </Modal>
  );
}
