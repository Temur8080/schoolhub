'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { api, getUser } from '@/lib/api';
import { useBranchContext } from '@/lib/branch-context';
import { SettingsAlert, SettingsCard, SettingsPanel } from '@/components/settings/SettingsCard';
import { MoneyInput } from '@/components/ui/FormattedInputs';
import { formatPersonDisplay } from '@/lib/format-text';

type CalcMode = 'workdays' | 'fixed';
type AttendanceMode = 'first_last' | 'all_segments';
type HourlyBasis = 'actual' | 'schedule' | 'schedule_window';

type SalaryCalcConfig = {
  weekMode: CalcMode;
  weekFixed: number;
  monthMode: CalcMode;
  monthFixed: number;
  attendanceMode: AttendanceMode;
  hourlyPayBasis: HourlyBasis;
};

type SalaryPolicy = {
  enabled: boolean;
  lateGraceMinutes: number;
  latePerMinute: number;
  maxDailyFine: number;
  bonusPerMinute: number;
  bonusGraceMinutes: number;
};

type EmpOverride = Omit<SalaryPolicy, 'enabled'>;

type StaffOption = {
  id: string;
  firstName: string;
  lastName: string;
  branchId?: string | null;
};

const ALL_BRANCHES = '';

const DEFAULT_CALC: SalaryCalcConfig = {
  weekMode: 'workdays',
  weekFixed: 5,
  monthMode: 'workdays',
  monthFixed: 30,
  attendanceMode: 'first_last',
  hourlyPayBasis: 'actual',
};

const DEFAULT_POLICY: SalaryPolicy = {
  enabled: true,
  lateGraceMinutes: 5,
  latePerMinute: 0,
  maxDailyFine: 0,
  bonusPerMinute: 0,
  bonusGraceMinutes: 0,
};

function asInt(v: string | number, fallback = 0) {
  const n = Math.trunc(Number(v));
  return Number.isFinite(n) ? Math.max(0, n) : fallback;
}

function pad2(n: number) {
  return String(n).padStart(2, '0');
}

function previewInOffset(offsetHours: number) {
  const now = new Date();
  const utc = now.getTime() + now.getTimezoneOffset() * 60_000;
  const local = new Date(utc + offsetHours * 3_600_000);
  return {
    date: `${local.getFullYear()}.${pad2(local.getMonth() + 1)}.${pad2(local.getDate())}`,
    time: `${pad2(local.getHours())}:${pad2(local.getMinutes())}`,
  };
}

export function OrgPayrollDefaultsPanel({ orgId }: { orgId: string }) {
  const { branches } = useBranchContext();
  const user = getUser();
  const [branchId, setBranchId] = useState(ALL_BRANCHES);
  const [calc, setCalc] = useState<SalaryCalcConfig>(DEFAULT_CALC);
  const [defaultConfig, setDefaultConfig] = useState<SalaryCalcConfig>(DEFAULT_CALC);
  const [configsByBranch, setConfigsByBranch] = useState<Record<string, SalaryCalcConfig>>({});
  const [policy, setPolicy] = useState<SalaryPolicy>(DEFAULT_POLICY);
  const [overrides, setOverrides] = useState<Record<string, EmpOverride>>({});
  const [tzOffset, setTzOffset] = useState(5);
  const [staff, setStaff] = useState<StaffOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [ok, setOk] = useState('');

  const preview = useMemo(() => previewInOffset(tzOffset), [tzOffset]);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [settings, staffList] = await Promise.all([
        api<{
          salaryCalcDefaultConfig: SalaryCalcConfig;
          salaryCalcConfigsByBranch: Record<string, SalaryCalcConfig>;
          salaryPolicy: SalaryPolicy;
          salaryPolicyEmployeeOverrides: Record<string, EmpOverride>;
          terminalTimezoneOffsetHours: number;
        }>(`/organizations/${orgId}/settings`),
        api<StaffOption[]>(`/organizations/${orgId}/staff`),
      ]);
      setDefaultConfig(settings.salaryCalcDefaultConfig ?? DEFAULT_CALC);
      setConfigsByBranch(settings.salaryCalcConfigsByBranch ?? {});
      setPolicy(settings.salaryPolicy ?? DEFAULT_POLICY);
      setOverrides(settings.salaryPolicyEmployeeOverrides ?? {});
      setTzOffset(settings.terminalTimezoneOffsetHours ?? 5);
      setStaff(staffList ?? []);
      setBranchId(ALL_BRANCHES);
      setCalc(settings.salaryCalcDefaultConfig ?? DEFAULT_CALC);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Yuklash xatosi');
    } finally {
      setLoading(false);
    }
  }, [orgId]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!ok) return;
    const t = window.setTimeout(() => setOk(''), 3500);
    return () => window.clearTimeout(t);
  }, [ok]);

  useEffect(() => {
    if (branchId === ALL_BRANCHES) {
      setCalc(defaultConfig);
    } else {
      setCalc(configsByBranch[branchId] ?? defaultConfig);
    }
  }, [branchId, defaultConfig, configsByBranch]);

  function addOverride() {
    const first = staff[0];
    if (!first) return;
    if (overrides[first.id]) return;
    setOverrides((prev) => ({
      ...prev,
      [first.id]: {
        lateGraceMinutes: policy.lateGraceMinutes,
        latePerMinute: policy.latePerMinute,
        maxDailyFine: policy.maxDailyFine,
        bonusPerMinute: policy.bonusPerMinute,
        bonusGraceMinutes: policy.bonusGraceMinutes,
      },
    }));
  }

  function changeOverrideStaff(oldId: string, nextId: string) {
    if (oldId === nextId) return;
    setOverrides((prev) => {
      const copy = { ...prev };
      const cur = copy[oldId] || {
        lateGraceMinutes: policy.lateGraceMinutes,
        latePerMinute: policy.latePerMinute,
        maxDailyFine: policy.maxDailyFine,
        bonusPerMinute: policy.bonusPerMinute,
        bonusGraceMinutes: policy.bonusGraceMinutes,
      };
      delete copy[oldId];
      copy[nextId] = cur;
      return copy;
    });
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError('');
    setOk('');
    try {
      await api(`/organizations/${orgId}/settings`, {
        method: 'PATCH',
        body: JSON.stringify({
          salaryCalcBranchId: branchId || undefined,
          salaryCalcConfig: {
            weekMode: calc.weekMode,
            weekFixed: asInt(calc.weekFixed, 5),
            monthMode: calc.monthMode,
            monthFixed: asInt(calc.monthFixed, 30),
            attendanceMode: calc.attendanceMode,
            hourlyPayBasis: calc.hourlyPayBasis,
          },
          salaryPolicy: {
            enabled: policy.enabled,
            lateGraceMinutes: asInt(policy.lateGraceMinutes, 5),
            latePerMinute: asInt(policy.latePerMinute, 0),
            maxDailyFine: asInt(policy.maxDailyFine, 0),
            bonusPerMinute: asInt(policy.bonusPerMinute, 0),
            bonusGraceMinutes: asInt(policy.bonusGraceMinutes, 0),
          },
          salaryPolicyEmployeeOverrides: overrides,
          terminalTimezoneOffsetHours: tzOffset,
        }),
      });
      setOk('Ish haqqi hisoblash sozlamalari saqlandi');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Saqlash xatosi');
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return <p className="settings-loading">Yuklanmoqda...</p>;
  }

  const overrideEntries = Object.entries(overrides);

  return (
    <SettingsPanel>
      {error ? <SettingsAlert type="error">{error}</SettingsAlert> : null}
      {ok ? <SettingsAlert type="success">{ok}</SettingsAlert> : null}

      <form onSubmit={save} className="salary-calc-form">
        <SettingsCard
          title="Hisoblash qoidalari"
          description="Filial, hafta/oy va davomat asosida ish haqqi hisobi"
        >
          <div className="salary-calc-triple">
            <label className="salary-calc-field">
              <span className="salary-calc-cap">Filial</span>
              <span className="salary-calc-sub">Alohida tanlangan</span>
              <select
                className="select"
                value={branchId}
                onChange={(e) => setBranchId(e.target.value)}
              >
                <option value={ALL_BRANCHES}>Barcha filiallar</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>{b.name}</option>
                ))}
              </select>
            </label>

            <div className="salary-calc-field">
              <span className="salary-calc-cap">Hafta</span>
              <span className="salary-calc-sub">Hisoblash turi</span>
              <div className="salary-calc-inline">
                <select
                  className="select"
                  value={calc.weekMode}
                  onChange={(e) =>
                    setCalc((p) => ({ ...p, weekMode: e.target.value as CalcMode }))
                  }
                >
                  <option value="workdays">Jadval bo‘yicha ish kunlari</option>
                  <option value="fixed">Belgilangan kunlar</option>
                </select>
                {calc.weekMode === 'fixed' ? (
                  <input
                    className="input salary-calc-num"
                    type="number"
                    min={1}
                    max={7}
                    value={calc.weekFixed}
                    onChange={(e) =>
                      setCalc((p) => ({ ...p, weekFixed: asInt(e.target.value, 5) }))
                    }
                    aria-label="Hafta kunlari"
                  />
                ) : null}
              </div>
            </div>

            <div className="salary-calc-field">
              <span className="salary-calc-cap">Oy</span>
              <span className="salary-calc-sub">Hisoblash turi</span>
              <div className="salary-calc-inline">
                <select
                  className="select"
                  value={calc.monthMode}
                  onChange={(e) =>
                    setCalc((p) => ({ ...p, monthMode: e.target.value as CalcMode }))
                  }
                >
                  <option value="workdays">Jadval bo‘yicha ish kunlari</option>
                  <option value="fixed">Belgilangan kunlar</option>
                </select>
                {calc.monthMode === 'fixed' ? (
                  <input
                    className="input salary-calc-num"
                    type="number"
                    min={1}
                    max={31}
                    value={calc.monthFixed}
                    onChange={(e) =>
                      setCalc((p) => ({ ...p, monthFixed: asInt(e.target.value, 30) }))
                    }
                    aria-label="Oy kunlari"
                  />
                ) : null}
              </div>
            </div>
          </div>

          <div className="salary-calc-dual" style={{ marginTop: 14 }}>
            <label className="salary-calc-field">
              <span className="salary-calc-cap">Davomat algoritmi</span>
              <select
                className="select"
                value={calc.attendanceMode}
                onChange={(e) =>
                  setCalc((p) => ({
                    ...p,
                    attendanceMode: e.target.value as AttendanceMode,
                  }))
                }
              >
                <option value="first_last">Birinchi–oxirgi</option>
                <option value="all_segments">Barcha segmentlar</option>
              </select>
            </label>
            <label className="salary-calc-field">
              <span className="salary-calc-cap">Soatlik stavka</span>
              <select
                className="select"
                value={calc.hourlyPayBasis}
                onChange={(e) =>
                  setCalc((p) => ({
                    ...p,
                    hourlyPayBasis: e.target.value as HourlyBasis,
                  }))
                }
              >
                <option value="actual">Fakt vaqt</option>
                <option value="schedule">Jadval vaqti</option>
                <option value="schedule_window">Jadval ichidagi fakt vaqt</option>
              </select>
            </label>
          </div>
        </SettingsCard>

        <SettingsCard
          title="Terminal event vaqti"
          description="Qurilmadan kelgan vaqtni offset bo‘yicha yozish"
        >
          <div className="salary-calc-tz-row">
            <label className="salary-calc-tz-label" htmlFor="terminal-tz">
              Vaqt zonasi (UTC offset)
            </label>
            <select
              id="terminal-tz"
              className="select salary-calc-tz-select"
              value={tzOffset}
              onChange={(e) => setTzOffset(Number(e.target.value))}
            >
              {Array.from({ length: 27 }, (_, i) => i - 12).map((h) => (
                <option key={h} value={h}>
                  UTC{h >= 0 ? `+${h}` : h}
                </option>
              ))}
            </select>
            <div className="salary-calc-tz-preview" aria-live="polite">
              <span>{preview.date}</span>
              <span className="salary-calc-tz-sep">|</span>
              <span>{preview.time}</span>
            </div>
          </div>
          <p className="salary-calc-hint">
            Terminaldan kelgan event vaqti shu offsetga moslab yoziladi. Masalan, qurilma +8
            bo‘lsa ham siz +5 tanlasangiz hisob-kitob +5 bo‘yicha ketadi.
          </p>
        </SettingsCard>

        <SettingsCard
          title="Jarima / bonus siyosati"
          description="Kechikish jarimasi va overtime bonus qoidalari"
          actions={
            <div className="salary-calc-seg">
              <button
                type="button"
                className={`salary-calc-seg__btn${policy.enabled ? ' is-active' : ''}`}
                onClick={() => setPolicy((p) => ({ ...p, enabled: true }))}
              >
                Yoqilgan
              </button>
              <button
                type="button"
                className={`salary-calc-seg__btn${!policy.enabled ? ' is-active' : ''}`}
                onClick={() => setPolicy((p) => ({ ...p, enabled: false }))}
              >
                O‘chirilgan
              </button>
            </div>
          }
        >
          <div className="salary-calc-policy-grid">
            {(
              [
                ['lateGraceMinutes', 'Kechikish (daqiqa)'],
                ['latePerMinute', 'Jarima / min (so‘m)'],
                ['maxDailyFine', 'Maksimal (so‘m/kun)'],
                ['bonusPerMinute', 'Bonus / min (so‘m)'],
                ['bonusGraceMinutes', 'Bonus uchun chegara (min)'],
              ] as const
            ).map(([key, label]) => {
              const isMoney = key === 'latePerMinute' || key === 'maxDailyFine' || key === 'bonusPerMinute';
              return (
              <label key={key} className="salary-calc-field">
                <span className="salary-calc-sub">{label}</span>
                {isMoney ? (
                  <MoneyInput
                    disabled={!policy.enabled}
                    value={String(policy[key] || '')}
                    onChange={(digits) =>
                      setPolicy((p) => ({ ...p, [key]: Number(digits) || 0 }))
                    }
                  />
                ) : (
                  <input
                    className="input"
                    type="number"
                    min={0}
                    disabled={!policy.enabled}
                    value={policy[key]}
                    onChange={(e) =>
                      setPolicy((p) => ({ ...p, [key]: asInt(e.target.value, 0) }))
                    }
                  />
                )}
              </label>
              );
            })}
          </div>

          <div className="salary-calc-override-head">
            <div>
              <strong>Xodimga alohida normativ</strong>
              <p className="salary-calc-hint" style={{ margin: '4px 0 0' }}>
                Tanlangan xodim uchun siyosatni alohida belgilash
              </p>
            </div>
            <button
              type="button"
              className="salary-calc-add-btn"
              onClick={addOverride}
              disabled={!staff.length}
              title="Qo‘shish"
              aria-label="Qo‘shish"
            >
              +
            </button>
          </div>
          <div className="salary-calc-override-list">
            {overrideEntries.length === 0 ? (
              <p className="settings-empty">Hali alohida normativ yo‘q</p>
            ) : (
              overrideEntries.map(([empId, item]) => (
                <div key={empId} className="salary-calc-override-row">
                  <select
                    className="select"
                    value={empId}
                    onChange={(e) => changeOverrideStaff(empId, e.target.value)}
                  >
                    {staff.map((s) => (
                      <option key={s.id} value={s.id}>
                        {formatPersonDisplay(s)}
                      </option>
                    ))}
                  </select>
                  {(
                    [
                      ['lateGraceMinutes', 'Kechikish'],
                      ['latePerMinute', 'Jarima / min'],
                      ['maxDailyFine', 'Maksimal'],
                      ['bonusPerMinute', 'Bonus / min'],
                      ['bonusGraceMinutes', 'Bonus chegara'],
                    ] as const
                  ).map(([key, ph]) => {
                    const isMoney = key === 'latePerMinute' || key === 'maxDailyFine' || key === 'bonusPerMinute';
                    return isMoney ? (
                      <MoneyInput
                        key={key}
                        placeholder={ph}
                        title={ph}
                        value={item[key] == null ? '' : String(item[key])}
                        onChange={(digits) =>
                          setOverrides((prev) => ({
                            ...prev,
                            [empId]: {
                              ...prev[empId],
                              [key]: Number(digits) || 0,
                            },
                          }))
                        }
                      />
                    ) : (
                    <input
                      key={key}
                      className="input"
                      type="number"
                      min={0}
                      placeholder={ph}
                      title={ph}
                      value={item[key] ?? ''}
                      onChange={(e) =>
                        setOverrides((prev) => ({
                          ...prev,
                          [empId]: {
                            ...prev[empId],
                            [key]: asInt(e.target.value, 0),
                          },
                        }))
                      }
                    />
                    );
                  })}
                  <button
                    type="button"
                    className="salary-calc-del-btn"
                    title="O‘chirish"
                    aria-label="O‘chirish"
                    onClick={() =>
                      setOverrides((prev) => {
                        const next = { ...prev };
                        delete next[empId];
                        return next;
                      })
                    }
                  >
                    ×
                  </button>
                </div>
              ))
            )}
          </div>
        </SettingsCard>

        <div className="salary-calc-actions">
          <button type="submit" className="btn btn-primary" disabled={saving || !user}>
            {saving ? 'Saqlanmoqda...' : 'Saqlash'}
          </button>
        </div>
      </form>
    </SettingsPanel>
  );
}
