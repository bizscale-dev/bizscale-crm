'use client';

import { useQaView } from '@/components/qa/QaView';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { createQaTask, cancelScheduledQaTask } from './actions';
import { ROLE_GROUPS, ROLE_LABELS } from './roles';
import TaskBadges from '@/components/TaskBadges';
import UrgencySelect from '@/components/UrgencySelect';
import { formatPkt, pktDay, dayLabel, todayPkt } from '@/lib/formatTime';

const cardStyle = { backgroundColor: 'var(--card-bg)', border: '1px solid var(--border)', borderRadius: '0.75rem', padding: '1.5rem' };
const labelStyle = { display: 'block', marginBottom: '0.4rem', fontSize: '0.75rem', fontWeight: '600', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.02em' };
const inputStyle = { width: '100%', padding: '0.6rem 0.85rem', borderRadius: '0.5rem', border: '1px solid var(--border)', backgroundColor: 'var(--background)', color: 'var(--foreground)', fontSize: '0.9rem', outline: 'none', boxSizing: 'border-box', fontFamily: 'inherit' };

function formatDue12h(due) {
  const m = /^(\d{1,2}):(\d{2})/.exec(due || '');
  if (!m) return due || '';
  const h = parseInt(m[1], 10);
  return `${h % 12 || 12}:${m[2]} ${h >= 12 ? 'PM' : 'AM'}`;
}

function TaskCard({ task }) {
  const [open, setOpen] = useState(false);
  const done = task.assignees.filter((a) => a.submitted_at).length;
  return (
    <div style={{ border: '1px solid var(--border)', borderRadius: '0.75rem', padding: '1rem 1.25rem', backgroundColor: 'var(--card-bg)' }}>
      <div
        role="button" tabIndex={0} aria-expanded={open}
        onClick={() => setOpen(!open)}
        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setOpen(!open); } }}
        style={{ display: 'flex', justifyContent: 'space-between', gap: '1rem', cursor: 'pointer', alignItems: 'flex-start' }}
      >
        <span style={{ color: 'var(--text-muted)', fontSize: '0.8rem', lineHeight: '1.4rem', flexShrink: 0 }}>{open ? '▾' : '▸'}</span>
        <div style={{ fontSize: '0.92rem', flex: 1, minWidth: 0, ...(open ? { whiteSpace: 'pre-wrap' } : { display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }) }}>
          <TaskBadges urgency={task.urgency} isDefault={false} />{task.task_text}
        </div>
        <div style={{ textAlign: 'right', flexShrink: 0, fontSize: '0.75rem', color: 'var(--text-muted)' }}>
          <div>Due {task.due_date} {formatDue12h(task.due_time)}</div>
          <div style={{ color: done === task.assignees.length ? 'var(--success)' : '#f59e0b', fontWeight: '600' }}>{done}/{task.assignees.length} submitted</div>
        </div>
      </div>
      {open && (
        <div style={{ marginTop: '0.9rem', paddingTop: '0.9rem', borderTop: '1px solid var(--border)', display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
          {task.assignees.map((a) => (
            <div key={a.id} style={{ fontSize: '0.85rem' }}>
              <div style={{ display: 'flex', gap: '0.6rem', alignItems: 'baseline', flexWrap: 'wrap' }}>
                <strong>{a.name}</strong>
                <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>{ROLE_LABELS[a.role] || a.role}</span>
                {a.submitted_at ? (
                  <span style={{ fontSize: '0.72rem', fontWeight: '600', color: a.is_late ? '#f59e0b' : 'var(--success)' }}>
                    Submitted {formatPkt(a.submitted_at)}{a.is_late ? ' · late' : ''}
                  </span>
                ) : (
                  <span style={{ fontSize: '0.72rem', fontWeight: '600', color: 'var(--text-muted)' }}>Pending</span>
                )}
              </div>
              {a.submitted_at && a.description && (
                <div style={{ marginTop: '0.25rem', padding: '0.5rem 0.75rem', backgroundColor: 'var(--background)', border: '1px solid var(--border)', borderRadius: '0.4rem', whiteSpace: 'pre-wrap' }}>{a.description}</div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// Today / tomorrow as Pakistan calendar dates, for the schedule picker.
const pktDate = (daysAhead = 0) => pktDay(new Date(Date.now() + daysAhead * 86400000).toISOString());

// A task waiting for its scheduled time.
function ScheduledCard({ item }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const { readOnly } = useQaView();
  const cancel = async () => {
    if (!confirm('Cancel this scheduled task? It will not be sent.')) return;
    setBusy(true);
    const result = await cancelScheduledQaTask(item.id);
    setBusy(false);
    if (result?.error) setError(result.error);
    router.refresh();
  };
  const failed = item.status === 'failed';
  return (
    <div style={{ border: `1px dashed ${failed ? 'var(--danger)' : 'var(--primary)'}`, borderRadius: '0.75rem', padding: '0.9rem 1.25rem', backgroundColor: 'var(--card-bg)' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: '1rem', flexWrap: 'wrap', alignItems: 'flex-start' }}>
        <div style={{ flex: 1, minWidth: '220px' }}>
          <div style={{ fontSize: '0.8rem', fontWeight: '700', color: failed ? 'var(--danger)' : 'var(--primary)', marginBottom: '0.35rem' }}>
            {failed ? 'Not sent' : `🕒 Will be assigned ${formatPkt(item.release_at)}`}
          </div>
          <div style={{ fontSize: '0.92rem', whiteSpace: 'pre-wrap' }}><TaskBadges urgency={item.urgency} isDefault={false} />{item.task_text}</div>
          <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: '0.35rem' }}>
            To {item.people.join(', ')} · due {item.due_date} {formatDue12h(item.due_time)}
          </div>
          {item.error && <div style={{ fontSize: '0.78rem', color: 'var(--danger)', marginTop: '0.25rem' }}>{item.error}</div>}
          {error && <div role="alert" style={{ fontSize: '0.78rem', color: 'var(--danger)', marginTop: '0.25rem' }}>{error}</div>}
        </div>
        {!readOnly && (<button type="button" onClick={cancel} disabled={busy} style={{ padding: '0.35rem 0.9rem', borderRadius: '0.5rem', border: '1px solid var(--danger)', backgroundColor: 'transparent', color: 'var(--danger)', fontSize: '0.78rem', fontWeight: '600', cursor: 'pointer', opacity: busy ? 0.6 : 1 }}>
          {failed ? 'Remove' : 'Cancel'}
        </button>)}
      </div>
    </div>
  );
}

export default function AssignTasksClient({ people, tasks, scheduled = [] }) {
  const router = useRouter();
  const { readOnly } = useQaView();
  const [taskText, setTaskText] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [dueTime, setDueTime] = useState('');
  const [urgency, setUrgency] = useState('moderate');
  const [selected, setSelected] = useState([]);
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState(null);
  const [later, setLater] = useState(false);
  const [assignDate, setAssignDate] = useState('');
  const [assignTime, setAssignTime] = useState('09:00');

  const groups = ROLE_GROUPS
    .map((g) => ({ ...g, people: people.filter((p) => g.roles.includes(p.role)) }))
    .filter((g) => g.people.length > 0);

  const toggle = (id) => setSelected((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  const toggleGroup = (g) => {
    const ids = g.people.map((p) => p.id);
    const all = ids.every((id) => selected.includes(id));
    setSelected((prev) => (all ? prev.filter((id) => !ids.includes(id)) : [...new Set([...prev, ...ids])]));
  };

  const submit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setMessage(null);
    const formData = new FormData();
    formData.set('task_text', taskText);
    formData.set('due_date', dueDate);
    formData.set('due_time', dueTime);
    formData.set('urgency', urgency);
    selected.forEach((id) => formData.append('assignee_ids', id));
    if (later) {
      formData.set('schedule', '1');
      formData.set('assign_date', assignDate);
      formData.set('assign_time', assignTime);
    }
    const result = await createQaTask(formData);
    setSubmitting(false);
    if (result?.error) return setMessage({ type: 'error', text: result.error });
    const who = `${result.assignedCount} ${result.assignedCount === 1 ? 'person' : 'people'}`;
    setMessage({ type: 'success', text: result.scheduled ? `Task scheduled — it will be assigned to ${who} on ${assignDate} at ${formatDue12h(assignTime)}.` : `Task assigned to ${who}.` });
    setTaskText(''); setDueDate(''); setDueTime(''); setUrgency('moderate'); setSelected([]);
    setLater(false); setAssignDate(''); setAssignTime('09:00');
    router.refresh();
  };

  // Newest first, grouped by the Pakistan day the task was assigned.
  const days = [];
  for (const t of tasks) {
    const day = pktDay(t.created_at);
    const last = days[days.length - 1];
    if (last && last.day === day) last.tasks.push(t); else days.push({ day, tasks: [t] });
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '2rem' }}>
      <div>
        <h1 style={{ fontSize: '1.5rem', margin: '0 0 0.35rem' }}>{readOnly ? 'Assigned Tasks' : 'Assign Task'}</h1>
        <p style={{ color: 'var(--text-muted)', margin: 0, fontSize: '0.875rem' }}>
          {readOnly ? 'The tasks QA assigned, with what each person submitted.' : 'Give a task to managers, associates, the Web Developer, Graphics Designers or writers. They get a notification and submit it from their own Tasks page; you see their answer below.'}
        </p>
      </div>

      {!readOnly && <div style={cardStyle}>
        {message && (
          <div style={{ padding: '0.75rem 1rem', borderRadius: '0.5rem', marginBottom: '1rem', fontSize: '0.875rem', backgroundColor: message.type === 'error' ? 'rgba(220, 38, 38, 0.1)' : 'rgba(22, 178, 147, 0.1)', color: message.type === 'error' ? 'var(--danger)' : 'var(--success)' }}>
            {message.text}
          </div>
        )}
        <form onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          <div>
            <label style={labelStyle}>Task</label>
            <textarea value={taskText} onChange={(e) => setTaskText(e.target.value)} rows={3} style={{ ...inputStyle, resize: 'vertical' }} placeholder="Describe the task…" />
          </div>
          <div>
            <label style={labelStyle}>When to assign</label>
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
              {[[false, 'Assign now'], [true, 'Schedule for later']].map(([value, label]) => (
                <button key={label} type="button" aria-pressed={later === value} onClick={() => { setLater(value); if (value && !assignDate) setAssignDate(pktDate(1)); }}
                  style={{ padding: '0.45rem 1rem', borderRadius: '2rem', fontSize: '0.82rem', fontWeight: '600', cursor: 'pointer', border: '1px solid var(--primary)', color: later === value ? 'white' : 'var(--primary)', backgroundColor: later === value ? 'var(--primary)' : 'transparent' }}>{label}</button>
              ))}
            </div>
            {later && (
              <div style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap', marginTop: '0.75rem' }}>
                <div style={{ flex: 1, minWidth: '160px' }}>
                  <label style={labelStyle} htmlFor="assign-date">Assign on</label>
                  <input id="assign-date" type="date" className="date-input-brand" min={pktDate(0)} max={dueDate || undefined} value={assignDate} onChange={(e) => setAssignDate(e.target.value)} onClick={(e) => e.target.showPicker?.()} style={inputStyle} />
                </div>
                <div style={{ flex: 1, minWidth: '160px' }}>
                  <label style={labelStyle} htmlFor="assign-time">At (Pakistan time)</label>
                  <input id="assign-time" type="time" value={assignTime} onChange={(e) => setAssignTime(e.target.value)} style={inputStyle} />
                </div>
              </div>
            )}
            {later && <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '0.4rem' }}>Nobody sees the task until then. This time must be before the due date and time below.</div>}
          </div>
          <div style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap' }}>
            <div style={{ flex: 1, minWidth: '160px' }}>
              <label style={labelStyle}>Due date</label>
              <input type="date" className="date-input-brand" min={todayPkt()} value={dueDate} onChange={(e) => setDueDate(e.target.value)} onClick={(e) => e.target.showPicker?.()} style={inputStyle} />
            </div>
            <div style={{ flex: 1, minWidth: '160px' }}>
              <label style={labelStyle}>Due time</label>
              <input type="time" value={dueTime} onChange={(e) => setDueTime(e.target.value)} style={inputStyle} />
            </div>
          </div>
          <UrgencySelect value={urgency} onChange={setUrgency} labelStyle={labelStyle} inputStyle={inputStyle} />
          <div>
            <label style={labelStyle}>Assign to · {selected.length} selected</label>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
              {groups.map((g) => {
                const all = g.people.every((p) => selected.includes(p.id));
                return (
                  <div key={g.label} style={{ border: '1px solid var(--border)', borderRadius: '0.6rem', padding: '0.7rem 0.9rem' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
                      <span style={{ fontSize: '0.8rem', fontWeight: '700' }}>{g.label}</span>
                      <button type="button" onClick={() => toggleGroup(g)} style={{ background: 'none', border: 'none', color: 'var(--primary)', fontSize: '0.75rem', fontWeight: '600', cursor: 'pointer' }}>
                        {all ? 'Clear' : 'Select all'}
                      </button>
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem 1.1rem' }}>
                      {g.people.map((p) => (
                        <label key={p.id} style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.875rem', cursor: 'pointer' }}>
                          <input type="checkbox" checked={selected.includes(p.id)} onChange={() => toggle(p.id)} />
                          {p.name}
                          <span style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>{ROLE_LABELS[p.role]}</span>
                        </label>
                      ))}
                    </div>
                  </div>
                );
              })}
              {groups.length === 0 && <p style={{ color: 'var(--text-muted)', margin: 0, fontSize: '0.85rem' }}>No active people to assign to yet.</p>}
            </div>
          </div>
          <div>
            <button type="submit" disabled={submitting} className="btn" style={{ padding: '0.6rem 1.5rem', backgroundColor: 'var(--primary)', color: 'white', border: 'none', borderRadius: '0.5rem', fontWeight: '600', cursor: 'pointer', opacity: submitting ? 0.6 : 1 }}>
              {submitting ? (later ? 'Scheduling…' : 'Assigning…') : (later ? 'Schedule Task' : 'Assign Task')}
            </button>
          </div>
        </form>
      </div>}

      {scheduled.length > 0 && (
        <div>
          <h2 style={{ fontSize: '1.1rem', margin: '0 0 1rem' }}>Scheduled ({scheduled.length})</h2>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            {scheduled.map((s) => <ScheduledCard key={s.id} item={s} />)}
          </div>
        </div>
      )}

      <div>
        <h2 style={{ fontSize: '1.1rem', margin: '0 0 1rem' }}>{readOnly ? 'Tasks QA assigned' : 'Tasks you assigned'}</h2>
        {days.length === 0 ? (
          <p style={{ color: 'var(--text-muted)', margin: 0 }}>Nothing assigned yet.</p>
        ) : days.map((d) => (
          <div key={d.day} style={{ marginBottom: '1.25rem' }}>
            <div style={{ fontSize: '0.8rem', fontWeight: '700', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.03em', marginBottom: '0.6rem' }}>
              {dayLabel(d.day)} · {d.tasks.length}
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              {d.tasks.map((t) => <TaskCard key={t.key} task={t} />)}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
