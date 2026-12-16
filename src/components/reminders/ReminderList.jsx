'use client';

import { useState } from 'react';
import { formatPkt } from '@/lib/formatTime';

const cardStyle = { backgroundColor: 'var(--card-bg)', border: '1px solid var(--border)', borderRadius: '0.75rem', padding: '1.25rem 1.5rem' };

function monthLabel(month) {
  const [year, m] = month.split('-').map(Number);
  return new Date(Date.UTC(year, m - 1, 1)).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
}

export default function ReminderList({ reminders }) {
  const [month, setMonth] = useState(''); // '' = latest (all of them, newest first)
  const months = [...new Set(reminders.map((r) => r.month))].sort().reverse();
  const shown = month ? reminders.filter((r) => r.month === month) : reminders;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
      <div style={{ display: 'flex', gap: '0.6rem', alignItems: 'center', flexWrap: 'wrap' }}>
        <button type="button" onClick={() => setMonth('')} aria-pressed={!month}
          style={{
            padding: '0.4rem 0.9rem', borderRadius: '1rem', cursor: 'pointer', fontSize: '0.8rem', fontWeight: 600,
            border: `1px solid ${month ? 'var(--border)' : 'var(--primary)'}`,
            backgroundColor: month ? 'transparent' : 'rgba(22, 178, 147, 0.1)',
            color: month ? 'var(--text-muted)' : 'var(--primary)',
          }}>
          Latest
        </button>
        <select value={month} onChange={(e) => setMonth(e.target.value)} aria-label="Month"
          style={{ padding: '0.4rem 0.7rem', borderRadius: '0.5rem', border: '1px solid var(--border)', backgroundColor: 'var(--background)', color: 'var(--foreground)', fontSize: '0.85rem' }}>
          <option value="">By month…</option>
          {months.map((m) => <option key={m} value={m}>{monthLabel(m)}</option>)}
        </select>
        <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>{shown.length} {shown.length === 1 ? 'reminder' : 'reminders'}</span>
      </div>

      {shown.length === 0 && (
        <div style={{ ...cardStyle, textAlign: 'center', color: 'var(--text-muted)' }}>No reminders yet.</div>
      )}
      {shown.map((r) => (
        <div key={r.id} style={cardStyle}>
          <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginBottom: '0.5rem' }}>
            {formatPkt(r.created_at)} · from {r.sent_by}
          </div>
          <div style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word', fontSize: '0.92rem' }}>{r.message}</div>
        </div>
      ))}
    </div>
  );
}
