import { useEffect, useState } from 'react';
import { History, RefreshCw } from 'lucide-react';
import { listAdminAuditLog, type AdminAuditEntry } from '../services/adminAudit';

const TARGET_FILTERS = [
  { value: 'all', label: 'All Actions' },
  { value: 'featured_puzzle', label: 'Weekly Puzzles' },
  { value: 'submission', label: 'Photo Submissions' },
  { value: 'prize', label: 'Prizes' },
  { value: 'prize_award', label: 'Winner Awards' },
  { value: 'sponsor', label: 'Sponsors' },
  { value: 'sponsorship', label: 'Sponsorship Flights' },
  { value: 'sponsor_offer', label: 'Neighbor Perks' },
];

export function ActivityPanel({ onToast }: { onToast: (msg: string) => void }) {
  const [targetType, setTargetType] = useState('all');
  const [entries, setEntries] = useState<AdminAuditEntry[]>([]);
  const [busy, setBusy] = useState(false);

  const load = async (filter = targetType) => {
    setBusy(true);
    try {
      setEntries(await listAdminAuditLog(100, filter === 'all' ? undefined : filter));
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not load audit log.');
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    void load(targetType);
  }, [targetType]);

  return (
    <section className="adm-card">
      <div className="adm-card-head" style={{ flexWrap: 'wrap', gap: 10 }}>
        <h3>
          <History size={17} /> Append-Only Admin Audit Log ({entries.length})
        </h3>
        <div className="adm-row-gap">
          <select value={targetType} onChange={(e) => setTargetType(e.target.value)}>
            {TARGET_FILTERS.map((f) => (
              <option key={f.value} value={f.value}>
                {f.label}
              </option>
            ))}
          </select>
          <button type="button" className="adm-btn adm-btn-ghost adm-btn-sm" disabled={busy} onClick={() => void load()}>
            <RefreshCw size={14} /> Refresh
          </button>
        </div>
      </div>

      <p className="adm-muted">
        Every privileged write automatically records a non-PII audit entry via PostgreSQL <code>SECURITY DEFINER</code>{' '}
        triggers. Direct updates and deletes on <code>public.admin_audit_log</code> are denied.
      </p>

      {entries.length === 0 ? (
        <p className="adm-empty">No audit entries recorded for this filter yet.</p>
      ) : (
        <div className="adm-audit-table-wrap">
          <table className="adm-report-table">
            <thead>
              <tr>
                <th>Timestamp</th>
                <th>Action</th>
                <th>Entity</th>
                <th>Summary (Non-PII)</th>
                <th>Metadata</th>
              </tr>
            </thead>
            <tbody>
              {entries.map((e) => (
                <tr key={e.id}>
                  <td style={{ whiteSpace: 'nowrap' }}>{new Date(e.createdAt).toLocaleString()}</td>
                  <td>
                    <code>{e.action}</code>
                  </td>
                  <td>
                    <span className="adm-tag-pill">{e.targetType}</span>
                  </td>
                  <td>{e.summary}</td>
                  <td>
                    <code style={{ fontSize: 11.5 }}>{JSON.stringify(e.meta)}</code>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
