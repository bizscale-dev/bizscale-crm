import { formatPkt } from '@/lib/formatTime';
import { roleLabel } from './roleLabels';

const cardStyle = { backgroundColor: 'var(--card-bg)', border: '1px solid var(--border)', borderRadius: '0.75rem', padding: '1.25rem 1.5rem' };

export default function ReminderHistory({ history }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
      <div style={{ fontSize: '0.95rem', fontWeight: '600' }}>History ({history.length})</div>
      {history.length === 0 && (
        <div style={{ ...cardStyle, textAlign: 'center', color: 'var(--text-muted)' }}>No reminders sent yet.</div>
      )}
      {history.map((r) => (
        <div key={r.id} style={cardStyle}>
          <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginBottom: '0.5rem' }}>
            {formatPkt(r.created_at)} · sent by {r.sent_by}
          </div>
          <div style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word', fontSize: '0.92rem', marginBottom: '0.75rem' }}>{r.message}</div>
          <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
            {r.to.map((p, i) => (
              <span key={i} title={roleLabel(p.role)} style={{ padding: '0.2rem 0.65rem', borderRadius: '2rem', border: '1px solid var(--border)', fontSize: '0.75rem' }}>{p.name}</span>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
