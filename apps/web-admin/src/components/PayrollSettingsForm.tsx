'use client';

export type SalaryPeriod = 'HOUR' | 'DAY' | 'WEEK' | 'MONTH';

export type PayrollSettingsValues = {
    baseSalary: string;
    salaryPeriod: SalaryPeriod;
    latePenalty: string;
    lateGrace: string;
    maxLatePenalty: string;
    overtimeBonus: string;
    overtimeGrace: string;
    overtimeBonusEnabled: boolean;
};

export const PERIOD_OPTIONS: Array<{
    value: SalaryPeriod;
    label: string;
    hint: string;
}> = [
    { value: 'HOUR', label: 'Soat', hint: 'Haqiqiy ishlangan soat × stavka' },
    { value: 'DAY', label: 'Kun', hint: 'Har kelgan ish kuni uchun' },
    { value: 'WEEK', label: 'Hafta', hint: 'Haftalik ÷ ish kunlari (kuniga)' },
    { value: 'MONTH', label: 'Oy', hint: 'Oylik ÷ oy ish kunlari (kuniga)' },
];

export function periodUnitLabel(p: SalaryPeriod) {
    switch (p) {
        case 'HOUR':
            return 'soatiga';
        case 'DAY':
            return 'kuniga';
        case 'WEEK':
            return 'haftasiga';
        default:
            return 'oyiga';
    }
}

export function payrollSettingsFromNumbers(settings: {
    baseSalary?: number;
    salaryPeriod?: SalaryPeriod;
    latePenaltyPerMinute?: number;
    lateGraceMinutes?: number;
    maxLatePenalty?: number;
    overtimeBonusPerMinute?: number;
    overtimeGraceMinutes?: number;
    overtimeBonusEnabled?: boolean;
}): PayrollSettingsValues {
    return {
        baseSalary: String(settings.baseSalary ?? 0),
        salaryPeriod: settings.salaryPeriod ?? 'MONTH',
        latePenalty: String(settings.latePenaltyPerMinute ?? 0),
        lateGrace: String(settings.lateGraceMinutes ?? 5),
        maxLatePenalty: String(settings.maxLatePenalty ?? 0),
        overtimeBonus: String(settings.overtimeBonusPerMinute ?? 0),
        overtimeGrace: String(settings.overtimeGraceMinutes ?? 0),
        overtimeBonusEnabled: settings.overtimeBonusEnabled ?? false,
    };
}

export function payrollSettingsToPayload(values: PayrollSettingsValues) {
    return {
        baseSalary: Number(values.baseSalary) || 0,
        salaryPeriod: values.salaryPeriod,
        latePenaltyPerMinute: Number(values.latePenalty) || 0,
        lateGraceMinutes: Number(values.lateGrace) || 0,
        maxLatePenalty: Number(values.maxLatePenalty) || 0,
        overtimeBonusPerMinute: Number(values.overtimeBonus) || 0,
        overtimeGraceMinutes: Number(values.overtimeGrace) || 0,
        overtimeBonusEnabled: values.overtimeBonusEnabled,
    };
}

type PayrollSettingsFormProps = {
    values: PayrollSettingsValues;
    onChange: (next: PayrollSettingsValues) => void;
    onSubmit: (e: React.FormEvent) => void;
    saving?: boolean;
    submitLabel?: string;
    idPrefix?: string;
    showPeriodPick?: boolean;
};

export function PayrollSettingsForm({
    values,
    onChange,
    onSubmit,
    saving = false,
    submitLabel = 'Sozlamalarni saqlash',
    idPrefix = '',
    showPeriodPick = true,
}: PayrollSettingsFormProps) {
    const selectedPeriod = PERIOD_OPTIONS.find((p) => p.value === values.salaryPeriod);
    const prefix = idPrefix ? `${idPrefix}-` : '';

    return (
        <form onSubmit={onSubmit} className="payroll-settings-form">
            {showPeriodPick && (
                <div className="payroll-period-pick">
                    <span className="field-label">Ish haqqi davri</span>
                    <div className="payroll-period-options">
                        {PERIOD_OPTIONS.map((opt) => (
                            <button
                                key={opt.value}
                                type="button"
                                className={`payroll-period-option${values.salaryPeriod === opt.value ? ' is-active' : ''}`}
                                onClick={() => onChange({ ...values, salaryPeriod: opt.value })}
                            >
                                <strong>{opt.label}</strong>
                                <small>{opt.hint}</small>
                            </button>
                        ))}
                    </div>
                </div>
            )}

            <div className="payroll-settings-grid">
                <div>
                    <label className="field-label" htmlFor={`${prefix}baseSalary`}>
                        Stavka ({periodUnitLabel(values.salaryPeriod)})
                    </label>
                    <input
                        id={`${prefix}baseSalary`}
                        className="input"
                        type="number"
                        min={0}
                        step={1000}
                        value={values.baseSalary}
                        onChange={(e) => onChange({ ...values, baseSalary: e.target.value })}
                        placeholder="0"
                    />
                    <p className="payroll-field-hint">{selectedPeriod?.hint}</p>
                </div>

                <div>
                    <label className="field-label" htmlFor={`${prefix}lateGrace`}>
                        Jarimasiz limit (daqiqa)
                    </label>
                    <input
                        id={`${prefix}lateGrace`}
                        className="input"
                        type="number"
                        min={0}
                        max={180}
                        step={1}
                        value={values.lateGrace}
                        onChange={(e) => onChange({ ...values, lateGrace: e.target.value })}
                        placeholder="5"
                    />
                    <p className="payroll-field-hint">Kechikish va erta ketish uchun grace (masalan 5)</p>
                </div>

                <div>
                    <label className="field-label" htmlFor={`${prefix}latePenalty`}>
                        Jarima (1 daqiqa)
                    </label>
                    <input
                        id={`${prefix}latePenalty`}
                        className="input"
                        type="number"
                        min={0}
                        step={100}
                        value={values.latePenalty}
                        onChange={(e) => onChange({ ...values, latePenalty: e.target.value })}
                        placeholder="0"
                    />
                    <p className="payroll-field-hint">Kechikish + erta ketish daqiqasi</p>
                </div>

                <div>
                    <label className="field-label" htmlFor={`${prefix}maxLatePenalty`}>
                        Kunlik maksimal jarima
                    </label>
                    <input
                        id={`${prefix}maxLatePenalty`}
                        className="input"
                        type="number"
                        min={0}
                        step={1000}
                        value={values.maxLatePenalty}
                        onChange={(e) => onChange({ ...values, maxLatePenalty: e.target.value })}
                        placeholder="0"
                    />
                    <p className="payroll-field-hint">0 = cheklov yo‘q (bir kun uchun)</p>
                </div>

                <div>
                    <label className="field-label" htmlFor={`${prefix}overtimeBonus`}>
                        Overtime bonus (1 daqiqa)
                    </label>
                    <input
                        id={`${prefix}overtimeBonus`}
                        className="input"
                        type="number"
                        min={0}
                        step={100}
                        value={values.overtimeBonus}
                        onChange={(e) => onChange({ ...values, overtimeBonus: e.target.value })}
                        placeholder="0"
                    />
                    <p className="payroll-field-hint">Smnadan tashqari ishlagan daqiqa</p>
                </div>

                <div>
                    <label className="field-label" htmlFor={`${prefix}overtimeGrace`}>
                        Overtime grace (daqiqa)
                    </label>
                    <input
                        id={`${prefix}overtimeGrace`}
                        className="input"
                        type="number"
                        min={0}
                        max={480}
                        step={1}
                        value={values.overtimeGrace}
                        onChange={(e) => onChange({ ...values, overtimeGrace: e.target.value })}
                        placeholder="0"
                    />
                    <p className="payroll-field-hint">Shu daqiqagacha overtime bonus yo‘q</p>
                </div>
            </div>

            <div className="payroll-bonus-toggle">
                <label className="payroll-bonus-toggle__label">
                    <span className="payroll-bonus-toggle__text">
                        <strong>Overtime bonus yoqilgan</strong>
                        <small>Erta kelish / kech ketish uchun avtomatik bonus hisoblanadi</small>
                    </span>
                    <button
                        type="button"
                        role="switch"
                        aria-checked={values.overtimeBonusEnabled}
                        className={`toggle-switch${values.overtimeBonusEnabled ? ' toggle-switch--on' : ''}`}
                        onClick={() => onChange({ ...values, overtimeBonusEnabled: !values.overtimeBonusEnabled })}
                    >
                        <span className="toggle-switch__thumb" />
                    </button>
                </label>
                <p className="payroll-field-hint">
                    O'chirilganda overtime bonus 0 bo'ladi. Qo'lda bonus Davomad sahifasidan har qanday holda qo'shish mumkin.
                </p>
            </div>

            <div className="payroll-settings-actions">
                <button type="submit" className="btn btn-primary" disabled={saving}>
                    {saving ? 'Saqlanmoqda...' : submitLabel}
                </button>
            </div>
        </form>
    );
}
