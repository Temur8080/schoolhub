'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';
import {
  addLicenseCategory,
  ensureLicenseCategoriesLoaded,
  getLicenseCategoriesSnapshot,
  getLicenseCategoryPricesSnapshot,
  removeLicenseCategory,
  setLicenseCategoryPrice,
  subscribeLicenseCategories,
} from '@/lib/license-categories';
import { IconPlus } from '@/components/ui/ToolbarIcons';
import { MoneyInput } from '@/components/ui/FormattedInputs';
import { SettingsAlert, SettingsCard, SettingsPanel } from '@/components/settings/SettingsCard';

export function OrgLicenseCategoriesPanel({ orgId }: { orgId: string }) {
  const categories = useSyncExternalStore(
    subscribeLicenseCategories,
    getLicenseCategoriesSnapshot,
    getLicenseCategoriesSnapshot,
  );
  const prices = useSyncExternalStore(
    subscribeLicenseCategories,
    getLicenseCategoryPricesSnapshot,
    getLicenseCategoryPricesSnapshot,
  );
  const [newCategory, setNewCategory] = useState('');
  const [draftPrices, setDraftPrices] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [ok, setOk] = useState('');

  useEffect(() => {
    void ensureLicenseCategoriesLoaded(orgId).finally(() => setLoading(false));
  }, [orgId]);

  useEffect(() => {
    const next: Record<string, string> = {};
    for (const c of categories) {
      next[c] = prices[c] != null ? String(prices[c]) : '';
    }
    setDraftPrices(next);
  }, [categories, prices]);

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

  async function savePrice(category: string) {
    setSaving(true);
    setError('');
    setOk('');
    try {
      const raw = (draftPrices[category] ?? '').replace(/\s/g, '');
      const price = raw === '' ? null : Number(raw);
      if (price != null && (!Number.isFinite(price) || price < 0)) {
        throw new Error('Narx noto‘g‘ri');
      }
      await setLicenseCategoryPrice(orgId, category, price);
      setOk(`«${category}» narxi saqlandi`);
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
        title="Toifalar va narxlar"
        description="Haydovchilik toifalari va har bir toifa uchun kurs narxi. O‘quvchi qo‘shishda toifa tanlanganda narx avtomatik to‘ldiriladi."
      >
        {loading ? (
          <p className="settings-loading">Yuklanmoqda...</p>
        ) : (
          <>
            <div className="settings-cat-price-list">
              {categories.map((c) => (
                <div key={c} className="settings-cat-price-row">
                  <span className="settings-chip is-custom">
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
                  <MoneyInput
                    aria-label={`${c} narxi`}
                    placeholder="Kurs narxi (so‘m)"
                    value={draftPrices[c] ?? ''}
                    onChange={(v) => setDraftPrices((prev) => ({ ...prev, [c]: v }))}
                  />
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={saving}
                    onClick={() => void savePrice(c)}
                  >
                    Saqlash
                  </button>
                </div>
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
