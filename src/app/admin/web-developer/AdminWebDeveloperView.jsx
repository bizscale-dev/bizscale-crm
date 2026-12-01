'use client';

import { useState } from 'react';
import { cardStyle, formatMonth } from '../../qa/qaStyles';
import { quickBtn, inputStyle, labelStyle, th, td } from '../../qa/QaStatsShared';
import { ROLE_LABELS, ReportCard, TaskCard } from '../../qa/web-developer/WebDeveloperView';
import { isPastDue, pktDay } from '@/lib/formatTime';

const muted = { fontSize: '0.78rem', color: 'var(--text-muted)' };
const grid = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '0.75rem' };

// A task belongs to the month it is due in, so Received = Done + Not done. A report belongs to the month it
// was filed in (Pakistan time).
const taskMonth = (t) => String(t.due_date).slice(0, 7);
const reportMonth = (r) => pktDay(r.created_at).slice(0, 7);

const TASK_FILTERS = [
  { key: 'all', label: 'Tasks received', color: 'var(--foreground)', match: () => true },
  { key: 'done', label: 'Done', color: 'var(--primary)', match: (t) => !!t.submitted_at },
  { key: 'pending', label: 'Not done', color: '#f59e0b', match: (t) => !t.submitted_at },
  { key: 'late', label: 'Done late', color: '#f59e0b', match: (t) => !!t.submitted_at && !!t.is_late },
  { key: 'pass', label: 'Passed', color: 'var(--success)', match: (t) => !!t.submitted_at && t.check_status === 'pass' },
  { key: 'fail', label: 'Failed', color: 'var(--danger)', match: (t) => !!t.submitted_at && t.check_status === 'fail' },
  { key: 'unchecked', label: 'Not checked', color: 'var(--text-muted)', match: (t) => !!t.submitted_at && !t.check_status },
];

const REPORT_FILTERS = [
  { key: 'all', label: 'Reports received', color: 'var(--foreground)', match: () => true },
  { key: 'open', label: 'Open', color: '#f59e0b', match: (r) => r.status === 'open' },
  { key: 'review', label: 'Fixed, to confirm', color: '#3b82f6', match: (r) => r.status === 'pending_review' },
  { key: 'resolved', label: 'Resolved', color: 'var(--success)', match: (r) => r.status === 'resolved' },
];

function Count({ label, value, color, note, active, onClick }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={active} data-count={label} style={{
      textAlign: 'left', padding: '0.8rem 1rem', borderRadius: '0.6rem', cursor: 'pointer', fontFamily: 'inherit', color: 'var(--foreground)',
      backgroundColor: active ? 'var(--card-bg)' : 'var(--background)', border: `1px solid ${active ? color : 'var(--border)'}`,
      boxShadow: active ? `0 0 0 1px ${color}` : 'none',
    }}>
      <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.02em' }}>{label}</div>
      <div style={{ fontSize: '1.45rem', fontWeight: '700', color }}>{value}</div>
      {note && <div style={{ fontSize: '0.7rem', color: 'var(--danger)' }}>{note}</div>}
    </button>
  );
}

export default function AdminWebDeveloperView({ developers, tasks, reports, today }) {
  const thisMonth = today.slice(0, 7);
  const withData = new Set([...tasks.map(taskMonth), ...reports.map(reportMonth)]);
  const months = [...new Set([thisMonth, ...withData])].sort().reverse();
  // Open on the current month, or on the latest one with something in it while the current month is still empty.
  const [month, setMonth] = useState(() => (withData.has(thisMonth) ? thisMonth : months.find((m) => m < thisMonth) || thisMonth));
  const [developerId, setDeveloperId] = useState('');
  const [view, setView] = useState({ tab: 'tasks', filter: 'all' });
  const [now] = useState(() => Date.now());

  const mine = (row) => !developerId || String(row.user_id) === developerId;
  const monthTasks = tasks.filter((t) => mine(t) && (!month || taskMonth(t) === month))
    .sort((a, b) => `${b.due_date} ${b.due_time}`.localeCompare(`${a.due_date} ${a.due_time}`));
  const monthReports = reports.filter((r) => mine(r) && (!month || reportMonth(r) === month));
  const overdue = monthTasks.filter((t) => !t.submitted_at && isPastDue(t.due_date, t.due_time, now)).length;

  const filters = view.tab === 'tasks' ? TASK_FILTERS : REPORT_FILTERS;
  const current = filters.find((f) => f.key === view.filter) || filters[0];
  const listed = (view.tab === 'tasks' ? monthTasks : monthReports).filter(current.match);

  const nameOf = (id) => (developers.length > 1 ? developers.find((d) => d.id === id)?.name : '');
  const reportsOn = (t) => reports.filter((r) => (r.source === 'team'
    ? r.task_id === t.task_id && r.user_id === t.user_id
    : r.dev_assignee_id === t.assignee_id));

  // Who reported the developer in this month, and who marked this month's tasks.
  const people = new Map();
  const person = (id, name, role) => {
    if (!people.has(id)) people.set(id, { id, name: name || 'Removed user', role, reports: 0, open: 0, pass: 0, fail: 0 });
    return people.get(id);
  };
  for (const r of monthReports) {
    const p = person(r.by_id, r.by_name, r.by_role);
    p.reports += 1;
    if (r.status !== 'resolved') p.open += 1;
  }
  for (const t of monthTasks) {
    if (t.submitted_at && t.check_status) person(t.checked_by_id, t.checked_by_name, t.checked_by_role)[t.check_status] += 1;
  }
  const rows = [...people.values()].sort((a, b) => b.reports - a.reports || b.pass + b.fail - (a.pass + a.fail));

  const period = month ? formatMonth(month) : 'All months';
  const section = (title, tab, list, data) => (
    <div style={cardStyle}>
      <h2 style={{ fontSize: '1.05rem', margin: '0 0 0.75rem' }}>{title}</h2>
      <div style={grid}>
        {list.map((f) => (
          <Count key={f.key} label={f.label} color={f.color} value={data.filter(f.match).length}
            note={tab === 'tasks' && f.key === 'pending' && overdue ? `${overdue} past due` : ''}
            active={view.tab === tab && view.filter === f.key} onClick={() => setView({ tab, filter: f.key })} />
        ))}
      </div>
    </div>
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: '1rem', flexWrap: 'wrap', alignItems: 'flex-end' }}>
        <div>
          <h1 style={{ fontSize: '1.5rem', margin: '0 0 0.35rem' }}>Web Developer</h1>
          <p style={{ ...muted, fontSize: '0.875rem', margin: 0 }}>
            {developers.map((d) => d.name).join(', ') || 'No active Web Developer'} — tasks, Pass / Fail marks and every report received. Click a number to list it.
          </p>
        </div>
        <div>
          <label style={labelStyle} htmlFor="dev-month">Month</label>
          <select id="dev-month" value={month} onChange={(e) => setMonth(e.target.value)} style={{ ...inputStyle, minWidth: '190px' }}>
            {months.map((m) => <option key={m} value={m}>{formatMonth(m)}</option>)}
            <option value="">All months</option>
          </select>
        </div>
      </div>

      {developers.length > 1 && (
        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
          <button type="button" style={quickBtn(!developerId)} onClick={() => setDeveloperId('')}>All developers</button>
          {developers.map((d) => <button key={d.id} type="button" style={quickBtn(developerId === String(d.id))} onClick={() => setDeveloperId(String(d.id))}>{d.name}</button>)}
        </div>
      )}

      {section(`Tasks — ${period}`, 'tasks', TASK_FILTERS, monthTasks)}
      {section(`Reports — ${period}`, 'reports', REPORT_FILTERS, monthReports)}

      {rows.length > 0 && (
        <div style={cardStyle}>
          <h2 style={{ fontSize: '1.05rem', margin: '0 0 0.75rem' }}>Who reported and checked</h2>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead><tr>{['Person', 'Reports', 'Not resolved', 'Passed', 'Failed'].map((h) => <th key={h} style={th}>{h}</th>)}</tr></thead>
              <tbody>
                {rows.map((p) => (
                  <tr key={p.id}>
                    <td style={td}><strong>{p.name}</strong> {p.role && <span style={muted}>· {ROLE_LABELS[p.role] || p.role}</span>}</td>
                    <td style={td}>{p.reports}</td>
                    <td style={{ ...td, color: p.open ? '#f59e0b' : undefined }}>{p.open}</td>
                    <td style={{ ...td, color: 'var(--success)' }}>{p.pass}</td>
                    <td style={{ ...td, color: p.fail ? 'var(--danger)' : undefined }}>{p.fail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <h2 style={{ fontSize: '1.05rem', margin: '0.25rem 0 0' }}>{current.label} · {period} ({listed.length})</h2>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
        {listed.length === 0 && <div style={cardStyle}><p style={{ ...muted, margin: 0 }}>Nothing here for this month.</p></div>}
        {view.tab === 'reports'
          ? listed.map((r) => <ReportCard key={`${r.source}-${r.id}`} report={r} now={now} developerName={nameOf(r.user_id)} readOnly />)
          : listed.map((t) => {
            const about = reportsOn(t);
            return (
              <TaskCard key={t.assignee_id} task={t} developerName={nameOf(t.user_id)} readOnly
                teamCount={about.filter((r) => r.source === 'team').length} qaCount={about.filter((r) => r.source === 'qa').length}>
                {about.length > 0 && (
                  <details style={{ marginTop: '0.5rem' }} open={view.filter === 'fail'}>
                    <summary style={{ cursor: 'pointer', fontSize: '0.8rem', fontWeight: '600', color: 'var(--danger)' }}>Show what was reported</summary>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem', marginTop: '0.6rem' }}>
                      {about.map((r) => <ReportCard key={`${r.source}-${r.id}`} report={r} now={now} readOnly />)}
                    </div>
                  </details>
                )}
              </TaskCard>
            );
          })}
      </div>
    </div>
  );
}
