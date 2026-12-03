'use client';

import { useQaView } from '@/components/qa/QaView';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import Linkify from '../Linkify';
import { cardStyle, StatPill } from '../qaStyles';
import { DateRangeControls, quickBtn, StatusChip, labelStyle, inputStyle, th, td } from '../QaStatsShared';
import { inRange, isOverdue } from '../statsUtils';
import { SeverityBadge } from '@/components/QaManualDetails';
import ImagePicker from '@/components/taskcheck/ImagePicker';
import FixImages from '@/components/FixImages';
import TaskBadges from '@/components/TaskBadges';
import { formatPkt, pktDay } from '@/lib/formatTime';
import { reportWebDeveloper } from './actions';

export const ROLE_LABELS = { web_developer_executive: 'Web Developer Executive', web_seo_manager: 'Web SEO Manager', qa: 'QA', admin: 'Admin', graphic_designer_executive: 'Graphic Designer Executive' };
const muted = { fontSize: '0.78rem', color: 'var(--text-muted)' };
const text = { fontSize: '0.88rem', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' };
const primary = { padding: '0.55rem 1.2rem', backgroundColor: 'var(--primary)', color: 'white', border: 'none', borderRadius: '0.5rem', cursor: 'pointer', fontWeight: '600', fontSize: '0.85rem' };
const danger = { padding: '0.35rem 0.9rem', backgroundColor: 'transparent', color: 'var(--danger)', border: '1px solid var(--danger)', borderRadius: '0.5rem', cursor: 'pointer', fontWeight: '600', fontSize: '0.78rem' };

function Chip({ label, color }) {
  return <span style={{ fontSize: '0.7rem', fontWeight: '700', color, border: `1px solid ${color}`, padding: '0.1rem 0.55rem', borderRadius: '1rem', whiteSpace: 'nowrap' }}>{label}</span>;
}

// Where a report stands; team reports have no deadline, QA's own can be overdue.
const statusKey = (r, now) => (r.status === 'resolved' ? 'resolved' : r.status === 'pending_review' ? 'review' : r.source === 'qa' && isOverdue(r, now) ? 'overdue' : 'open');

export function ReportForm({ developers, developerId, task, onDone, action = reportWebDeveloper }) {
  const router = useRouter();
  const [userId, setUserId] = useState(String(task?.user_id || developerId || developers[0]?.id || ''));
  const [description, setDescription] = useState('');
  const [severity, setSeverity] = useState('medium');
  const [link, setLink] = useState('');
  const [days, setDays] = useState(5);
  const [screenshot, setScreenshot] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const result = await action({ userId, assigneeId: task?.assignee_id, description, severity, link, screenshot, resolveDays: days });
    setBusy(false);
    if (result?.error) return setError(result.error);
    router.refresh();
    onDone(`Report sent to ${result.name} — to be resolved within ${result.days} working day${result.days === 1 ? '' : 's'}.`);
  };

  return (
    <form onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', marginTop: '0.75rem', padding: '0.9rem', border: '1px solid var(--danger)', borderRadius: '0.6rem', backgroundColor: 'var(--background)' }}>
      {!task && developers.length > 1 && (
        <div>
          <label style={labelStyle}>Web Developer</label>
          <select value={userId} onChange={(e) => setUserId(e.target.value)} style={inputStyle}>{developers.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select>
        </div>
      )}
      <textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={3} aria-label="What is wrong" placeholder="What is wrong?" style={{ ...inputStyle, width: '100%', resize: 'vertical' }} />
      <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
        <div><label style={labelStyle}>Severity</label>
          <select value={severity} onChange={(e) => setSeverity(e.target.value)} aria-label="Severity" style={inputStyle}><option value="high">High</option><option value="medium">Medium</option><option value="low">Low</option></select></div>
        <div><label style={labelStyle}>Days to resolve</label>
          <input type="number" min={1} max={365} value={days} onChange={(e) => setDays(e.target.value)} aria-label="Days to resolve" style={{ ...inputStyle, width: '120px' }} /></div>
        <div style={{ flex: 1, minWidth: '220px' }}><label style={labelStyle}>Link (optional)</label>
          <input value={link} onChange={(e) => setLink(e.target.value)} aria-label="Link" placeholder="https://…" style={{ ...inputStyle, width: '100%' }} /></div>
      </div>
      <div><label style={labelStyle}>Picture (optional)</label><ImagePicker value={screenshot} onChange={setScreenshot} /></div>
      {error && <div role="alert" style={{ fontSize: '0.82rem', color: 'var(--danger)' }}>{error}</div>}
      <div style={{ display: 'flex', gap: '0.5rem' }}>
        <button type="submit" disabled={busy} style={{ ...primary, backgroundColor: 'var(--danger)', opacity: busy ? 0.6 : 1 }}>{busy ? 'Sending…' : 'Send report'}</button>
        <button type="button" onClick={() => onDone('')} style={{ ...danger, color: 'var(--foreground)', borderColor: 'var(--border)' }}>Cancel</button>
      </div>
    </form>
  );
}

export function ReportCard({ report: r, now, developerName, readOnly = false, fixLabel = 'Developer’s fix' }) {
  const isQa = r.source === 'qa';
  const about = isQa ? r.title || r.web_client_name : r.task_text;
  return (
    <div style={{ ...cardStyle, padding: '1rem 1.25rem' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.75rem', flexWrap: 'wrap', alignItems: 'center', marginBottom: '0.5rem' }}>
        <span style={muted}>
          <strong style={{ color: 'var(--foreground)' }}>{r.by_name || 'Removed user'}</strong> · {ROLE_LABELS[r.by_role] || r.by_role} · {formatPkt(r.created_at)}{developerName ? ` · on ${developerName}` : ''}
        </span>
        <span style={{ display: 'flex', gap: '0.4rem', alignItems: 'center' }}>
          {isQa && <SeverityBadge severity={r.severity} />}
          {r.rejection_count > 0 && <Chip label={`Sent back ${r.rejection_count}×`} color="var(--danger)" />}
          {!isQa && r.status === 'pending_review' ? <Chip label="Awaiting check" color="#3b82f6" /> : <StatusChip status={statusKey(r, now)} />}
        </span>
      </div>
      {about && <div style={{ ...text, fontWeight: '600' }}><Linkify text={about} /></div>}
      {(isQa ? r.note : r.comment) && <div style={{ ...text, marginTop: '0.3rem' }}><Linkify text={isQa ? r.note : r.comment} /></div>}
      {(isQa ? r.page_url : r.link) && <div style={{ ...text, marginTop: '0.3rem' }}><Linkify text={isQa ? r.page_url : r.link} /></div>}
      {!!r.has_image && (
        <a href={`/api/${isQa ? 'qa-report-screenshot' : 'task-check-report-image'}/${r.id}`} target="_blank" rel="noopener noreferrer" style={{ display: 'inline-block', marginTop: '0.5rem' }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`/api/${isQa ? 'qa-report-screenshot' : 'task-check-report-image'}/${r.id}`} alt="Reported problem" loading="lazy" style={{ display: 'block', maxHeight: '200px', maxWidth: '100%', borderRadius: '0.5rem', border: '1px solid var(--border)' }} />
        </a>
      )}
      {r.resolution_note && (
        <div style={{ marginTop: '0.7rem', padding: '0.6rem 0.8rem', borderLeft: '3px solid var(--success)', backgroundColor: 'var(--background)', borderRadius: '0 0.5rem 0.5rem 0' }}>
          <div style={{ ...muted, marginBottom: '0.2rem' }}>{fixLabel}{r.resolved_at ? ` · ${formatPkt(r.resolved_at)}` : ''}</div>
          <div style={text}><Linkify text={r.resolution_note} /></div>
          <FixImages base={isQa ? '/api/qa-report-fix-image' : '/api/task-check-fix-image'} id={r.id} count={r.fix_count} maxHeight="180px" />
        </div>
      )}
      {!readOnly && isQa && r.status === 'pending_review' && <div style={{ marginTop: '0.6rem', fontSize: '0.8rem' }}><Link href="/qa/reports" style={{ color: 'var(--primary)', fontWeight: '600' }}>Confirm or reject this fix on Reports →</Link></div>}
    </div>
  );
}

export function TaskCard({ task, developers, qaCount, teamCount, developerName, readOnly = false, children }) {
  const [reporting, setReporting] = useState(false);
  const [sent, setSent] = useState('');
  const pictures = task.has_proof ? Array.from({ length: 1 + (task.extra_count || 0) }, (_, i) => `/api/task-proof/${task.assignee_id}${i ? `?i=${i}` : ''}`) : [];
  return (
    <div data-task={task.assignee_id} style={{ ...cardStyle, padding: '1rem 1.25rem' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.75rem', flexWrap: 'wrap', alignItems: 'flex-start' }}>
        <div style={{ ...text, flex: 1, minWidth: '240px' }}><TaskBadges urgency={task.urgency} /><Linkify text={task.task_text} /></div>
        <span style={{ display: 'flex', gap: '0.4rem', alignItems: 'center', flexWrap: 'wrap' }}>
          {!task.submitted_at ? <Chip label="Not submitted" color="#f59e0b" />
            : task.check_status === 'pass' ? <Chip label={`Passed by ${task.checked_by_name || '—'}`} color="var(--success)" />
              : task.check_status === 'fail' ? <Chip label={`Failed by ${task.checked_by_name || '—'}`} color="var(--danger)" />
                : <Chip label="Not checked" color="var(--text-muted)" />}
          {!!task.is_late && <Chip label="Late" color="#f59e0b" />}
        </span>
      </div>
      <div style={{ ...muted, marginTop: '0.35rem' }}>
        {developerName ? `${developerName} · ` : ''}Assigned by {task.assigned_by || '—'} · due {task.due_date} {task.due_time}{task.submitted_at ? ` · submitted ${formatPkt(task.submitted_at)}` : ''}
      </div>
      {task.submission_description && <div style={{ ...text, marginTop: '0.6rem', padding: '0.55rem 0.75rem', border: '1px solid var(--border)', borderRadius: '0.5rem', backgroundColor: 'var(--background)' }}><Linkify text={task.submission_description} /></div>}
      {task.late_reason && <div style={{ ...muted, marginTop: '0.3rem' }}>Late reason: {task.late_reason}</div>}
      {pictures.length > 0 && (
        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', marginTop: '0.6rem' }}>
          {pictures.map((url, i) => (
            <a key={url} href={url} target="_blank" rel="noopener noreferrer">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={url} alt={`Proof ${i + 1}`} loading="lazy" style={{ display: 'block', height: '90px', maxWidth: '180px', objectFit: 'cover', borderRadius: '0.4rem', border: '1px solid var(--border)' }} />
            </a>
          ))}
        </div>
      )}
      <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'center', flexWrap: 'wrap', marginTop: '0.7rem' }}>
        {!readOnly && !reporting && <button type="button" style={danger} onClick={() => { setReporting(true); setSent(''); }}>🚩 Report</button>}
        {teamCount > 0 && <span style={muted}>{teamCount} report{teamCount === 1 ? '' : 's'} by the team</span>}
        {qaCount > 0 && <span style={{ ...muted, color: 'var(--danger)' }}>{qaCount} QA report{qaCount === 1 ? '' : 's'}</span>}
        {sent && <span role="status" style={{ fontSize: '0.8rem', color: 'var(--success)', fontWeight: '600' }}>{sent}</span>}
      </div>
      {reporting && <ReportForm developers={developers} task={task} onDone={(message) => { setReporting(false); setSent(message); }} />}
      {children}
    </div>
  );
}

export default function WebDeveloperView({ developers, tasks, checks, reports, today }) {
  const [developerId, setDeveloperId] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [tab, setTab] = useState('reports');
  const [by, setBy] = useState('');
  const { readOnly } = useQaView();
  const [reporting, setReporting] = useState(false);
  const [sent, setSent] = useState('');
  const [now] = useState(() => Date.now());

  const mine = (row) => !developerId || String(row.user_id) === developerId;
  const during = (stamp) => inRange(pktDay(stamp), from, to);
  // A task counts on the day it was submitted, or on its due day while it is still open.
  const shownTasks = tasks.filter((t) => mine(t) && (t.submitted_at ? during(t.submitted_at) : inRange(t.due_date, from, to)));
  const shownReports = reports.filter((r) => mine(r) && during(r.created_at));
  const shownChecks = checks.filter((c) => mine(c) && during(c.checked_at));
  const listed = shownReports.filter((r) => !by || String(r.by_id) === by);

  // One row per person who reported or checked.
  const people = new Map();
  const person = (id, name, role) => {
    if (!people.has(id)) people.set(id, { id, name: name || 'Removed user', role, total: 0, open: 0, review: 0, resolved: 0, back: 0, pass: 0, fail: 0 });
    return people.get(id);
  };
  for (const r of shownReports) {
    const p = person(r.by_id, r.by_name, r.by_role);
    p.total += 1;
    p[r.status === 'resolved' ? 'resolved' : r.status === 'pending_review' ? 'review' : 'open'] += 1;
    p.back += r.rejection_count || 0;
  }
  for (const c of shownChecks) person(c.checked_by, c.by_name, c.by_role)[c.status] += 1;
  const rows = [...people.values()].sort((a, b) => b.total - a.total || b.pass + b.fail - (a.pass + a.fail));

  const submitted = shownTasks.filter((t) => t.submitted_at);
  const count = (status) => shownReports.filter((r) => r.status === status).length;
  const nameOf = (id) => (developers.length > 1 ? developers.find((d) => d.id === id)?.name : '');

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: '1rem', flexWrap: 'wrap', alignItems: 'flex-start' }}>
        <div>
          <h1 style={{ fontSize: '1.5rem', margin: '0 0 0.35rem' }}>Web Developer</h1>
          <p style={{ ...muted, fontSize: '0.875rem', margin: 0 }}>
            {developers.map((d) => d.name).join(', ') || 'No active Web Developer'} — tasks, checks and reports by the Web Developer Executive, the Web SEO managers and QA.
          </p>
        </div>
        {!readOnly && developers.length > 0 && !reporting && <button type="button" style={{ ...primary, backgroundColor: 'var(--danger)' }} onClick={() => { setReporting(true); setSent(''); }}>🚩 Report the Web Developer</button>}
      </div>
      {sent && <div role="status" style={{ color: 'var(--success)', fontWeight: '600', fontSize: '0.875rem' }}>{sent}</div>}
      {reporting && <ReportForm developers={developers} developerId={developerId} onDone={(message) => { setReporting(false); setSent(message); }} />}

      <div style={{ ...cardStyle, display: 'flex', flexDirection: 'column', gap: '1rem' }}>
        {developers.length > 1 && (
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            <button type="button" style={quickBtn(!developerId)} onClick={() => setDeveloperId('')}>All developers</button>
            {developers.map((d) => <button key={d.id} type="button" style={quickBtn(developerId === String(d.id))} onClick={() => setDeveloperId(String(d.id))}>{d.name}</button>)}
          </div>
        )}
        <DateRangeControls from={from} to={to} setFrom={setFrom} setTo={setTo} today={today} allowAllTime />
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '1rem' }}>
        <StatPill label="Tasks submitted" value={submitted.length} color="var(--primary)" />
        <StatPill label="Not submitted" value={shownTasks.length - submitted.length} color="#f59e0b" />
        <StatPill label="Passed" value={shownChecks.filter((c) => c.status === 'pass').length} color="var(--success)" />
        <StatPill label="Failed" value={shownChecks.filter((c) => c.status === 'fail').length} color="var(--danger)" />
        <StatPill label="Reports" value={shownReports.length} color="var(--foreground)" />
        <StatPill label="Open" value={count('open')} color="#f59e0b" />
        <StatPill label="Waiting to be confirmed" value={count('pending_review')} color="#3b82f6" />
        <StatPill label="Resolved" value={count('resolved')} color="var(--success)" />
      </div>

      <div style={cardStyle}>
        <h2 style={{ fontSize: '1.05rem', margin: '0 0 0.75rem' }}>Who reported and checked</h2>
        {rows.length === 0 ? <p style={{ ...muted, margin: 0 }}>No reports or checks in this period.</p> : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead><tr>{['Person', 'Reports', 'Open', 'To confirm', 'Resolved', 'Sent back', 'Passed', 'Failed'].map((h) => <th key={h} style={th}>{h}</th>)}</tr></thead>
              <tbody>
                {rows.map((p) => (
                  <tr key={p.id} onClick={() => { setBy(String(p.id)); setTab('reports'); }} style={{ cursor: 'pointer' }}>
                    <td style={td}><strong>{p.name}</strong> <span style={muted}>· {ROLE_LABELS[p.role] || p.role}</span></td>
                    <td style={td}><strong>{p.total}</strong></td>
                    <td style={{ ...td, color: p.open ? '#f59e0b' : undefined }}>{p.open}</td>
                    <td style={{ ...td, color: p.review ? '#3b82f6' : undefined }}>{p.review}</td>
                    <td style={{ ...td, color: 'var(--success)' }}>{p.resolved}</td>
                    <td style={{ ...td, color: p.back ? 'var(--danger)' : undefined }}>{p.back}</td>
                    <td style={td}>{p.pass}</td>
                    <td style={{ ...td, color: p.fail ? 'var(--danger)' : undefined }}>{p.fail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
        <button type="button" style={quickBtn(tab === 'reports')} onClick={() => setTab('reports')}>Reports ({listed.length})</button>
        <button type="button" style={quickBtn(tab === 'tasks')} onClick={() => setTab('tasks')}>Tasks ({shownTasks.length})</button>
        {tab === 'reports' && by && <button type="button" style={quickBtn(true)} onClick={() => setBy('')}>By {people.get(Number(by))?.name || 'one person'} ✕</button>}
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
        {tab === 'reports'
          ? (listed.length ? listed.map((r) => <ReportCard key={`${r.source}-${r.id}`} report={r} now={now} readOnly={readOnly} developerName={nameOf(r.user_id)} />)
            : <div style={cardStyle}><p style={{ ...muted, margin: 0 }}>No reports here.</p></div>)
          : (shownTasks.length ? shownTasks.map((t) => (
            <TaskCard key={t.assignee_id} task={t} readOnly={readOnly} developers={developers} developerName={nameOf(t.user_id)}
              teamCount={reports.filter((r) => r.source === 'team' && r.task_id === t.task_id && r.user_id === t.user_id).length}
              qaCount={reports.filter((r) => r.source === 'qa' && r.dev_assignee_id === t.assignee_id).length} />
          )) : <div style={cardStyle}><p style={{ ...muted, margin: 0 }}>No tasks in this period.</p></div>)}
      </div>
    </div>
  );
}
