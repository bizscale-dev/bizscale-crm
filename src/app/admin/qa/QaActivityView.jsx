'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { formatPkt, dayLabel } from '@/lib/formatTime';

const cardStyle = { backgroundColor: 'var(--card-bg)', border: '1px solid var(--border)', borderRadius: '0.75rem', padding: '1.1rem 1.25rem' };
const inputStyle = { padding: '0.5rem 0.8rem', borderRadius: '0.5rem', border: '1px solid var(--border)', backgroundColor: 'var(--background)', color: 'var(--foreground)', fontSize: '0.875rem', fontFamily: 'inherit', cursor: 'pointer' };
const cell = { padding: '0.5rem 0.75rem', borderBottom: '1px solid var(--border)', fontSize: '0.85rem', textAlign: 'left', whiteSpace: 'nowrap' };
const TYPES = {
  report: ['Report', 'var(--danger)'],
  confirm: ['Fix confirmed', 'var(--success)'],
  reject: ['Fix rejected', 'var(--danger)'],
  check: ['Link check', 'var(--primary)'],
  followup: ['Follow-up', '#3b82f6'],
  task: ['Task assigned', '#f59e0b'],
  comment: ['Comment', 'var(--text-muted)'],
  edit: ['Report edited', 'var(--text-muted)'],
};

const PAGE = 100;
const monthLabel = (ym) => new Date(`${ym}-15T00:00:00Z`).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });

export default function QaActivityView({ events, totals, date, month, months, today }) {
  const router = useRouter();
  const [type, setType] = useState('');
  const [person, setPerson] = useState('');
  const [limit, setLimit] = useState(PAGE);
  const go = (d) => router.push(`/admin/qa?date=${d}`);
  const shift = (days) => {
    const d = new Date(`${date}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + days);
    go(d.toISOString().slice(0, 10));
  };
  const shown = events.filter((e) => (!type || e.type === type) && (!person || String(e.userId) === person));

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      <div>
        <h1 style={{ fontSize: '1.5rem', margin: '0 0 0.35rem' }}>QA Activity</h1>
        <p style={{ color: 'var(--text-muted)', margin: 0, fontSize: '0.875rem' }}>
          Everything QA did · {month ? monthLabel(month) : dayLabel(date)} (Pakistan time). A report that was deleted no longer appears.
        </p>
      </div>

      <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
        <select aria-label="Month" value={month} onChange={(e) => router.push(e.target.value ? `/admin/qa?month=${e.target.value}` : '/admin/qa')} style={inputStyle}>
          <option value="">Day by day</option>
          {months.map((m) => <option key={m} value={m}>{monthLabel(m)}</option>)}
        </select>
        {!month && (
          <>
            <button type="button" aria-label="Previous day" onClick={() => shift(-1)} style={inputStyle}>←</button>
            <input type="date" aria-label="Day" value={date} max={today} onChange={(e) => e.target.value && go(e.target.value)} style={inputStyle} />
            <button type="button" aria-label="Next day" onClick={() => shift(1)} disabled={date >= today} style={{ ...inputStyle, opacity: date >= today ? 0.4 : 1 }}>→</button>
          </>
        )}
        <select aria-label="Activity type" value={type} onChange={(e) => { setType(e.target.value); setLimit(PAGE); }} style={inputStyle}>
          <option value="">All activity</option>
          {Object.entries(TYPES).map(([key, [label]]) => <option key={key} value={key}>{label}</option>)}
        </select>
        {totals.length > 1 && (
          <select aria-label="QA person" value={person} onChange={(e) => { setPerson(e.target.value); setLimit(PAGE); }} style={inputStyle}>
            <option value="">Everyone in QA</option>
            {totals.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        )}
      </div>

      <div style={{ ...cardStyle, overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr>
              {['QA', 'Reports', 'Fixes confirmed', 'Fixes rejected', 'Links passed', 'Links failed', 'Follow-ups', 'Tasks assigned', 'Last activity'].map((h) => (
                <th key={h} style={{ ...cell, color: 'var(--text-muted)', fontSize: '0.72rem', textTransform: 'uppercase' }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {totals.map((t) => (
              <tr key={t.id}>
                <td style={cell}><strong>{t.name}</strong></td>
                {[t.reports, t.confirmed, t.rejected, t.passed, t.failed, t.followups, t.tasks].map((n, i) => <td key={i} style={cell}>{n}</td>)}
                <td style={cell}>{t.last ? formatPkt(t.last) : 'Nothing'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
        {shown.length === 0 && <div style={cardStyle}><p style={{ margin: 0, color: 'var(--text-muted)' }}>No QA activity here.</p></div>}
        {shown.slice(0, limit).map((e, i) => {
          const [label, color] = TYPES[e.type];
          return (
            <Link key={i} href={e.href} style={{ ...cardStyle, display: 'block', textDecoration: 'none', color: 'inherit' }}>
              <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap', alignItems: 'center', fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                <span style={{ color, border: `1px solid ${color}`, borderRadius: '1rem', padding: '0.05rem 0.55rem', fontWeight: '700', fontSize: '0.7rem' }}>{label}</span>
                <span>{e.userName}</span>
                <span>{formatPkt(e.at)}</span>
              </div>
              <div style={{ fontWeight: '600', fontSize: '0.9rem', marginTop: '0.35rem', overflowWrap: 'anywhere' }}>{e.title}</div>
              {e.detail && <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)', marginTop: '0.2rem', overflowWrap: 'anywhere', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{e.detail}</div>}
            </Link>
          );
        })}
        {shown.length > limit && (
          <button type="button" onClick={() => setLimit((n) => n + PAGE)} style={{ ...inputStyle, alignSelf: 'center' }}>Show more ({shown.length - limit} left)</button>
        )}
      </div>
    </div>
  );
}
