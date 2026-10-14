'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '@/lib/api';
import { formatPersonDisplay } from '@/lib/format-text';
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
    const [selectedIds, setSelectedIds] = useState<string[]>([]);
    const [query, setQuery] = useState('');
    const [groupQuery, setGroupQuery] = useState('');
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
            const hay = `${formatPersonDisplay(s)} ${s.phone ?? ''} ${s.group?.name ?? ''}`.toLowerCase();
            return hay.includes(q);
        });
    }, [students, query]);

    const groupStudents = useMemo(() => {
        if (!groupId) return [];
        return students
            .filter((s) => s.group?.id === groupId)
            .sort((a, b) => formatPersonDisplay(a).localeCompare(formatPersonDisplay(b), 'uz'));
    }, [students, groupId]);

    const filteredGroupStudents = useMemo(() => {
        const q = groupQuery.trim().toLowerCase();
        if (!q) return groupStudents;
        return groupStudents.filter((s) => {
            const hay = `${formatPersonDisplay(s)} ${s.phone ?? ''}`.toLowerCase();
            return hay.includes(q);
        });
    }, [groupStudents, groupQuery]);

    const selectedInGroup = useMemo(
        () => groupStudents.filter((s) => selectedIds.includes(s.id)),
        [groupStudents, selectedIds],
    );

    const selectedWithPhone = useMemo(
        () => selectedInGroup.filter((s) => !!s.phone?.trim()).length,
        [selectedInGroup],
    );

    const withPhoneCount = useMemo(() => {
        if (scope === 'student') {
            const s = students.find((x) => x.id === studentId);
            return s?.phone?.trim() ? 1 : 0;
        }
        if (scope === 'group') return selectedWithPhone;
        return students.filter((s) => s.phone?.trim()).length;
    }, [students, scope, studentId, selectedWithPhone]);

    function pickGroup(id: string) {
        setGroupId(id);
        setGroupQuery('');
        const ids = students.filter((s) => s.group?.id === id).map((s) => s.id);
        setSelectedIds(ids);
    }

    function setScopeSafe(next: NotifyScope) {
        setScope(next);
        setError('');
        if (next !== 'group') {
            setSelectedIds([]);
        } else if (groupId) {
            pickGroup(groupId);
        }
    }

    function toggleStudent(id: string) {
        setSelectedIds((prev) =>
            prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
        );
    }

    function selectAllInGroup() {
        setSelectedIds(groupStudents.map((s) => s.id));
    }

    function clearGroupSelection() {
        setSelectedIds([]);
    }

    async function send(e: React.FormEvent) {
        e.preventDefault();
        const subject = title.trim();
        const text = body.trim();
        if (isSms) {
            if (!text) {
                setError('Xabar matnini kiriting');
                setOk('');
                return;
            }
        } else if (!subject || !text) {
            setError('Sarlavha va matn kiriting');
            setOk('');
            return;
        }
        if (scope === 'student' && !studentId) {
            setError('O‘quvchini tanlang');
            setOk('');
            return;
        }
        if (scope === 'group') {
            if (!groupId) {
                setError('Guruhni tanlang');
                setOk('');
                return;
            }
            if (selectedIds.length === 0) {
                setError('Kamida bitta o‘quvchini tanlang');
                setOk('');
                return;
            }
        }
        setSending(true);
        setError('');
        setOk('');
        try {
            const res = await api<NotifyResult>('/app/teacher/notify-students', {
                method: 'POST',
                body: JSON.stringify({
                    title: isSms ? (subject || 'SMS') : subject,
                    body: text,
                    sendInApp: !isSms,
                    sendSms: isSms,
                    ...(scope === 'all' ? { all: true } : {}),
                    ...(scope === 'group' ? { studentIds: selectedIds } : {}),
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

    const allGroupSelected =
        groupStudents.length > 0 && selectedIds.length === groupStudents.length;

    return (
        <SettingsPanel>
            {error ? <SettingsAlert type="error">{error}</SettingsAlert> : null}
            {ok ? <SettingsAlert type="success">{ok}</SettingsAlert> : null}

            <SettingsCard
                title={isSms ? 'SMS yuborish' : 'Bildirishnoma yuborish'}
                description={
                    isSms
                        ? 'Bitta o‘quvchi, guruhdan tanlanganlar yoki barcha o‘quvchilarga SMS'
                        : 'Bitta o‘quvchi, guruhdan tanlanganlar yoki barcha o‘quvchilarga ilova bildirishnomasi'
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
                                onClick={() => setScopeSafe('student')}
                            >
                                Bitta o‘quvchi
                            </button>
                            <button
                                type="button"
                                className={`btn ${scope === 'group' ? 'btn-primary' : 'btn-secondary'}`}
                                onClick={() => setScopeSafe('group')}
                            >
                                Guruh
                            </button>
                            <button
                                type="button"
                                className={`btn ${scope === 'all' ? 'btn-primary' : 'btn-secondary'}`}
                                onClick={() => setScopeSafe('all')}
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
                                <>
                                    <div className="notify-pick-list">
                                        {groups.map((g, i) => {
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
                                                        onChange={() => pickGroup(g.id)}
                                                    />
                                                    <span>
                                                        <strong><span className="list-no">{i + 1}</span>{g.name}</strong>
                                                        <span className="cell-muted">
                                                            {' '}· {isSms ? `${phoneCount}/${count} telefon` : `${count} ta o‘quvchi`}
                                                        </span>
                                                    </span>
                                                </label>
                                            );
                                        })}
                                    </div>
                                    {groupId ? (
                                        groupStudents.length === 0 ? (
                                            <p className="settings-empty" style={{ marginTop: 12 }}>
                                                Bu guruhda o‘quvchi yo‘q
                                            </p>
                                        ) : (
                                            <div className="notify-group-students" style={{ marginTop: 12 }}>
                                                <div
                                                    style={{
                                                        display: 'flex',
                                                        flexWrap: 'wrap',
                                                        gap: 8,
                                                        alignItems: 'center',
                                                        justifyContent: 'space-between',
                                                        marginBottom: 8,
                                                    }}
                                                >
                                                    <div className="notify-hint" style={{ margin: 0 }}>
                                                        Tanlangan: {selectedIds.length} / {groupStudents.length}
                                                        {isSms ? ` · ${selectedWithPhone} telefon` : ''}
                                                    </div>
                                                    <div style={{ display: 'flex', gap: 6 }}>
                                                        <button
                                                            type="button"
                                                            className="btn btn-secondary btn-sm"
                                                            onClick={selectAllInGroup}
                                                            disabled={allGroupSelected}
                                                        >
                                                            Barchasini
                                                        </button>
                                                        <button
                                                            type="button"
                                                            className="btn btn-secondary btn-sm"
                                                            onClick={clearGroupSelection}
                                                            disabled={selectedIds.length === 0}
                                                        >
                                                            Tozalash
                                                        </button>
                                                    </div>
                                                </div>
                                                <input
                                                    className="input"
                                                    placeholder="Guruh ichidan qidirish"
                                                    value={groupQuery}
                                                    onChange={(e) => setGroupQuery(e.target.value)}
                                                    style={{ marginBottom: 8 }}
                                                />
                                                <div className="notify-pick-list">
                                                    {filteredGroupStudents.map((s, i) => {
                                                        const name = formatPersonDisplay(s);
                                                        const hasPhone = !!s.phone?.trim();
                                                        const sub = [
                                                            s.phone || (isSms ? 'telefon yo‘q' : null),
                                                        ]
                                                            .filter(Boolean)
                                                            .join(' · ');
                                                        const checked = selectedIds.includes(s.id);
                                                        return (
                                                            <label
                                                                key={s.id}
                                                                className={`notify-pick-row${checked ? ' is-selected' : ''}${isSms && !hasPhone ? ' is-muted' : ''}`}
                                                            >
                                                                <input
                                                                    type="checkbox"
                                                                    checked={checked}
                                                                    onChange={() => toggleStudent(s.id)}
                                                                />
                                                                <span>
                                                                    <strong>
                                                                        <span className="list-no">{i + 1}</span>
                                                                        {name}
                                                                    </strong>
                                                                    {sub ? <span className="cell-muted"> · {sub}</span> : null}
                                                                </span>
                                                            </label>
                                                        );
                                                    })}
                                                </div>
                                                {filteredGroupStudents.length === 0 ? (
                                                    <p className="settings-empty" style={{ marginTop: 8 }}>
                                                        Qidiruv bo‘yicha topilmadi
                                                    </p>
                                                ) : null}
                                            </div>
                                        )
                                    ) : (
                                        <p className="notify-hint" style={{ marginTop: 12 }}>
                                            Guruhni tanlang — o‘quvchilarni belgilab yuborasiz
                                        </p>
                                    )}
                                </>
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
                                        {filteredStudents.map((s, i) => {
                                            const name = formatPersonDisplay(s);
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
                                                        <strong><span className="list-no">{i + 1}</span>{name}</strong>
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
                            {!isSms && (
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
                            )}
                            <div className="settings-form-grid__full">
                                <label className="field-label" htmlFor="notify-body">
                                    {isSms ? 'SMS matni' : 'Xabar matni'}
                                </label>
                                <textarea
                                    id="notify-body"
                                    className="input"
                                    rows={isSms ? 6 : 5}
                                    maxLength={isSms ? 640 : 1000}
                                    value={body}
                                    onChange={(e) => setBody(e.target.value)}
                                    placeholder={
                                        isSms
                                            ? 'Telefoniga ketadigan matnni yozing…'
                                            : undefined
                                    }
                                    required
                                />
                                {isSms ? (
                                    <div className="notify-hint" style={{ marginTop: 6 }}>
                                        {body.trim().length}/640
                                        {scope === 'group' && selectedIds.length > 0
                                            ? ` · ${selectedIds.length} ta o‘quvchiga`
                                            : ''}
                                    </div>
                                ) : null}
                            </div>
                            <div className="settings-form-grid__actions">
                                <button
                                    type="submit"
                                    className="btn btn-primary"
                                    disabled={
                                        sending ||
                                        (scope === 'group' && selectedIds.length === 0)
                                    }
                                >
                                    {sending
                                        ? 'Yuborilmoqda...'
                                        : isSms
                                            ? `SMS yuborish${scope === 'group' && selectedIds.length ? ` (${selectedIds.length})` : ''}`
                                            : `Bildirishnoma yuborish${scope === 'group' && selectedIds.length ? ` (${selectedIds.length})` : ''}`}
                                </button>
                            </div>
                        </div>
                    </form>
                )}
            </SettingsCard>
        </SettingsPanel>
    );
}
