'use client';
import {
    DRIVER_GENDER_LABELS,
    FUEL_TYPE_LABELS,
    TRANSMISSION_LABELS,
} from '@/lib/status-labels';

export type TransmissionPref = '' | 'AUTOMATIC' | 'MANUAL';
export type FuelPref = '' | 'PETROL' | 'ELECTRIC';
export type DriverGenderPref = '' | 'FEMALE' | 'MALE';

export type StudentDrivingPrefsValue = {
    preferredTransmission: TransmissionPref;
    preferredFuelType: FuelPref;
    preferredDriverGender: DriverGenderPref;
};

type ChipOption<T extends string> = { value: T; label: string };

function PrefChips<T extends string>({
    label,
    value,
    options,
    onChange,
}: {
    label: string;
    value: T | '';
    options: ChipOption<T>[];
    onChange: (next: T | '') => void;
}) {
    return (
        <div className="student-driving-prefs__row">
            <span className="student-driving-prefs__label">{label}</span>
            <div className="student-driving-prefs__chips" role="group" aria-label={label}>
                {options.map((opt) => {
                    const active = value === opt.value;
                    return (
                        <button
                            key={opt.value}
                            type="button"
                            className={`student-driving-prefs__chip${active ? ' is-active' : ''}`}
                            aria-pressed={active}
                            onClick={() => onChange(active ? '' : opt.value)}
                        >
                            {opt.label}
                        </button>
                    );
                })}
            </div>
        </div>
    );
}

export function StudentDrivingPrefs({
    value,
    onChange,
}: {
    value: StudentDrivingPrefsValue;
    onChange: (next: StudentDrivingPrefsValue) => void;
}) {
    return (
        <div className="student-driving-prefs">
            <div className="student-driving-prefs__title">Amaliyot afzalliklari</div>
            <PrefChips
                label="Mashina"
                value={value.preferredTransmission}
                options={[
                    { value: 'AUTOMATIC', label: TRANSMISSION_LABELS.AUTOMATIC },
                    { value: 'MANUAL', label: TRANSMISSION_LABELS.MANUAL },
                ]}
                onChange={(preferredTransmission) => onChange({ ...value, preferredTransmission })}
            />
            <PrefChips
                label="Yoqilg‘i"
                value={value.preferredFuelType}
                options={[
                    { value: 'PETROL', label: FUEL_TYPE_LABELS.PETROL },
                    { value: 'ELECTRIC', label: FUEL_TYPE_LABELS.ELECTRIC },
                ]}
                onChange={(preferredFuelType) => onChange({ ...value, preferredFuelType })}
            />
            <PrefChips
                label="Haydovchi"
                value={value.preferredDriverGender}
                options={[
                    { value: 'FEMALE', label: DRIVER_GENDER_LABELS.FEMALE },
                    { value: 'MALE', label: DRIVER_GENDER_LABELS.MALE },
                ]}
                onChange={(preferredDriverGender) => onChange({ ...value, preferredDriverGender })}
            />
        </div>
    );
}

export function emptyDrivingPrefs(): StudentDrivingPrefsValue {
    return {
        preferredTransmission: '',
        preferredFuelType: '',
        preferredDriverGender: '',
    };
}

export function prefsFromStudent(s: {
    preferredTransmission?: string | null;
    preferredFuelType?: string | null;
    preferredDriverGender?: string | null;
}): StudentDrivingPrefsValue {
    return {
        preferredTransmission: (s.preferredTransmission as TransmissionPref) || '',
        preferredFuelType: (s.preferredFuelType as FuelPref) || '',
        preferredDriverGender: (s.preferredDriverGender as DriverGenderPref) || '',
    };
}

export function prefsPayload(
    prefs: StudentDrivingPrefsValue,
    mode: 'create' | 'update',
): Record<string, string | null> {
    const out: Record<string, string | null> = {};
    const keys = [
        'preferredTransmission',
        'preferredFuelType',
        'preferredDriverGender',
    ] as const;
    for (const key of keys) {
        const v = prefs[key];
        if (mode === 'create') {
            if (v) out[key] = v;
        } else {
            out[key] = v || null;
        }
    }
    return out;
}
