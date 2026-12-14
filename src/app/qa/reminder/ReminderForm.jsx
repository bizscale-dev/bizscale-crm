'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { sendReminder } from './actions';
import { roleLabel } from './roleLabels';

const BRAND_COLOR = 'var(--primary)';
const cardStyle = { backgroundColor: 'var(--card-bg)', border: '1px solid var(--border)', borderRadius: '0.75rem', padding: '1.5rem' };
const labelStyle = { display: 'block', marginBottom: '0.4rem', fontSize: '0.75rem', fontWeight: '600', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.02em' };
const inputStyle = { width: '100%', padding: '0.6rem 0.85rem', borderRadius: '0.5rem', border: '1px solid var(--border)', backgroundColor: 'var(--background)', color: 'var(--foreground)', fontSize: '0.9rem', outline: 'none', boxSizing: 'border-box', fontFamily: 'inherit' };
const MAX = 1000;

export default function ReminderForm({ people }) {
  const router = useRouter();
  const [message, setMessage] = useState('');
  const [ids, setIds] = useState([]);
  const [search, setSearch] = useState('');
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState(null);

  const q = search.trim().toLowerCase();
  const visible = q ? people.filter((p) => p.name.toLowerCase().includes(q) || roleLabel(p.role).toLowerCase().includes(q)) : people;
  const byRole = new Map();
  for (const p of visible) {
    if (!byRole.has(p.role)) byRole.set(p.role, []);
    byRole.get(p.role).push(p);
  }

  const toggle = (id) => setIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  const toggleGroup = (list) => setIds((prev) => {
    const all = list.map((p) => p.id);
    return all.every((id) => prev.includes(id)) ? prev.filter((id) => !all.includes(id)) : [...new Set([...prev, ...all])];
  });

  const submit = async (e) => {
    e.preventDefault();
    setSending(true);
    setResult(null);
    const res = await sendReminder({ message, userIds: ids });
    setSending(false);
    if (res?.error) {
      setResult({ type: 'error', text: res.error });
      return;
    }
    setResult({ type: 'success', text: `Reminder sent to ${res.count} ${res.count === 1 ? 'person' : 'people'}.` });
    setMessage('');
    setIds([]);
    router.refresh();
  };

  const canSend = !sending && message.trim() && ids.length > 0;

  return (
    <form onSubmit={submit} style={{ ...cardStyle, display: 'flex', flexDirection: 'column', gap: '1.1rem' }}>
      {result && (
        <div style={{
          padding: '0.75rem 1rem', borderRadius: '0.5rem', fontSize: '0.875rem',
          backgroundColor: result.type === 'error' ? 'rgba(220, 38, 38, 0.1)' : 'rgba(22, 178, 147, 0.1)',
          color: result.type === 'error' ? 'var(--danger)' : 'var(--success)',
        }}>{result.text}</div>
      )}

      <div>
        <label style={labelStyle}>Message</label>
        <textarea value={message} onChange={(e) => setMessage(e.target.value)} rows={4} maxLength={MAX} required style={{ ...inputStyle, resize: 'vertical' }} placeholder="Type the reminder..." />
        <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', textAlign: 'right', marginTop: '0.25rem' }}>{message.length}/{MAX}</div>
      </div>

      <div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap', marginBottom: '0.5rem' }}>
          <label style={{ ...labelStyle, marginBottom: 0 }}>To ({ids.length} selected)</label>
          <button type="button" onClick={() => setIds(ids.length === people.length ? [] : people.map((p) => p.id))} style={{ background: 'none', border: 'none', color: BRAND_COLOR, fontSize: '0.75rem', cursor: 'pointer', padding: 0 }}>
            {ids.length === people.length ? 'Clear all' : 'Select everyone'}
          </button>
        </div>
        <input type="text" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search by name or role..." style={{ ...inputStyle, marginBottom: '0.9rem' }} />
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
          {[...byRole.entries()].map(([role, list]) => {
            const allOn = list.every((p) => ids.includes(p.id));
            return (
              <div key={role}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '0.4rem' }}>
                  <span style={{ fontSize: '0.8rem', fontWeight: '600' }}>{roleLabel(role)}</span>
                  <button type="button" onClick={() => toggleGroup(list)} style={{ background: 'none', border: 'none', color: BRAND_COLOR, fontSize: '0.75rem', cursor: 'pointer', padding: 0 }}>
                    {allOn ? 'Clear all' : 'Select all'}
                  </button>
                </div>
                <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                  {list.map((p) => {
                    const on = ids.includes(p.id);
                    return (
                      <label key={p.id} style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', padding: '0.4rem 0.85rem', borderRadius: '2rem', cursor: 'pointer', fontSize: '0.85rem', border: `1.5px solid ${on ? BRAND_COLOR : 'var(--border)'}`, backgroundColor: on ? 'rgba(22, 178, 147, 0.1)' : 'transparent' }}>
                        <input type="checkbox" checked={on} onChange={() => toggle(p.id)} style={{ accentColor: 'var(--primary)' }} />
                        {p.name}
                      </label>
                    );
                  })}
                </div>
              </div>
            );
          })}
          {byRole.size === 0 && <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>No one matches “{search}”.</div>}
        </div>
      </div>

      <div>
        <button type="submit" disabled={!canSend} style={{ padding: '0.7rem 1.6rem', backgroundColor: BRAND_COLOR, color: 'white', border: 'none', borderRadius: '0.5rem', fontWeight: '600', fontSize: '0.9rem', cursor: canSend ? 'pointer' : 'default', opacity: canSend ? 1 : 0.6 }}>
          {sending ? 'Sending...' : 'Send reminder'}
        </button>
      </div>
    </form>
  );
}
