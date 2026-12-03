'use client';

import { useQaView } from '@/components/qa/QaView';

import { useState } from 'react';
import Linkify from '../Linkify';
import { cardStyle, formatMonth } from '../qaStyles';
import { quickBtn, inputStyle, labelStyle, th, td } from '../QaStatsShared';
import Submission, { due12h } from '@/components/designers/Submission';
import TaskBadges from '@/components/TaskBadges';
import { isPastDue } from '@/lib/formatTime';
import { ReportForm, ReportCard } from '../web-developer/WebDeveloperView';
import { reportDesignerTask } from './actions';

const muted = { fontSize: '0.78rem', color: 'var(--text-muted)' };
const ROLE_LABELS = { graphic_designer_executive: 'Graphic Designer Executive', graphic_designer: 'Graphics Designer' };
const PAGE = 100;

const FILTERS = [
  { key: 'all', label: 'Tasks', color: 'var(--foreground)', match: () => true },
  { key: 'done', label: 'Done', color: 'var(--primary)', match: (t) => !!t.submitted_at },
  { key: 'pending', label: 'Not done', color: '#f59e0b', match: (t) => !t.submitted_at },
  { key: 'late', label: 'Done late', color: '#f59e0b', match: (t) => !!t.submitted_at && !!t.is_late },
  { key: 'pass', label: 'Passed', color: 'var(--success)', match: (t) => !!t.submitted_at && t.check_status === 'pass' },
  { key: 'fail', label: 'Failed', color: 'var(--danger)', match: (t) => !!t.submitted_at && t.check_status === 'fail' },
  { key: 'reported', label: 'Reported by QA', color: 'var(--danger)', match: (t) => t.reports.length > 0 },
];

const assigner = (t) => (t.created_by === t.user_id ? 'Self' : t.assigned_by_role === 'admin' ? 'Admin' : t.assigned_by || '—');

function Chip({ label, color }) {
  return <span style={{ fontSize: '0.7rem', fontWeight: '700', color, border: `1px solid ${color}`, padding: '0.1rem 0.55rem', borderRadius: '1rem', whiteSpace: 'nowrap' }}>{label}</span>;
}

const reportButton = { padding: '0.35rem 0.9rem', backgroundColor: 'transparent', color: 'var(--danger)', border: '1px solid var(--danger)', borderRadius: '0.5rem', cursor: 'pointer', fontWeight: '600', fontSize: '0.78rem' };

function TaskCard({ task: t, now }) {
  const [reporting, setReporting] = useState(false);
  const [sent, setSent] = useState('');
  const { readOnly } = useQaView();
  return (
    <div data-task={t.id} style={{ ...cardStyle, padding: '1rem 1.25rem', display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.75rem', flexWrap: 'wrap', alignItems: 'flex-start' }}>
        <div style={{ fontSize: '0.9rem', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', flex: 1, minWidth: '240px' }}>
          <TaskBadges urgency={t.urgency} bySelf={t.created_by === t.user_id} byQa={t.assigned_by_role === 'qa'} /><Linkify text={t.task_text} />
        </div>
        <span style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
          {t.check_status === 'pass' && !!t.submitted_at && <Chip label={`Passed by ${t.checked_by_name || '—'}`} color="var(--success)" />}
          {t.check_status === 'fail' && !!t.submitted_at && <Chip label={`Failed by ${t.checked_by_name || '—'}`} color="var(--danger)" />}
          {!t.submitted_at && isPastDue(t.due_date, t.due_time, now) && <Chip label="Past due" color="var(--danger)" />}
        </span>
      </div>
      <div style={muted}>Assigned by {assigner(t)} · due {t.due_date} {due12h(t.due_time)}</div>
      {t.attachment_url && (
        <a href={t.attachment_url} target="_blank" rel="noopener noreferrer" style={{ fontSize: '0.8rem', color: 'var(--primary)', fontWeight: '600', alignSelf: 'flex-start' }}>🖼 Picture attached to the task</a>
      )}
      <Submission assignee={t} />
      <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'center', flexWrap: 'wrap' }}>
        {!readOnly && !reporting && <button type="button" style={reportButton} onClick={() => { setReporting(true); setSent(''); }}>🚩 Report</button>}
        {sent && <span role="status" style={{ fontSize: '0.8rem', color: 'var(--success)', fontWeight: '600' }}>{sent}</span>}
      </div>
      {reporting && (
        <ReportForm developers={[]} task={{ user_id: t.user_id, assignee_id: t.id }} action={reportDesignerTask}
          onDone={(message) => { setReporting(false); setSent(message); }} />
      )}
      {t.reports.length > 0 && (
        <details>
          <summary style={{ cursor: 'pointer', fontSize: '0.8rem', fontWeight: '600', color: 'var(--danger)' }}>
            {t.reports.length} QA report{t.reports.length === 1 ? '' : 's'} on this task
          </summary>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem', marginTop: '0.6rem' }}>
            {t.reports.map((r) => <ReportCard key={r.id} report={r} now={now} readOnly={readOnly} fixLabel="Their fix" />)}
          </div>
        </details>
      )}
    </div>
  );
}

export default function DesignersView({ people, tasks, today }) {
  const thisMonth = today.slice(0, 7);
  const monthOf = (t) => String(t.due_date).slice(0, 7);
  const withData = new Set(tasks.map(monthOf));
  const months = [...new Set([thisMonth, ...withData])].sort().reverse();
  // Open on the current month, or on the latest one with tasks while the current month is still empty.
  const [month, setMonth] = useState(() => (withData.has(thisMonth) ? thisMonth : months.find((m) => m < thisMonth) || thisMonth));
  const [personId, setPersonId] = useState('');
  const [filter, setFilter] = useState('all');
  const [limit, setLimit] = useState(PAGE);
  const [now] = useState(() => Date.now());

  const inMonth = tasks.filter((t) => !month || monthOf(t) === month);
  const mine = inMonth.filter((t) => !personId || String(t.user_id) === personId);
  const current = FILTERS.find((f) => f.key === filter);
  const listed = mine.filter(current.match);
  const period = month ? formatMonth(month) : 'All months';
  const pick = (id) => { setPersonId(id); setLimit(PAGE); };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: '1rem', flexWrap: 'wrap', alignItems: 'flex-end' }}>
        <div>
          <h1 style={{ fontSize: '1.5rem', margin: '0 0 0.35rem' }}>Designers</h1>
          <p style={{ ...muted, fontSize: '0.875rem', margin: 0 }}>Every task of the Graphic Designer Executive and the Graphics Designers, with what they submitted.</p>
        </div>
        <div>
          <label style={labelStyle} htmlFor="design-month">Month</label>
          <select id="design-month" value={month} onChange={(e) => { setMonth(e.target.value); setLimit(PAGE); }} style={{ ...inputStyle, minWidth: '190px' }}>
            {months.map((m) => <option key={m} value={m}>{formatMonth(m)}</option>)}
            <option value="">All months</option>
          </select>
        </div>
      </div>

      <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
        <button type="button" style={quickBtn(!personId)} onClick={() => pick('')}>Everyone</button>
        {people.map((p) => (
          <button key={p.id} type="button" style={quickBtn(personId === String(p.id))} onClick={() => pick(String(p.id))}>
            {p.name}{p.role === 'graphic_designer_executive' ? ' · Executive' : ''}
          </button>
        ))}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '0.75rem' }}>
        {FILTERS.map((f) => (
          <button key={f.key} type="button" data-count={f.label} aria-pressed={filter === f.key} onClick={() => { setFilter(f.key); setLimit(PAGE); }} style={{
            textAlign: 'left', padding: '0.8rem 1rem', borderRadius: '0.6rem', cursor: 'pointer', fontFamily: 'inherit', color: 'var(--foreground)',
            backgroundColor: filter === f.key ? 'var(--card-bg)' : 'var(--background)', border: `1px solid ${filter === f.key ? f.color : 'var(--border)'}`,
            boxShadow: filter === f.key ? `0 0 0 1px ${f.color}` : 'none',
          }}>
            <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.02em' }}>{f.label}</div>
            <div style={{ fontSize: '1.45rem', fontWeight: '700', color: f.color }}>{mine.filter(f.match).length}</div>
          </button>
        ))}
      </div>

      <div style={cardStyle}>
        <h2 style={{ fontSize: '1.05rem', margin: '0 0 0.75rem' }}>By person — {period}</h2>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead><tr>{['Person', ...FILTERS.map((f) => f.label)].map((h) => <th key={h} style={th}>{h}</th>)}</tr></thead>
            <tbody>
              {people.map((p) => {
                const own = inMonth.filter((t) => t.user_id === p.id);
                return (
                  <tr key={p.id} onClick={() => pick(String(p.id))} style={{ cursor: 'pointer' }}>
                    <td style={td}><strong>{p.name}</strong> <span style={muted}>· {ROLE_LABELS[p.role]}</span></td>
                    {/* Only Graphics Designers' tasks are marked Pass / Fail. */}
                    {FILTERS.map((f) => (
                      <td key={f.key} style={td}>{p.role === 'graphic_designer_executive' && (f.key === 'pass' || f.key === 'fail') ? '—' : own.filter(f.match).length}</td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      <h2 style={{ fontSize: '1.05rem', margin: '0.25rem 0 0' }}>{current.label} · {period} ({listed.length})</h2>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
        {listed.length === 0 && <div style={cardStyle}><p style={{ ...muted, margin: 0 }}>No tasks here.</p></div>}
        {listed.slice(0, limit).map((t) => <TaskCard key={t.id} task={t} now={now} />)}
        {listed.length > limit && (
          <button type="button" style={{ ...quickBtn(true), alignSelf: 'center' }} onClick={() => setLimit((n) => n + PAGE)}>Show more ({listed.length - limit} left)</button>
        )}
      </div>
    </div>
  );
}
