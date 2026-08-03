'use client';
import { useEffect, useState } from 'react';
import { api, getUser } from '@/lib/api';
import { PageHeader, StatusBadge } from '@/components/ui/PageHeader';
import { DataTable, PageBody, PageShell, PersonCell } from '@/components/ui/DataTable';
import { Modal } from '@/components/ui/Modal';
import { REQUEST_TYPE_LABELS } from '@/lib/status-labels';
interface StudentRequest {
    id: string;
    type: string;
    title: string;
    message: string;
    status: string;
    adminNote?: string | null;
    createdAt: string;
    student: {
        id: string;
        firstName: string;
        lastName: string;
        phone: string;
        group?: {
            name: string;
        } | null;
    };
}
export default function StudentRequestsPage() {
    const user = getUser();
    const orgId = user?.organizationId;
    const [items, setItems] = useState<StudentRequest[]>([]);
    const [selected, setSelected] = useState<StudentRequest | null>(null);
    const [adminNote, setAdminNote] = useState('');
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');
    function load() {
        if (!orgId)
            return;
        api<StudentRequest[]>(`/organizations/${orgId}/students/requests/inbox`)
            .then(setItems)
            .catch(console.error);
    }
    useEffect(() => {
        load();
    }, [orgId]);
    function open(item: StudentRequest) {
        setSelected(item);
        setAdminNote(item.adminNote ?? '');
        setError('');
    }
    async function setStatus(status: string) {
        if (!orgId || !selected)
            return;
        setSaving(true);
        setError('');
        try {
            await api(`/organizations/${orgId}/students/requests/${selected.id}`, {
                method: 'PATCH',
                body: JSON.stringify({ status, adminNote: adminNote.trim() || undefined }),
            });
            setSelected(null);
            load();
        }
        catch (e) {
            setError(e instanceof Error ? e.message : 'Xatolik');
        }
        finally {
            setSaving(false);
        }
    }
    const openCount = items.filter((i) => i.status === 'OPEN' || i.status === 'IN_PROGRESS').length;
    return (<PageShell>
      <PageHeader title="O'quvchi so'rovlari" description={openCount ? `${openCount} ta ochiq` : 'Jadval, shikoyat va boshqa murojaatlar'}/>

      <PageBody>
        <DataTable footer={`${items.length} ta`}>
          <thead>
            <tr>
              <th>O'quvchi</th>
              <th>Turi</th>
              <th>Mavzu</th>
              <th>Holat</th>
              <th>Sana</th>
              <th className="col-actions">Amal</th>
            </tr>
          </thead>
          <tbody>
            {items.map((item) => (<tr key={item.id}>
                <td>
                  <PersonCell name={`${item.student.firstName} ${item.student.lastName}`} sub={item.student.group?.name ?? undefined}/>
                </td>
                <td>{REQUEST_TYPE_LABELS[item.type] ?? item.type}</td>
                <td>
                  <span className="cell-primary">{item.title}</span>
                </td>
                <td>
                  <StatusBadge status={item.status}/>
                </td>
                <td className="cell-muted">{new Date(item.createdAt).toLocaleDateString('uz-UZ')}</td>
                <td className="col-actions">
                  <button type="button" className="btn btn-secondary" style={{ padding: '6px 12px', fontSize: 13 }} onClick={() => open(item)}>
                    Ko'rish
                  </button>
                </td>
              </tr>))}
            {!items.length && (<tr>
                <td colSpan={6} className="empty">
                  So'rovlar yo'q
                </td>
              </tr>)}
          </tbody>
        </DataTable>
      </PageBody>

      {selected && (<Modal title={selected.title} onClose={() => setSelected(null)} maxWidth={520}>
          {error && <div className="alert alert-error">{error}</div>}
          <div className="cell-muted" style={{ fontSize: 13 }}>
            {selected.student.firstName} {selected.student.lastName}
            {selected.student.phone ? ` · ${selected.student.phone}` : ''}
            {selected.student.group?.name ? ` · ${selected.student.group.name}` : ''}
          </div>
          <div>
            <strong style={{ fontSize: 13 }}>
              {REQUEST_TYPE_LABELS[selected.type] ?? selected.type}
            </strong>
            <p style={{ margin: '8px 0 0', whiteSpace: 'pre-wrap', lineHeight: 1.5 }}>{selected.message}</p>
          </div>
          <div>
            <label className="field-label">Izoh (ixtiyoriy)</label>
            <textarea className="input" rows={3} value={adminNote} onChange={(e) => setAdminNote(e.target.value)} placeholder="Javob yoki eslatma"/>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {selected.status === 'OPEN' && (<button type="button" className="btn btn-secondary" disabled={saving} onClick={() => setStatus('IN_PROGRESS')}>
                Jarayonda
              </button>)}
            <button type="button" className="btn btn-primary" disabled={saving} onClick={() => setStatus('RESOLVED')}>
              Yechildi
            </button>
            <button type="button" className="btn btn-secondary" disabled={saving} onClick={() => setStatus('REJECTED')}>
              Rad etish
            </button>
          </div>
        </Modal>)}
    </PageShell>);
}
