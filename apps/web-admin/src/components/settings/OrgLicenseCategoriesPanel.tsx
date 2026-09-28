'use client';

import { useEffect, useState } from 'react';
import {
  addLicenseCategory,
  ensureLicenseCategoriesLoaded,
  getLicenseCategoriesSnapshot,
  removeLicenseCategory,
  subscribeLicenseCategories,
} from '@/lib/license-categories';
import { IconPlus } from '@/components/ui/ToolbarIcons';
import { SettingsAlert, SettingsCard, SettingsPanel } from '@/components/settings/SettingsCard';

export function OrgLicenseCategoriesPanel({ orgId }: { orgId: string }) {
  const [categories, setCategories] = useState<string[]>(getLicenseCategoriesSnapshot());
  const [newCategory, setNewCategory] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [ok, setOk] = useState('');

  useEffect(() => {
    void ensureLicenseCategoriesLoaded(orgId).finally(() => setLoading(false));
    return subscribeLicenseCategories(() => setCategories(getLicenseCategoriesSnapshot()));
  }, [orgId]);

  useEffect(() => {
    if (!ok) return;
    const t = window.setTimeout(() => setOk(''), 3500);
    return () => window.clearTimeout(t);
  }, [ok]);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    const value = newCategory.trim();
    if (!value) return;
    setSaving(true);
    setError('');
    setOk('');
    try {
      await addLicenseCategory(orgId, value);
      setNewCategory('');
      setOk(`«${value.toUpperCase()}» qo‘shildi`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Xatolik');
    } finally {
      setSaving(false);
    }
  }

  async function remove(category: string) {
    if (categories.length <= 1) {
      setError('Kamida bitta toifa qolishi kerak');
      return;
    }
    setSaving(true);
    setError('');
    setOk('');
    try {
      await removeLicenseCategory(orgId, category);
      setOk(`«${category}» olib tashlandi`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Xatolik');
    } finally {
      setSaving(false);
    }
  }

  return (
    <SettingsPanel>
      {error ? <SettingsAlert type="error">{error}</SettingsAlert> : null}
      {ok ? <SettingsAlert type="success">{ok}</SettingsAlert> : null}

      <SettingsCard
        title="Toifalar ro‘yxati"
        description="O‘quvchilar va mashinalar uchun haydovchilik toifalari. Mobil ilovada shu ro‘yxat ko‘rsatiladi."
      >
        {loading ? (
          <p className="settings-loading">Yuklanmoqda...</p>
        ) : (
          <>
            <div className="settings-chip-list">
              {categories.map((c) => (
                <span key={c} className="settings-chip is-custom">
                  {c}
                  <button
                    type="button"
                    className="settings-chip__remove"
                    onClick={() => void remove(c)}
                    disabled={saving || categories.length <= 1}
                    title="Olib tashlash"
                    aria-label={`${c} ni olib tashlash`}
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>

            <form onSubmit={add} className="settings-inline-form" style={{ marginTop: 20 }}>
              <div style={{ flex: 1 }}>
                <label className="field-label" htmlFor="new-category">Yangi toifa</label>
                <input
                  id="new-category"
                  className="input"
                  value={newCategory}
                  onChange={(e) => setNewCategory(e.target.value.toUpperCase())}
                  placeholder="Masalan: BC"
                />
              </div>
              <button
                type="submit"
                className="btn btn-primary settings-icon-submit"
                disabled={saving || !newCategory.trim()}
                title="Qo‘shish"
                aria-label="Qo‘shish"
              >
                {saving ? '…' : <IconPlus />}
              </button>
            </form>
          </>
        )}
      </SettingsCard>
    </SettingsPanel>
  );
}
