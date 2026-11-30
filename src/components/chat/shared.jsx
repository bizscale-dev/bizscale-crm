'use client';

import { formatPkt } from '@/lib/formatTime';
import { showMessage } from '@/lib/chatText';
import { Pill, cardStyle, mutedStyle } from '@/components/support/shared';

const th = { textAlign: 'left', padding: '0.45rem 0.75rem 0.45rem 0', fontSize: '0.7rem', color: 'var(--text-muted)', textTransform: 'uppercase', borderBottom: '1px solid var(--border)', whiteSpace: 'nowrap' };
const td = { padding: '0.55rem 0.75rem 0.55rem 0', fontSize: '0.82rem', borderBottom: '1px solid var(--border)', verticalAlign: 'top' };

// What was sent, to whom, by whom, and whether Google accepted it.
export function History({ rows }) {
  return (
    <div style={cardStyle}>
      <h2 style={{ fontSize: '1.05rem', margin: '0 0 0.75rem' }}>Sent messages</h2>
      {rows.length === 0 ? <p style={{ ...mutedStyle, margin: 0 }}>Nothing has been sent yet.</p> : (
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead><tr>{['When', 'Client', 'Message', 'By', 'Status'].map((h) => <th key={h} style={th}>{h}</th>)}</tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td style={{ ...td, whiteSpace: 'nowrap' }}>{formatPkt(r.created_at)}</td>
                  <td style={td}>{r.client_name}</td>
                  <td style={{ ...td, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', maxWidth: '360px' }}>{showMessage(r.message_text)}</td>
                  <td style={{ ...td, whiteSpace: 'nowrap' }}>{r.sent_by || 'Removed user'}</td>
                  <td style={td}>
                    {r.action && <div style={{ fontSize: '0.76rem', fontWeight: '600', color: 'var(--danger)', marginBottom: '0.25rem', maxWidth: '260px' }}>{r.action}</div>}
                    {r.status === 'sent' ? <Pill text="Sent" color="var(--success)" />
                      : r.status === 'failed' ? <><Pill text="Not sent" color="var(--danger)" /><div style={{ ...mutedStyle, marginTop: '0.25rem', maxWidth: '260px' }}>{r.error}</div></>
                        : <Pill text="Sending…" color="#f59e0b" />}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
