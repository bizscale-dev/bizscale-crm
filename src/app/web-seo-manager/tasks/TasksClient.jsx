'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { submitTaskProof } from './actions';
import TaskBadges from '@/components/TaskBadges';
import { setChecklistItem } from '@/app/actions/managerTaskChecklist';
import { setClientBlogLink } from '@/app/actions/managerBlogLinks';
import { formatPkt } from '@/lib/formatTime';
import MultiImagePicker from '@/components/taskcheck/MultiImagePicker';
import { parseImages } from '@/lib/multiImages';

const BRAND_COLOR = 'var(--primary)';
const PORTAL = 'web-seo-manager';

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
  const dueAt = new Date(`${task.due_date}T${task.due_time}:00`);
  return !Number.isNaN(dueAt.getTime()) && new Date() > dueAt;
}

const APPROVAL_LABELS = {
  pending: { text: '⏳ Pending admin approval', color: '#f59e0b' },
  approved: { text: '✅ Approved', color: 'var(--success)' },
  rejected: { text: '❌ Rejected', color: 'var(--danger)' },
};

// "Blog link per client" task: one link box per client; the task submits itself when the last one is saved.
function BlogLinksTask({ task }) {
  const router = useRouter();
  const clients = parseList(task.checklist);
  const submitted = !!task.submitted_at;
  const [links, setLinks] = useState(() => {
    try { const o = JSON.parse(task.item_links || '{}'); return o && typeof o === 'object' ? o : {}; } catch { return {}; }
  });
  const [drafts, setDrafts] = useState({});
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState(null);
  const done = clients.filter((_, i) => links[i]).length;

  const save = async (i, value) => {
    setBusy(i);
    setError(null);
    const result = await setClientBlogLink(task.task_id, i, value);
    setBusy(null);
    if (result?.error) return setError(result.error);
    setLinks((prev) => { const n = { ...prev }; if (value.trim()) n[i] = value.trim(); else delete n[i]; return n; });
    setDrafts((prev) => { const n = { ...prev }; delete n[i]; return n; });
    if (result.submitted) router.refresh();
  };

  return (
    <div style={{ border: '1px solid var(--border)', borderRadius: '0.75rem', padding: '1.25rem', backgroundColor: 'var(--card-bg)' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '1rem', marginBottom: '0.75rem' }}>
        <div style={{ fontSize: '0.95rem', whiteSpace: 'pre-wrap' }}><TaskBadges byQa={!!task.by_qa} bySupport={!!task.by_support} urgency={task.urgency} isDefault={!!(task.template_id || task.is_default)} />{task.task_text}</div>
        <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>Due {task.due_date} {task.template_id ? '12 AM' : task.due_time}</div>
      </div>
      <div style={{ padding: '0.75rem 0.9rem', border: '1px solid var(--border)', borderRadius: '0.6rem', backgroundColor: 'var(--background)' }}>
        <div style={{ fontSize: '0.75rem', fontWeight: '600', color: 'var(--text-muted)', marginBottom: '0.5rem' }}>Blog links · {done}/{clients.length} clients</div>
        <div style={{ height: '5px', borderRadius: '3px', backgroundColor: 'var(--border)', marginBottom: '0.7rem', overflow: 'hidden' }}>
          <div style={{ height: '100%', width: `${clients.length ? (done / clients.length) * 100 : 0}%`, backgroundColor: 'var(--primary)', transition: 'width 0.2s' }} />
        </div>
        {error && <div style={{ fontSize: '0.8rem', color: 'var(--danger)', marginBottom: '0.5rem' }}>{error}</div>}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
          {clients.map((name, i) => {
            const saved = links[i];
            const draft = drafts[i] ?? '';
            return (
              <div key={i} style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
                <span style={{ flex: '0 0 190px', fontSize: '0.85rem', fontWeight: '600' }}>{saved ? (saved === 'paused' ? '⏸ ' : '✓ ') : ''}{name}</span>
                {saved && (submitted || drafts[i] === undefined) ? (
                  <>
                    {saved === 'paused' ? (
                      <span style={{ flex: '1 1 200px', fontSize: '0.8rem', fontWeight: '600', color: '#f59e0b' }}>⏸ Paused — blogs on hold</span>
                    ) : (
                      <a href={saved} target="_blank" rel="noopener noreferrer" style={{ flex: '1 1 200px', minWidth: 0, fontSize: '0.8rem', color: 'var(--primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{saved}</a>
                    )}
                    {!submitted && (
                      <button type="button" onClick={() => setDrafts((p) => ({ ...p, [i]: saved === 'paused' ? '' : saved }))} style={{ ...primaryButtonStyle, padding: '0.25rem 0.7rem', fontSize: '0.75rem', backgroundColor: 'transparent', color: 'var(--foreground)', border: '1px solid var(--border)' }}>{saved === 'paused' ? 'Change' : 'Edit'}</button>
                    )}
                  </>
                ) : (
                  <>
                    <input type="url" value={draft} onChange={(e) => setDrafts((p) => ({ ...p, [i]: e.target.value }))} placeholder="https://… link of the blog"
                      style={{ ...inputStyle, flex: '1 1 220px', minWidth: 0, width: 'auto' }}
                      onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); save(i, draft); } }} />
                    <button type="button" disabled={busy === i || !draft.trim()} onClick={() => save(i, draft)} style={{ ...primaryButtonStyle, padding: '0.35rem 0.9rem', fontSize: '0.8rem', opacity: busy === i || !draft.trim() ? 0.5 : 1 }}>
                      {busy === i ? 'Saving…' : 'Save link'}
                    </button>
                    <button type="button" disabled={busy === i} onClick={() => save(i, 'paused')} title="This client's blogs are paused — counts as done"
                      style={{ ...primaryButtonStyle, padding: '0.35rem 0.9rem', fontSize: '0.8rem', backgroundColor: 'transparent', color: '#f59e0b', border: '1px solid #f59e0b', opacity: busy === i ? 0.5 : 1 }}>
                      ⏸ Paused
                    </button>
                  </>
                )}
              </div>
            );
          })}
        </div>
      </div>
      {submitted ? (
        <div style={{ paddingTop: '0.75rem', marginTop: '0.75rem', borderTop: '1px solid var(--border)', fontSize: '0.8rem', color: 'var(--success)', fontWeight: '600' }}>
          ✅ Done — every client has a blog link · submitted {formatPkt(task.submitted_at)}
          {!!task.is_late && <span style={{ color: APPROVAL_LABELS[task.approval_status]?.color || '#f59e0b' }}> · {APPROVAL_LABELS[task.approval_status]?.text || '⏳ Pending admin approval'} — submitted late</span>}
        </div>
      ) : (
        <div style={{ paddingTop: '0.6rem', fontSize: '0.78rem', color: 'var(--text-muted)' }}>The task is done as soon as every client has a link — or is marked Paused if its blogs are on hold.</div>
      )}
    </div>
  );
}

function TaskCard({ task, multiImages }) {
  if (task.kind === 'client_blog') return <BlogLinksTask task={task} />;
  return <ChecklistTaskCard task={task} multiImages={multiImages} />;
}

function ChecklistTaskCard({ task, multiImages }) {
  const [images, setImages] = useState([]);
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
  const [checked, setChecked] = useState(() => new Set(parseList(task.checklist_done)));

  const toggleItem = async (i) => {
    if (submitted) return;
    const on = !checked.has(i);
    const apply = (value) => setChecked((prev) => {
      const next = new Set(prev);
      if (value) next.add(i); else next.delete(i);
      return next;
    });
    apply(on);
    const result = await setChecklistItem(task.task_id, i, on);
    if (result?.error) {
      apply(!on);
      setError(result.error);
    }
  };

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
    const finalDescription = description.trim() || (items.length > 0 ? `Checklist completed (${items.length}/${items.length})` : '');
    if (!finalDescription) {
      setError('Description is required');
      return;
    }
    if (overdue && !lateReason.trim()) {
      setError('This task is overdue — please give a reason before submitting');
      return;
    }

    setSubmitting(true);
    const result = await submitTaskProof(task.task_id, finalDescription, multiImages ? images : imageDataUrl, lateReason);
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
        <div style={{ fontSize: '0.95rem', whiteSpace: 'pre-wrap' }}><TaskBadges byQa={!!task.by_qa} bySupport={!!task.by_support} bySelf={!!task.by_self} urgency={task.urgency} isDefault={!!(task.template_id || task.is_default)} />{task.task_text}</div>
        <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
          Due {task.due_date} {task.template_id ? '12 AM' : task.due_time}
        </div>
      </div>
      {!!task.has_attachment && (
        <a href={`/api/manager-task-attachment/${task.task_id}`} target="_blank" rel="noopener noreferrer" style={{ display: 'inline-block', marginBottom: '0.75rem' }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`/api/manager-task-attachment/${task.task_id}`} alt="Task attachment" loading="lazy" style={{ maxWidth: '100%', maxHeight: '260px', borderRadius: '0.5rem', border: '1px solid var(--border)', display: 'block' }} />
        </a>
      )}

      {items.length > 0 && (
        <div style={{ marginBottom: '0.9rem', padding: '0.75rem 0.9rem', border: '1px solid var(--border)', borderRadius: '0.6rem', backgroundColor: 'var(--background)' }}>
          <div style={{ fontSize: '0.75rem', fontWeight: '600', color: 'var(--text-muted)', marginBottom: '0.5rem' }}>
            Checklist · {checked.size}/{items.length} done
          </div>
          <div style={{ height: '5px', borderRadius: '3px', backgroundColor: 'var(--border)', marginBottom: '0.6rem', overflow: 'hidden' }}>
            <div style={{ height: '100%', width: `${(checked.size / items.length) * 100}%`, backgroundColor: 'var(--primary)', transition: 'width 0.2s' }} />
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
            {items.map((item, i) => (
              <label key={i} style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', fontSize: '0.875rem', cursor: submitted ? 'default' : 'pointer', textDecoration: checked.has(i) ? 'line-through' : 'none', color: checked.has(i) ? 'var(--text-muted)' : 'inherit' }}>
                <input type="checkbox" checked={checked.has(i)} disabled={submitted} onChange={() => toggleItem(i)} />
                {item}
              </label>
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
          {[task.proof_image_base64, ...parseImages(task.extra_proof_images)].filter(Boolean).map((src, i) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              key={i}
              src={src}
              alt="Proof"
              style={{ display: 'block', maxWidth: '100%', maxHeight: '400px', borderRadius: '0.5rem', border: '1px solid var(--border)', marginBottom: '0.5rem' }}
            />
          ))}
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
          {multiImages ? (
            <div>
              <label style={labelStyle}>Proof Images (optional — add several, or paste with Ctrl+V)</label>
              <MultiImagePicker value={images} onChange={setImages} />
            </div>
          ) : (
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
          )}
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

export default function TasksClient({ tasks, multiImages = false }) {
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
            {pending.map((t) => <TaskCard key={t.task_id} task={t} multiImages={multiImages} />)}
          </div>
        )}
      </div>

      {done.length > 0 && (
        <div>
          <h2 style={{ fontSize: '1.1rem', marginBottom: '1rem' }}>Completed Tasks</h2>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            {done.map((t) => <TaskCard key={t.task_id} task={t} multiImages={multiImages} />)}
          </div>
        </div>
      )}
    </div>
  );
}
