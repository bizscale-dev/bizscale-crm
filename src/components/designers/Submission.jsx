import LinkList from '@/components/LinkList';
import { formatPkt } from '@/lib/formatTime';

export function due12h(due) {
  const m = /^(\d{1,2}):(\d{2})/.exec(due || '');
  if (!m) return due || '';
  const h = parseInt(m[1], 10);
  return `${h % 12 || 12}:${m[2]} ${h >= 12 ? 'PM' : 'AM'}`;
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
export default function Submission({ assignee: a }) {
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
