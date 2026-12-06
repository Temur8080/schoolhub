'use client';

import { FormEvent, ReactNode, useEffect, useMemo, useState } from 'react';
import { api } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import { Modal, FormRow } from '@/components/ui/Modal';
import {
  ORG_PERMISSIONS,
  PERMISSION_LABELS,
  STAFF_ROLE_OPTIONS,
  ROLE_LABELS,
  Permission,
} from '@/lib/permissions';
import { ROLE_DEFAULT_PERMISSIONS } from '@schoolhub/shared';
import type { UserRole } from '@schoolhub/shared';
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
  lockedPermissions = [],
  isTopEditor = false,
  historyUrl,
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
  /** Tashkilot uchun platforma o'chirgan huquqlar — belgilab bo'lmaydi */
  lockedPermissions?: string[];
  /** Direktor / platforma: barcha rollar va huquqlarni bera oladi */
  isTopEditor?: boolean;
  /** Tahrirlashda: huquq o'zgarishlari tarixi */
  historyUrl?: string;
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

  const roleDefaults = ROLE_DEFAULT_PERMISSIONS[form.role as UserRole] ?? [];
  const activeCount = form.permissions.filter((p) => !lockedPermissions.includes(p)).length;
  const removedDefaults = roleDefaults.filter((p) => !form.permissions.includes(p) && !lockedPermissions.includes(p));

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
                {STAFF_ROLE_OPTIONS.filter((r) => isTopEditor || r.value !== 'MODERATOR' || r.value === form.role).map((r) => (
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
                placeholder="Masalan: Matematika o‘qituvchisi"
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
                // Bera olmaydigan huquqlar o'zgarishsiz qoladi (server ham ularni saqlaydi)
                const keep = form.permissions.filter((p) => !canAssignPermission(p));
                onChange({
                  ...form,
                  permissions: Array.from(new Set([...keep, ...defaults.filter((p) => canAssignPermission(p))])),
                });
              }}
            >
              Rol standartiga qaytarish
            </button>
            <span className="staff-form-perms-count">{activeCount} ta huquq</span>
          </div>
          <p className="perm-help">
            Belgi olib tashlansa, huquq haqiqatan olib qo‘yiladi — rol standartidagi huquq ham.
            <span className="perm-legend"><span className="perm-tag perm-tag--std">standart</span> — «{ROLE_LABELS[form.role as keyof typeof ROLE_LABELS] ?? form.role}» rolida odatda bor</span>
          </p>
          <div className="staff-form-perms perm-grid">
            {ORG_PERMISSIONS.map((p) => {
              const locked = lockedPermissions.includes(p);
              const allowed = canAssignPermission(p);
              const isDefault = roleDefaults.includes(p);
              const checked = form.permissions.includes(p) && !locked;
              const reason = locked
                ? 'Tashkilotingiz uchun platforma tomonidan o‘chirilgan'
                : !allowed
                  ? (p === Permission.STAFF_MANAGE ? 'Bu huquqni faqat direktor beradi' : 'Sizda bu huquq yo‘q — bera olmaysiz')
                  : undefined;
              return (
                <label
                  key={p}
                  className={`staff-form-check perm-item${checked ? ' is-on' : ''}${locked || !allowed ? ' is-disabled' : ''}`}
                  title={reason}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => togglePerm(p)}
                    disabled={loading || locked || !allowed}
                  />
                  <span className="perm-item__label">{PERMISSION_LABELS[p]}</span>
                  {isDefault && !locked ? <span className="perm-tag perm-tag--std">standart</span> : null}
                  {locked ? <span className="perm-tag perm-tag--locked">o‘chirilgan</span> : null}
                  {!locked && !allowed ? <span className="perm-tag perm-tag--lock" aria-hidden>🔒</span> : null}
                </label>
              );
            })}
          </div>
          {removedDefaults.length > 0 ? (
            <p className="perm-warn">
              Rol standartidan olib qo‘yilgan: {removedDefaults.map((p) => PERMISSION_LABELS[p]).join(', ')}
            </p>
          ) : null}
        </Section>

        {historyUrl ? <PermissionHistory url={historyUrl} /> : null}
      </form>
    </Modal>
  );
}

const AUDIT_LABELS: Record<string, string> = {
  STAFF_CREATED: 'Xodim yaratildi',
  PERMISSIONS_CHANGED: 'Rol / huquqlar o‘zgartirildi',
  ACCESS_LOCKED: 'Hisob bloklandi',
  ACCESS_UNLOCKED: 'Blok olib tashlandi',
  ACTIVATED: 'Faollashtirildi',
  DEACTIVATED: 'Nofaol qilindi',
  PASSWORD_RESET: 'Parol almashtirildi',
};

type AuditRow = {
  id: string;
  action: string;
  createdAt: string;
  actorName?: string | null;
  before?: { role?: string } | null;
  after?: { role?: string; added?: string[]; removed?: string[] } | null;
};

function PermissionHistory({ url }: { url: string }) {
  const [rows, setRows] = useState<AuditRow[] | null>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open || rows) return;
    api<AuditRow[]>(url).then(setRows).catch(() => setRows([]));
  }, [open, rows, url]);
  return (
    <section className="staff-form-section perm-history">
      <button type="button" className="perm-history__toggle" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
        O‘zgarishlar tarixi
        <span aria-hidden>{open ? '▴' : '▾'}</span>
      </button>
      {open ? (
        rows === null ? (
          <p className="cell-muted">Yuklanmoqda…</p>
        ) : rows.length === 0 ? (
          <p className="cell-muted">Hozircha yozuv yo‘q. Jurnal shu yangilanishdan keyin yozila boshlaydi.</p>
        ) : (
          <ul className="perm-history__list">
            {rows.map((r) => {
              const roleFrom = r.before?.role;
              const roleTo = r.after?.role;
              return (
                <li key={r.id}>
                  <div className="perm-history__head">
                    <strong>{AUDIT_LABELS[r.action] ?? r.action}</strong>
                    <span className="cell-muted">{formatDateTime(r.createdAt)}{r.actorName ? ` · ${r.actorName}` : ''}</span>
                  </div>
                  {roleFrom && roleTo && roleFrom !== roleTo ? (
                    <div className="perm-history__line">
                      Rol: {ROLE_LABELS[roleFrom as keyof typeof ROLE_LABELS] ?? roleFrom} → {ROLE_LABELS[roleTo as keyof typeof ROLE_LABELS] ?? roleTo}
                    </div>
                  ) : null}
                  {r.after?.added?.length ? (
                    <div className="perm-history__line perm-history__line--add">
                      + {r.after.added.map((p) => PERMISSION_LABELS[p as Permission] ?? p).join(', ')}
                    </div>
                  ) : null}
                  {r.after?.removed?.length ? (
                    <div className="perm-history__line perm-history__line--del">
                      − {r.after.removed.map((p) => PERMISSION_LABELS[p as Permission] ?? p).join(', ')}
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )
      ) : null}
    </section>
  );
}
