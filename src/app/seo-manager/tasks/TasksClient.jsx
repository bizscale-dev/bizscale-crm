'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { submitTaskProof } from './actions';
import TaskBadges from '@/components/TaskBadges';
import { setChecklistItem } from '@/app/actions/managerTaskChecklist';
import { formatPkt, isPastDue } from '@/lib/formatTime';

const BRAND_COLOR = 'var(--primary)';
const PORTAL = 'seo-manager';

// Only the typed description is protected against accidental navigation — the
// image itself isn't persisted (unsuitable for localStorage's quota, and a
// FileReader result can't be restored into a re-attachable file input value).
// Keyed per task so drafts for different tasks never collide.
function draftKey(taskId) {
  return `bizscale-task-draft-${PORTAL}-${taskId}-v1`;
}

function readDraft(taskId) {
  if (typeof window === 'undefined') return '';
  try {
    return window.localStorage.getItem(draftKey(taskId)) || '';
  } catch {
    return '';
  }
}

function writeDraft(taskId, description) {
  if (typeof window === 'undefined') return;
  try {
    if (description) {
      window.localStorage.setItem(draftKey(taskId), description);
    } else {
      window.localStorage.removeItem(draftKey(taskId));
    }
  } catch {
    // localStorage unavailable — draft persistence is a convenience, not required.
  }
}

const MAX_IMAGE_BYTES = 2 * 1024 * 1024;

function parseList(v) {
  try {
    const a = JSON.parse(v || '[]');
    return Array.isArray(a) ? a : [];
  } catch {
    return [];
  }
}

const labelStyle = {
  display: 'block',
  marginBottom: '0.4rem',
  fontSize: '0.75rem',
  fontWeight: '600',
  color: 'var(--text-muted)',
  textTransform: 'uppercase',
  letterSpacing: '0.02em',
};

const inputStyle = {
  width: '100%',
  padding: '0.6rem 0.85rem',
  borderRadius: '0.5rem',
  border: '1px solid var(--border)',
  backgroundColor: 'var(--background)',
  color: 'var(--foreground)',
  fontSize: '0.9rem',
  outline: 'none',
  boxSizing: 'border-box',
  fontFamily: 'inherit',
};

const primaryButtonStyle = {
  padding: '0.6rem 1.25rem',
  backgroundColor: BRAND_COLOR,
  color: 'white',
  border: 'none',
  borderRadius: '0.5rem',
  cursor: 'pointer',
  fontWeight: '600',
  fontSize: '0.875rem',
};

// Same overdue check the server re-validates in submitTaskProof — used here
// only to decide whether to show the mandatory reason field before submit;
// the server is the actual source of truth on whether it's really late.
function isOverdue(task) {
  return isPastDue(task.due_date, task.due_time);
}

const APPROVAL_LABELS = {
  pending: { text: '⏳ Pending admin approval', color: '#f59e0b' },
  approved: { text: '✅ Approved', color: 'var(--success)' },
  rejected: { text: '❌ Rejected', color: 'var(--danger)' },
};

const pausedPillStyle = { fontSize: '0.7rem', fontWeight: '600', color: '#f59e0b', border: '1px solid #f59e0b', borderRadius: '1rem', padding: '0.05rem 0.55rem' };
const pauseButtonStyle = { fontSize: '0.72rem', fontWeight: '600', color: 'var(--text-muted)', background: 'transparent', border: '1px solid var(--border)', borderRadius: '1rem', padding: '0.1rem 0.65rem', cursor: 'pointer' };

// The client's GBP link under its checkbox (GBP Posting tasks); plain text when the sheet cell isn't a URL.
function GbpLink({ link }) {
  const text = String(link || '').trim();
  if (!text) return null;
  const isUrl = /^https?:\/\//i.test(text);
  return (
    <div style={{ marginLeft: '1.6rem', fontSize: '0.78rem', wordBreak: 'break-all' }}>
      {isUrl ? <a href={text} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--primary)' }}>{text}</a> : <span style={{ color: 'var(--text-muted)' }}>{text}</span>}
    </div>
  );
}

function TaskCard({ task }) {
  const router = useRouter();
  const submitted = !!task.submitted_at;
  const overdue = !submitted && isOverdue(task);
  const [description, setDescription] = useState(() => submitted ? '' : readDraft(task.task_id));
  const [lateReason, setLateReason] = useState('');
  const [imageDataUrl, setImageDataUrl] = useState(null);
  const [imageError, setImageError] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);
  const items = parseList(task.checklist);
  const links = parseList(task.checklist_links);
  const [checked, setChecked] = useState(() => new Set(parseList(task.checklist_done)));
  const [paused, setPaused] = useState(() => new Set(parseList(task.checklist_paused)));
  const canPause = task.kind === 'gbp_posting';

  // Shows the new state at once and puts the old one back if the server refuses it.
  const saveItem = async (i, done, pause) => {
    if (submitted) return;
    const was = { done: checked.has(i), pause: paused.has(i) };
    const withItem = (value) => (prev) => {
      const next = new Set(prev);
      if (value) next.add(i); else next.delete(i);
      return next;
    };
    const apply = (d, p) => { setChecked(withItem(d)); setPaused(withItem(p)); };
    apply(done || pause, pause);
    const result = await setChecklistItem(task.task_id, i, done, pause);
    if (result?.error) {
      apply(was.done, was.pause);
      setError(result.error);
    }
  };
  const toggleItem = (i) => saveItem(i, !checked.has(i), false);

  const handleDescriptionChange = (value) => {
    setDescription(value);
    writeDraft(task.task_id, value);
  };

  const handleFileChange = (e) => {
    setImageError(null);
    const file = e.target.files?.[0];
    if (!file) {
      setImageDataUrl(null);
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      setImageError('Image is too large — max 2MB.');
      e.target.value = '';
      setImageDataUrl(null);
      return;
    }
    const reader = new FileReader();
    reader.onload = () => setImageDataUrl(reader.result);
    reader.readAsDataURL(file);
  };

  const handleSubmit = async () => {
    setError(null);
    if (items.length > 0 && checked.size < items.length) {
      setError('Tick every item on the checklist before submitting');
      return;
    }
    const pausedNote = paused.size > 0 ? `, ${paused.size} paused` : '';
    const finalDescription = description.trim() || (items.length > 0 ? `Checklist completed (${items.length}/${items.length}${pausedNote})` : '');
    if (!finalDescription) {
      setError('Description is required');
      return;
    }
    if (overdue && !lateReason.trim()) {
      setError('This task is overdue — please give a reason before submitting');
      return;
    }

    setSubmitting(true);
    const result = await submitTaskProof(task.task_id, finalDescription, imageDataUrl, lateReason);
    setSubmitting(false);

    if (result?.error) {
      setError(result.error);
      return;
    }

    writeDraft(task.task_id, '');
    router.refresh();
  };

  return (
    <div style={{
      border: '1px solid var(--border)',
      borderRadius: '0.75rem',
      padding: '1.25rem',
      backgroundColor: 'var(--card-bg)',
    }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '1rem', marginBottom: '0.75rem' }}>
        <div style={{ fontSize: '0.95rem', whiteSpace: 'pre-wrap' }}><TaskBadges byQa={!!task.by_qa} bySupport={!!task.by_support} urgency={task.urgency} isDefault={!!(task.template_id || task.is_default)} />{task.task_text}</div>
        <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
          Due {task.due_date} {task.template_id ? '12 AM' : task.due_time}
        </div>
      </div>

      {items.length > 0 && (
        <div style={{ marginBottom: '0.9rem', padding: '0.75rem 0.9rem', border: '1px solid var(--border)', borderRadius: '0.6rem', backgroundColor: 'var(--background)' }}>
          <div style={{ fontSize: '0.75rem', fontWeight: '600', color: 'var(--text-muted)', marginBottom: '0.5rem' }}>
            Checklist · {checked.size}/{items.length} done{paused.size > 0 ? ` (${paused.size} paused)` : ''}
          </div>
          <div style={{ height: '5px', borderRadius: '3px', backgroundColor: 'var(--border)', marginBottom: '0.6rem', overflow: 'hidden' }}>
            <div style={{ height: '100%', width: `${(checked.size / items.length) * 100}%`, backgroundColor: 'var(--primary)', transition: 'width 0.2s' }} />
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
            {items.map((item, i) => (
              <div key={i}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', fontSize: '0.875rem', cursor: submitted ? 'default' : 'pointer', textDecoration: checked.has(i) ? 'line-through' : 'none', color: checked.has(i) ? 'var(--text-muted)' : 'inherit' }}>
                    <input type="checkbox" checked={checked.has(i)} disabled={submitted} onChange={() => toggleItem(i)} />
                    {item}
                  </label>
                  {paused.has(i) && <span style={pausedPillStyle}>⏸ Paused</span>}
                  {canPause && !submitted && (paused.has(i) || !checked.has(i)) && (
                    <button type="button" onClick={() => saveItem(i, false, !paused.has(i))} style={pauseButtonStyle}>
                      {paused.has(i) ? 'Resume' : '⏸ Pause'}
                    </button>
                  )}
                </div>
                <GbpLink link={links[i]} />
              </div>
            ))}
          </div>
        </div>
      )}

      {submitted ? (
        <div style={{ paddingTop: '0.75rem', borderTop: '1px solid var(--border)' }}>
          <div style={{ fontSize: '0.8rem', color: 'var(--success)', fontWeight: '600', marginBottom: '0.5rem' }}>
            ✅ Submitted {formatPkt(task.submitted_at)}
          </div>
          {!!task.is_late && (
            <div style={{ marginBottom: '0.75rem' }}>
              <div style={{ fontSize: '0.8rem', fontWeight: '600', color: APPROVAL_LABELS[task.approval_status]?.color || '#f59e0b' }}>
                {APPROVAL_LABELS[task.approval_status]?.text || '⏳ Pending admin approval'} — submitted late
              </div>
              {task.late_reason && (
                <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '0.25rem' }}>
                  Reason: {task.late_reason}
                </div>
              )}
            </div>
          )}
          <div style={{ fontSize: '0.85rem', marginBottom: '0.75rem', whiteSpace: 'pre-wrap' }}>
            {task.submission_description}
          </div>
          {task.proof_urls[0] && (
            <img
              src={task.proof_urls[0]}
              loading="lazy"
              alt="Proof"
              style={{ maxWidth: '100%', maxHeight: '400px', borderRadius: '0.5rem', border: '1px solid var(--border)' }}
            />
          )}
        </div>
      ) : (
        <div style={{ paddingTop: '0.75rem', borderTop: '1px solid var(--border)', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          {error && (
            <div style={{ fontSize: '0.85rem', color: 'var(--danger)' }}>{error}</div>
          )}
          {overdue && (
            <div style={{ fontSize: '0.8rem', color: '#f59e0b', fontWeight: '600' }}>
              ⚠️ This task is overdue — submitting now will need admin approval.
            </div>
          )}
          <div>
            <label style={labelStyle}>Description</label>
            <textarea
              value={description}
              onChange={(e) => handleDescriptionChange(e.target.value)}
              rows={3}
              style={{ ...inputStyle, resize: 'vertical' }}
              placeholder="What did you do to complete this task?"
            />
          </div>
          {overdue && (
            <div>
              <label style={labelStyle}>Reason for late submission</label>
              <textarea
                value={lateReason}
                onChange={(e) => setLateReason(e.target.value)}
                rows={2}
                style={{ ...inputStyle, resize: 'vertical' }}
                placeholder="Why is this being submitted after the due date/time?"
              />
            </div>
          )}
          <div>
            <label style={labelStyle}>Proof Image (optional)</label>
            <input type="file" accept="image/*" onChange={handleFileChange} />
            {imageError && <div style={{ fontSize: '0.8rem', color: 'var(--danger)', marginTop: '0.35rem' }}>{imageError}</div>}
            {imageDataUrl && (
              <img
                src={imageDataUrl}
                alt="Preview"
                style={{ maxWidth: '100%', maxHeight: '200px', marginTop: '0.5rem', borderRadius: '0.5rem', border: '1px solid var(--border)' }}
              />
            )}
          </div>
          <div>
            <button type="button" onClick={handleSubmit} disabled={submitting} style={{ ...primaryButtonStyle, opacity: submitting ? 0.6 : 1 }}>
              {submitting ? 'Submitting...' : 'Submit'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default function TasksClient({ tasks }) {
  const pending = tasks.filter((t) => !t.submitted_at);
  const done = tasks.filter((t) => !!t.submitted_at);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '2rem' }}>
      <div>
        <h2 style={{ fontSize: '1.1rem', marginBottom: '1rem' }}>Pending Tasks</h2>
        {pending.length === 0 ? (
          <p style={{ color: 'var(--text-muted)' }}>No pending tasks.</p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            {pending.map((t) => <TaskCard key={t.task_id} task={t} />)}
          </div>
        )}
      </div>

      {done.length > 0 && (
        <div>
          <h2 style={{ fontSize: '1.1rem', marginBottom: '1rem' }}>Completed Tasks</h2>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            {done.map((t) => <TaskCard key={t.task_id} task={t} />)}
          </div>
        </div>
      )}
    </div>
  );
}
