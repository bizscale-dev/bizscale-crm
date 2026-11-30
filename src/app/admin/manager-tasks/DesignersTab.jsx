'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { createDesignerTask, createDesignerBulkTasks } from './designerActions';
import TaskBadges from '@/components/TaskBadges';
import UrgencySelect from '@/components/UrgencySelect';
import ImageAttachField from '@/components/ImageAttachField';
import LinkList from '@/components/LinkList';
import { formatPkt } from '@/lib/formatTime';

const labelStyle = { display: 'block', marginBottom: '0.25rem', fontSize: '0.68rem', fontWeight: '600', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em' };
const inputStyle = { width: '100%', height: '2.25rem', padding: '0 0.65rem', borderRadius: '0.5rem', border: '1px solid var(--border)', backgroundColor: 'var(--background)', color: 'var(--foreground)', fontSize: '0.84rem', outline: 'none', fontFamily: 'inherit', boxSizing: 'border-box' };
const textareaStyle = { ...inputStyle, height: 'auto', padding: '0.5rem 0.65rem', resize: 'vertical' };
const primaryButtonStyle = { height: '2.25rem', padding: '0 1.1rem', backgroundColor: 'var(--primary)', color: 'white', border: 'none', borderRadius: '0.5rem', cursor: 'pointer', fontWeight: '600', fontSize: '0.84rem', whiteSpace: 'nowrap' };
const linkButtonStyle = { background: 'none', border: 'none', color: 'var(--primary)', fontSize: '0.76rem', fontWeight: '600', cursor: 'pointer', padding: 0 };
const cardStyle = { backgroundColor: 'var(--card-bg)', border: '1px solid var(--border)', borderRadius: '0.75rem', padding: '1rem 1.2rem' };
const formStyle = { display: 'flex', flexDirection: 'column', gap: '0.75rem' };
const rowStyle = { display: 'flex', gap: '0.75rem', flexWrap: 'wrap', alignItems: 'flex-start' };
const field = (grow, basis) => ({ flex: `${grow} 1 ${basis}`, minWidth: 0 });

const labelOf = (iso) => new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-GB', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
const shortLabel = (iso) => new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-GB', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' });
const shift = (iso, days) => { const d = new Date(`${iso}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + days); return d.toISOString().slice(0, 10); };
function due12h(due) {
  const m = /^(\d{1,2}):(\d{2})/.exec(due || '');
  if (!m) return due || '';
  const h = parseInt(m[1], 10);
  return `${h % 12 || 12}:${m[2]} ${h >= 12 ? 'PM' : 'AM'}`;
}

// Bottom row of both forms: who gets the task (click a name to select it) and the submit button.
function AssignBar({ designers, selected, setSelected, busy, submitLabel }) {
  const all = designers.length > 0 && designers.every((d) => selected.includes(d.id));
  const ordered = [...designers].sort((a, b) => Number(b.role === 'graphic_designer_executive') - Number(a.role === 'graphic_designer_executive'));
  return (
    <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center', borderTop: '1px solid var(--border)', paddingTop: '0.75rem' }}>
      <span style={{ ...labelStyle, marginBottom: 0, marginRight: '0.25rem' }}>Assign to</span>
      {ordered.map((d) => {
        const on = selected.includes(d.id);
        return (
          <button key={d.id} type="button" aria-pressed={on} onClick={() => setSelected((p) => (p.includes(d.id) ? p.filter((x) => x !== d.id) : [...p, d.id]))}
            style={{ padding: '0.3rem 0.8rem', borderRadius: '2rem', fontSize: '0.8rem', fontWeight: '600', cursor: 'pointer', border: `1px solid ${on ? 'var(--primary)' : 'var(--border)'}`, backgroundColor: on ? 'rgba(22, 178, 147, 0.15)' : 'transparent', color: on ? 'var(--primary)' : 'var(--foreground)' }}>
            {on ? '✓ ' : ''}{d.name}
            {d.role === 'graphic_designer_executive' && <span style={{ color: 'var(--text-muted)', fontWeight: '500' }}> · Executive</span>}
          </button>
        );
      })}
      {designers.length === 0 && <span style={{ color: 'var(--text-muted)', fontSize: '0.82rem' }}>No active Graphics Designers or Executive yet.</span>}
      {designers.length > 1 && (
        <button type="button" onClick={() => setSelected(all ? [] : designers.map((d) => d.id))} style={linkButtonStyle}>{all ? 'Clear' : 'Select all'}</button>
      )}
      <button type="submit" disabled={busy} style={{ ...primaryButtonStyle, marginLeft: 'auto', opacity: busy ? 0.6 : 1 }}>{submitLabel}</button>
    </div>
  );
}

function Notice({ message }) {
  if (!message) return null;
  return (
    <div role="status" style={{ padding: '0.5rem 0.75rem', borderRadius: '0.5rem', fontSize: '0.82rem', backgroundColor: message.error ? 'rgba(220, 38, 38, 0.1)' : 'rgba(22, 178, 147, 0.1)', color: message.error ? 'var(--danger)' : 'var(--success)' }}>
      {message.text}
    </div>
  );
}

function SingleForm({ designers }) {
  const router = useRouter();
  const [text, setText] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [dueTime, setDueTime] = useState('');
  const [urgency, setUrgency] = useState('moderate');
  const [image, setImage] = useState(null);
  const [selected, setSelected] = useState([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(null);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setMessage(null);
    const fd = new FormData();
    fd.set('task_text', text); fd.set('due_date', dueDate); fd.set('due_time', dueTime); fd.set('urgency', urgency);
    if (image) fd.set('attachment', image);
    selected.forEach((id) => fd.append('assignee_ids', id));
    const res = await createDesignerTask(fd);
    setBusy(false);
    if (res?.error) return setMessage({ error: true, text: res.error });
    setMessage({ text: `Task assigned to ${res.assignedCount} designer${res.assignedCount === 1 ? '' : 's'}.` });
    setText(''); setDueDate(''); setDueTime(''); setUrgency('moderate'); setImage(null); setSelected([]);
    router.refresh();
  };

  return (
    <form onSubmit={submit} style={formStyle}>
      <Notice message={message} />
      <textarea value={text} onChange={(e) => setText(e.target.value)} rows={2} aria-label="Task" style={textareaStyle} placeholder="Describe the design task…" />
      <div style={rowStyle}>
        <div style={field(1, '150px')}>
          <label style={labelStyle}>Due date</label>
          <input type="date" className="date-input-brand" aria-label="Due date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} onClick={(e) => e.target.showPicker?.()} style={inputStyle} />
        </div>
        <div style={field(1, '130px')}>
          <label style={labelStyle}>Due time</label>
          <input type="time" aria-label="Due time" value={dueTime} onChange={(e) => setDueTime(e.target.value)} style={inputStyle} />
        </div>
        <div style={field(1, '130px')}>
          <UrgencySelect value={urgency} onChange={setUrgency} labelStyle={labelStyle} inputStyle={inputStyle} />
        </div>
        <div style={field(2, '260px')}>
          <ImageAttachField value={image} onChange={setImage} label="Image (optional)" compact />
        </div>
      </div>
      <AssignBar designers={designers} selected={selected} setSelected={setSelected} busy={busy} submitLabel={busy ? 'Assigning…' : 'Assign task'} />
    </form>
  );
}

function BulkForm({ designers }) {
  const router = useRouter();
  const [text, setText] = useState('');
  const [dates, setDates] = useState([]);
  const [pick, setPick] = useState('');
  const [lead, setLead] = useState(2);
  const [dueTime, setDueTime] = useState('23:59');
  const [urgency, setUrgency] = useState('moderate');
  const [selected, setSelected] = useState([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(null);
  const leadDays = parseInt(lead, 10) || 0;

  const addDate = () => {
    if (!pick) return;
    setDates((prev) => (prev.includes(pick) ? prev : [...prev, pick].sort()));
    setPick('');
  };

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setMessage(null);
    const res = await createDesignerBulkTasks({ taskText: text, dates, leadDays: lead, dueTime, urgency, assigneeIds: selected });
    setBusy(false);
    if (res?.error) return setMessage({ error: true, text: res.error });
    setMessage({ text: `${res.taskCount} task${res.taskCount === 1 ? '' : 's'} created for ${res.assignedCount} designer${res.assignedCount === 1 ? '' : 's'}.` });
    setText(''); setDates([]); setSelected([]);
    router.refresh();
  };

  return (
    <form onSubmit={submit} style={formStyle}>
      <Notice message={message} />
      <textarea value={text} onChange={(e) => setText(e.target.value)} rows={2} aria-label="Task" style={textareaStyle} placeholder="Describe the task — e.g. Design the social media post for the day…" />
      <div style={rowStyle}>
        <div style={field(2, '250px')}>
          <label style={labelStyle}>Dates</label>
          <div style={{ display: 'flex', gap: '0.4rem' }}>
            <input type="date" className="date-input-brand" aria-label="Date to add" value={pick} onChange={(e) => setPick(e.target.value)} onClick={(e) => e.target.showPicker?.()}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addDate(); } }} style={{ ...inputStyle, flex: 1, minWidth: 0 }} />
            <button type="button" onClick={addDate} disabled={!pick} style={{ ...primaryButtonStyle, opacity: pick ? 1 : 0.5 }}>+ Add</button>
          </div>
        </div>
        <div style={field(1, '130px')}>
          <label style={labelStyle} title="How many days before each date the task must be finished">Due days before</label>
          <input type="number" min={0} max={30} aria-label="Finish how many days before each date" value={lead} onChange={(e) => setLead(e.target.value === '' ? '' : Math.min(30, Math.max(0, parseInt(e.target.value, 10) || 0)))} style={inputStyle} />
        </div>
        <div style={field(1, '130px')}>
          <label style={labelStyle}>Due time</label>
          <input type="time" aria-label="Due time" value={dueTime} onChange={(e) => setDueTime(e.target.value)} style={inputStyle} />
        </div>
        <div style={field(1, '130px')}>
          <UrgencySelect value={urgency} onChange={setUrgency} labelStyle={labelStyle} inputStyle={inputStyle} />
        </div>
      </div>

      {dates.length > 0 && (
        <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap', alignItems: 'center' }}>
          {dates.map((d) => (
            <span key={d} title={`${labelOf(d)} → due ${labelOf(shift(d, -leadDays))} ${due12h(dueTime)}`}
              style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', padding: '0.2rem 0.35rem 0.2rem 0.7rem', borderRadius: '2rem', border: '1px solid var(--border)', backgroundColor: 'var(--background)', fontSize: '0.78rem' }}>
              <strong>{shortLabel(d)}</strong>
              <span style={{ color: 'var(--text-muted)' }}>due {shortLabel(shift(d, -leadDays))}</span>
              <button type="button" onClick={() => setDates((p) => p.filter((x) => x !== d))} aria-label={`Remove ${d}`} style={{ background: 'none', border: 'none', color: 'var(--danger)', cursor: 'pointer', fontSize: '0.85rem', padding: '0 0.25rem' }}>✕</button>
            </span>
          ))}
          <button type="button" onClick={() => setDates([])} style={{ ...linkButtonStyle, color: 'var(--danger)' }}>Clear dates</button>
        </div>
      )}

      <AssignBar designers={designers} selected={selected} setSelected={setSelected} busy={busy} submitLabel={busy ? 'Creating…' : `Create ${dates.length || ''} task${dates.length === 1 ? '' : 's'}`} />
    </form>
  );
}

function statusOf(a) {
  if (!a.submitted_at) return { text: 'Pending', color: 'var(--text-muted)' };
  if (a.is_late) return { text: `Submitted late · ${formatPkt(a.submitted_at)}`, color: '#f59e0b' };
  return { text: `Submitted · ${formatPkt(a.submitted_at)}`, color: 'var(--success)' };
}

const APPROVAL = {
  pending: { text: 'Late — waiting for approval', color: '#f59e0b' },
  approved: { text: 'Approved', color: 'var(--success)' },
  rejected: { text: 'Not approved', color: 'var(--danger)' },
};

// One designer on one task: status, and everything they entered when marking it done.
function Submission({ assignee: a }) {
  const st = statusOf(a);
  const approval = APPROVAL[a.approval_status];
  const pictures = a.proof_urls || (a.proof_url ? [a.proof_url] : []);
  return (
    <div style={{ borderTop: '1px solid var(--border)', paddingTop: '0.6rem' }}>
      <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'baseline', fontSize: '0.78rem' }}>
        <strong>{a.name}</strong>
        <span style={{ color: st.color, fontWeight: '600' }}>{st.text}</span>
        {approval && <span style={{ color: approval.color, fontWeight: '600' }}>· {approval.text}</span>}
      </div>
      {a.submitted_at && (
        <div style={{ marginTop: '0.45rem', padding: '0.6rem 0.8rem', borderRadius: '0.5rem', backgroundColor: 'var(--background)', border: '1px solid var(--border)' }}>
          {a.submission_description?.trim()
            ? <LinkList text={a.submission_description} style={{ fontSize: '0.85rem' }} />
            : <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>No description entered.</div>}
          {a.late_reason && <div style={{ marginTop: '0.4rem', fontSize: '0.8rem', color: 'var(--text-muted)', whiteSpace: 'pre-wrap' }}>Late reason: {a.late_reason}</div>}
          {pictures.length > 0 && (
            <div style={{ marginTop: '0.5rem', display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
              {pictures.map((url, i) => (
                <a key={url} href={url} target="_blank" rel="noopener noreferrer" title="Open picture">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={url} alt={`Proof ${i + 1} from ${a.name}`} loading="lazy" style={{ display: 'block', height: '90px', maxWidth: '180px', objectFit: 'cover', borderRadius: '0.4rem', border: '1px solid var(--border)' }} />
                </a>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default function DesignersTab({ designers, tasks }) {
  const [mode, setMode] = useState('bulk');
  const [filter, setFilter] = useState('open');
  const [designerId, setDesignerId] = useState('');
  // Active designers, plus anyone else who still has tasks here (e.g. a deactivated account).
  const people = new Map(designers.map((d) => [d.id, d.name]));
  for (const t of tasks) for (const a of t.assignees) if (!people.has(a.user_id)) people.set(a.user_id, a.name);
  // With one designer picked, each task shows (and is judged by) only that designer's part.
  const mine = designerId
    ? tasks.map((t) => ({ ...t, assignees: t.assignees.filter((a) => String(a.user_id) === designerId) })).filter((t) => t.assignees.length > 0)
    : tasks;
  const isDone = (t) => t.assignees.every((a) => a.submitted_at);
  const doneCount = mine.filter(isDone).length;
  const shown = mine.filter((t) => (filter === 'all' ? true : filter === 'done' ? isDone(t) : !isDone(t)));

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
      <div style={cardStyle}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap', marginBottom: '0.75rem' }}>
          <div>
            <h2 style={{ margin: 0, fontSize: '1rem' }}>🎨 New designer task</h2>
            <p style={{ margin: '0.15rem 0 0', fontSize: '0.76rem', color: 'var(--text-muted)' }}>
              {mode === 'bulk' ? 'Each date you add becomes its own task, due a few days before that date.' : 'One task with its own deadline.'}
            </p>
          </div>
          <div style={{ display: 'inline-flex', padding: '0.2rem', gap: '0.2rem', borderRadius: '0.6rem', border: '1px solid var(--border)', backgroundColor: 'var(--background)' }}>
            {[['bulk', 'Bulk dates'], ['single', 'Single task']].map(([id, label]) => (
              <button key={id} type="button" aria-pressed={mode === id} onClick={() => setMode(id)} style={{ padding: '0.3rem 0.85rem', borderRadius: '0.45rem', fontSize: '0.78rem', fontWeight: '600', cursor: 'pointer', border: 'none', color: mode === id ? 'white' : 'var(--text-muted)', backgroundColor: mode === id ? 'var(--primary)' : 'transparent' }}>{label}</button>
            ))}
          </div>
        </div>
        {mode === 'bulk' ? <BulkForm designers={designers} /> : <SingleForm designers={designers} />}
      </div>

      <div>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem', flexWrap: 'wrap', marginBottom: '0.9rem' }}>
          <h2 style={{ margin: 0, fontSize: '1.1rem' }}>Designer &amp; Executive tasks</h2>
          <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap', alignItems: 'center' }}>
            <select value={designerId} onChange={(e) => setDesignerId(e.target.value)} aria-label="Designer" style={{ ...inputStyle, width: 'auto', padding: '0.35rem 0.7rem', fontSize: '0.82rem', marginRight: '0.4rem' }}>
              <option value="">All designers</option>
              {[...people.entries()].map(([id, name]) => <option key={id} value={id}>{name}</option>)}
            </select>
            {[['open', `Open (${mine.length - doneCount})`], ['done', `Completed (${doneCount})`], ['all', `All (${mine.length})`]].map(([id, label]) => (
              <button key={id} type="button" onClick={() => setFilter(id)} style={{ padding: '0.3rem 0.9rem', borderRadius: '2rem', fontSize: '0.78rem', fontWeight: '600', cursor: 'pointer', border: '1px solid var(--primary)', color: filter === id ? 'white' : 'var(--primary)', backgroundColor: filter === id ? 'var(--primary)' : 'transparent' }}>{label}</button>
            ))}
          </div>
        </div>
        {shown.length === 0 ? (
          <p style={{ color: 'var(--text-muted)', margin: 0 }}>No designer tasks here.</p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            {shown.slice(0, 150).map((t) => (
              <div key={t.id} style={{ border: '1px solid var(--border)', borderRadius: '0.75rem', padding: '1rem 1.25rem', backgroundColor: 'var(--card-bg)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: '1rem', alignItems: 'flex-start' }}>
                  <div style={{ fontSize: '0.92rem', whiteSpace: 'pre-wrap' }}><TaskBadges urgency={t.urgency} isDefault={false} bySelf={t.assignees.some((a) => a.role === 'graphic_designer_executive' && a.user_id === t.created_by)} />{t.task_text}</div>
                  <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', whiteSpace: 'nowrap', textAlign: 'right' }}>Due {t.due_date} {due12h(t.due_time)}</div>
                </div>
                <div style={{ marginTop: '0.7rem', display: 'flex', flexDirection: 'column', gap: '0.7rem' }}>
                  {t.assignees.map((a) => <Submission key={a.id} assignee={a} />)}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
