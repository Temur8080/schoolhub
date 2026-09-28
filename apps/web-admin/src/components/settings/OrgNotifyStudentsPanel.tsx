'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '@/lib/api';
import { SettingsAlert, SettingsCard, SettingsPanel } from '@/components/settings/SettingsCard';

type NotifyScope = 'student' | 'group' | 'all';
export type NotifyChannel = 'inApp' | 'sms';

type TeacherStudent = {
    id: string;
    firstName: string;
    lastName: string;
    phone?: string | null;
    group?: { id: string; name: string } | null;
};

type NotifyResult = {
    sent: number;
    total: number;
    inAppSent?: number;
    smsSent?: number;
    skippedNoPhone?: number;
};

export function OrgNotifyStudentsPanel({ channel }: { channel: NotifyChannel }) {
    const isSms = channel === 'sms';
    const [students, setStudents] = useState<TeacherStudent[]>([]);
    const [loading, setLoading] = useState(true);
    const [sending, setSending] = useState(false);
    const [error, setError] = useState('');
    const [ok, setOk] = useState('');
    const [scope, setScope] = useState<NotifyScope>('student');
    const [studentId, setStudentId] = useState('');
    const [groupId, setGroupId] = useState('');
    const [query, setQuery] = useState('');
    const [title, setTitle] = useState('');
    const [body, setBody] = useState('');

    const load = useCallback(async () => {
        setLoading(true);
        setError('');
        try {
            const list = await api<TeacherStudent[]>('/app/teacher/students');
            setStudents(Array.isArray(list) ? list : []);
        } catch (err) {
            setError(err instanceof Error ? err.message : 'O‘quvchilar yuklanmadi');
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        void load();
    }, [load]);

    useEffect(() => {
        setError('');
        setOk('');
        setTitle('');
        setBody('');
    }, [channel]);

    useEffect(() => {
        if (!ok) return;
        const t = window.setTimeout(() => setOk(''), 5000);
        return () => window.clearTimeout(t);
    }, [ok]);

    const groups = useMemo(() => {
        const map = new Map<string, string>();
        for (const s of students) {
            if (s.group?.id) map.set(s.group.id, s.group.name);
        }
        return [...map.entries()]
            .map(([id, name]) => ({ id, name }))
            .sort((a, b) => a.name.localeCompare(b.name, 'uz'));
    }, [students]);

    const filteredStudents = useMemo(() => {
        const q = query.trim().toLowerCase();
        if (!q) return students;
        return students.filter((s) => {
            const hay = `${s.firstName} ${s.lastName} ${s.phone ?? ''} ${s.group?.name ?? ''}`.toLowerCase();
            return hay.includes(q);
        });
    }, [students, query]);

    const withPhoneCount = useMemo(() => {
        if (scope === 'student') {
            const s = students.find((x) => x.id === studentId);
            return s?.phone?.trim() ? 1 : 0;
        }
        if (scope === 'group') {
            return students.filter((s) => s.group?.id === groupId && s.phone?.trim()).length;
        }
        return students.filter((s) => s.phone?.trim()).length;
    }, [students, scope, studentId, groupId]);

    async function send(e: React.FormEvent) {
        e.preventDefault();
        const subject = title.trim();
        const text = body.trim();
        if (!subject || !text) {
            setError('Sarlavha va matn kiriting');
            setOk('');
            return;
        }
        if (scope === 'student' && !studentId) {
            setError('O‘quvchini tanlang');
            setOk('');
            return;
        }
        if (scope === 'group' && !groupId) {
            setError('Guruhni tanlang');
            setOk('');
            return;
        }
        setSending(true);
        setError('');
        setOk('');
        try {
            const res = await api<NotifyResult>('/app/teacher/notify-students', {
                method: 'POST',
                body: JSON.stringify({
                    title: subject,
                    body: text,
                    sendInApp: !isSms,
                    sendSms: isSms,
                    ...(scope === 'all' ? { all: true } : {}),
                    ...(scope === 'group' ? { groupId } : {}),
                    ...(scope === 'student' ? { studentIds: [studentId] } : {}),
                }),
            });
            if (isSms) {
                const skipped = res.skippedNoPhone ?? 0;
                setOk(
                    `${res.smsSent ?? res.sent ?? 0} ta SMS yuborildi` +
                        (skipped ? ` · ${skipped} ta (telefon yo‘q)` : ''),
                );
            } else {
                setOk(`${res.inAppSent ?? res.sent ?? 0} ta bildirishnoma yuborildi`);
            }
            setTitle('');
            setBody('');
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Yuborilmadi');
        } finally {
            setSending(false);
        }
    }

    return (
        <SettingsPanel>
            {error ? <SettingsAlert type="error">{error}</SettingsAlert> : null}
            {ok ? <SettingsAlert type="success">{ok}</SettingsAlert> : null}

            <SettingsCard
                title={isSms ? 'SMS yuborish' : 'Bildirishnoma yuborish'}
                description={
                    isSms
                        ? 'Bitta o‘quvchi, guruh yoki barcha o‘quvchilarga SMS'
                        : 'Bitta o‘quvchi, guruh yoki barcha o‘quvchilarga ilova bildirishnomasi'
                }
            >
                {loading ? (
                    <p className="settings-loading">Yuklanmoqda...</p>
                ) : (
                    <form onSubmit={send} className="notify-students">
                        <div className="notify-scope-btns" role="group" aria-label="Kimga yuborish">
                            <button
                                type="button"
                                className={`btn ${scope === 'student' ? 'btn-primary' : 'btn-secondary'}`}
                                onClick={() => setScope('student')}
                            >
                                Bitta o‘quvchi
                            </button>
                            <button
                                type="button"
                                className={`btn ${scope === 'group' ? 'btn-primary' : 'btn-secondary'}`}
                                onClick={() => setScope('group')}
                            >
                                Guruh
                            </button>
                            <button
                                type="button"
                                className={`btn ${scope === 'all' ? 'btn-primary' : 'btn-secondary'}`}
                                onClick={() => setScope('all')}
                            >
                                Barcha o‘quvchilar
                            </button>
                        </div>

                        {scope === 'all' && (
                            <div className="notify-hint">
                                {isSms
                                    ? `${withPhoneCount} / ${students.length} ta (telefoni bor)`
                                    : `${students.length} ta o‘quvchiga yuboriladi`}
                            </div>
                        )}

                        {scope === 'group' && (
                            groups.length === 0 ? (
                                <p className="settings-empty">Guruh yo‘q</p>
                            ) : (
                                <div className="notify-pick-list">
                                    {groups.map((g) => {
                                        const count = students.filter((s) => s.group?.id === g.id).length;
                                        const phoneCount = students.filter(
                                            (s) => s.group?.id === g.id && s.phone?.trim(),
                                        ).length;
                                        return (
                                            <label key={g.id} className={`notify-pick-row${groupId === g.id ? ' is-selected' : ''}`}>
                                                <input
                                                    type="radio"
                                                    name="notify-group"
                                                    checked={groupId === g.id}
                                                    onChange={() => setGroupId(g.id)}
                                                />
                                                <span>
                                                    <strong>{g.name}</strong>
                                                    <span className="cell-muted">
                                                        {' '}· {isSms ? `${phoneCount}/${count} telefon` : `${count} ta o‘quvchi`}
                                                    </span>
                                                </span>
                                            </label>
                                        );
                                    })}
                                </div>
                            )
                        )}

                        {scope === 'student' && (
                            <>
                                <input
                                    className="input"
                                    placeholder="O‘quvchi qidirish"
                                    value={query}
                                    onChange={(e) => setQuery(e.target.value)}
                                />
                                {filteredStudents.length === 0 ? (
                                    <p className="settings-empty" style={{ marginTop: 12 }}>O‘quvchi yo‘q</p>
                                ) : (
                                    <div className="notify-pick-list" style={{ marginTop: 12 }}>
                                        {filteredStudents.map((s) => {
                                            const name = `${s.firstName} ${s.lastName}`.trim();
                                            const sub = [s.group?.name, s.phone || (isSms ? 'telefon yo‘q' : null)]
                                                .filter(Boolean)
                                                .join(' · ');
                                            return (
                                                <label key={s.id} className={`notify-pick-row${studentId === s.id ? ' is-selected' : ''}`}>
                                                    <input
                                                        type="radio"
                                                        name="notify-student"
                                                        checked={studentId === s.id}
                                                        onChange={() => setStudentId(s.id)}
                                                    />
                                                    <span>
                                                        <strong>{name}</strong>
                                                        {sub ? <span className="cell-muted"> · {sub}</span> : null}
                                                    </span>
                                                </label>
                                            );
                                        })}
                                    </div>
                                )}
                            </>
                        )}

                        <div className="settings-form-grid" style={{ marginTop: 16 }}>
                            <div className="settings-form-grid__full">
                                <label className="field-label" htmlFor="notify-title">Sarlavha</label>
                                <input
                                    id="notify-title"
                                    className="input"
                                    maxLength={80}
                                    value={title}
                                    onChange={(e) => setTitle(e.target.value)}
                                    required
                                />
                            </div>
                            <div className="settings-form-grid__full">
                                <label className="field-label" htmlFor="notify-body">Xabar matni</label>
                                <textarea
                                    id="notify-body"
                                    className="input"
                                    rows={5}
                                    maxLength={isSms ? 640 : 1000}
                                    value={body}
                                    onChange={(e) => setBody(e.target.value)}
                                    required
                                />
                            </div>
                            <div className="settings-form-grid__actions">
                                <button type="submit" className="btn btn-primary" disabled={sending}>
                                    {sending ? 'Yuborilmoqda...' : isSms ? 'SMS yuborish' : 'Bildirishnoma yuborish'}
                                </button>
                            </div>
                        </div>
                    </form>
                )}
            </SettingsCard>
        </SettingsPanel>
    );
}
