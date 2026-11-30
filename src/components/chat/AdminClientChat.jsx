'use client';

import { useState } from 'react';
import { sendTestMessage, saveClientSpace, bulkSaveSpaces, deleteClientSpace, savePreset, deletePreset, disconnectGoogleChat } from '@/lib/chatActions';
import { composeMessage, showMessage } from '@/lib/chatText';
import { ErrorText, useAction, cardStyle, inputStyle, labelStyle, primaryBtn, ghostBtn, mutedStyle } from '@/components/support/shared';
import { History } from './shared';

const heading = { fontSize: '1.05rem', margin: '0 0 0.75rem' };
const small = { ...ghostBtn, padding: '0.3rem 0.75rem', fontSize: '0.76rem' };
const danger = { ...small, color: 'var(--danger)', borderColor: 'var(--danger)' };
const row = { display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' };

function AllCheck({ checked, onChange }) {
  return (
    <label style={{ display: 'flex', gap: '0.35rem', alignItems: 'center', fontSize: '0.82rem', cursor: 'pointer', whiteSpace: 'nowrap' }}>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} /> @all
    </label>
  );
}

function Connection({ connection, configured, notice, sender }) {
  const { busy, error, run } = useAction();
  return (
    <div style={cardStyle}>
      <h2 style={heading}>Google Chat connection</h2>
      {notice && <div role="status" style={{ marginBottom: '0.6rem', fontSize: '0.85rem', color: notice.error ? 'var(--danger)' : 'var(--success)' }}>{notice.text}</div>}
      {!configured ? <p style={{ ...mutedStyle, margin: 0 }}>The Google sign-in details are not set on the server.</p> : (
        <div style={{ ...row, justifyContent: 'space-between' }}>
          <div style={{ fontSize: '0.9rem' }}>
            {connection
              ? <>Connected — messages are sent as <strong>{connection.email}</strong></>
              : <span style={{ color: 'var(--danger)' }}>Not connected. Support cannot send until you connect{sender ? ` ${sender}` : ''}.</span>}
          </div>
          <div style={row}>
            <a href="/api/auth/google-chat/authorize" style={{ ...(connection ? ghostBtn : primaryBtn), textDecoration: 'none', display: 'inline-block' }}>{connection ? 'Reconnect' : 'Connect Google Chat'}</a>
            {connection && <button type="button" disabled={busy} style={danger} onClick={() => { if (confirm('Disconnect? Support will not be able to send until you connect again.')) run(disconnectGoogleChat); }}>Disconnect</button>}
          </div>
        </div>
      )}
      <ErrorText error={error} />
    </div>
  );
}

function TestSend({ testSpace, connected }) {
  const [spaceId, setSpaceId] = useState(testSpace);
  const [text, setText] = useState('Test message from the CRM');
  const [mentionAll, setMentionAll] = useState(true);
  const [done, setDone] = useState(false);
  const { busy, error, run } = useAction();
  const off = busy || !connected || !spaceId.trim() || !text.trim();
  return (
    <form style={cardStyle} onSubmit={(e) => {
      e.preventDefault();
      setDone(false);
      if (!confirm(`Send to space ${spaceId.trim()}?\n\n${showMessage(composeMessage(text.trim(), mentionAll))}`)) return;
      run(() => sendTestMessage({ spaceId, text, mentionAll }), () => setDone(true));
    }}>
      <h2 style={heading}>Send a test</h2>
      <div style={row}>
        <input value={spaceId} onChange={(e) => setSpaceId(e.target.value)} placeholder="Test space ID" aria-label="Test space ID" style={{ ...inputStyle, width: '190px' }} />
        <input value={text} onChange={(e) => setText(e.target.value)} aria-label="Test message" style={{ ...inputStyle, flex: 1, minWidth: '220px', width: 'auto' }} />
        <AllCheck checked={mentionAll} onChange={setMentionAll} />
        <button type="submit" disabled={off} style={{ ...primaryBtn, opacity: off ? 0.5 : 1 }}>{busy ? 'Sending…' : 'Send test'}</button>
      </div>
      <ErrorText error={error} />
      {done && !error && <div role="status" style={{ color: 'var(--success)', fontSize: '0.85rem', marginTop: '0.4rem' }}>✓ Sent — check the space.</div>}
    </form>
  );
}

function PresetRow({ preset }) {
  const [title, setTitle] = useState(preset?.title || '');
  const [message, setMessage] = useState(preset?.message || '');
  const [mentionAll, setMentionAll] = useState(preset ? !!preset.mention_all : true);
  const [deactivates, setDeactivates] = useState(!!preset?.deactivates_client);
  const { busy, error, run } = useAction();
  const changed = !preset || title !== preset.title || message !== preset.message || mentionAll !== !!preset.mention_all || deactivates !== !!preset.deactivates_client;
  return (
    <form style={{ borderTop: '1px solid var(--border)', padding: '0.6rem 0' }} onSubmit={(e) => {
      e.preventDefault();
      run(() => savePreset({ id: preset?.id, title, message, mentionAll, deactivates }), () => { if (!preset) { setTitle(''); setMessage(''); setMentionAll(true); setDeactivates(false); } });
    }}>
      <div style={row}>
        <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Button name" aria-label="Button name" style={{ ...inputStyle, width: '180px' }} />
        <input value={message} onChange={(e) => setMessage(e.target.value)} placeholder="Message that gets sent" aria-label="Message that gets sent" style={{ ...inputStyle, flex: 1, minWidth: '220px', width: 'auto' }} />
        <AllCheck checked={mentionAll} onChange={setMentionAll} />
        <label style={{ display: 'flex', gap: '0.35rem', alignItems: 'center', fontSize: '0.82rem', cursor: 'pointer', whiteSpace: 'nowrap' }}>
          <input type="checkbox" checked={deactivates} onChange={(e) => setDeactivates(e.target.checked)} /> Deactivates client
        </label>
        <button type="submit" disabled={busy || !changed || !title.trim() || !message.trim()} style={{ ...small, opacity: changed && title.trim() && message.trim() ? 1 : 0.5 }}>{preset ? 'Save' : 'Add'}</button>
        {preset && <button type="button" disabled={busy} style={danger} onClick={() => { if (confirm(`Delete the "${preset.title}" button?`)) run(() => deletePreset(preset.id)); }}>Delete</button>}
      </div>
      <ErrorText error={error} />
    </form>
  );
}

function SpaceRow({ space }) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(space.client_name);
  const [id, setId] = useState(space.space_id);
  const { busy, error, run } = useAction();
  return (
    <div style={{ borderTop: '1px solid var(--border)', padding: '0.45rem 0' }}>
      {editing ? (
        <form style={row} onSubmit={(e) => { e.preventDefault(); run(() => saveClientSpace({ clientName: name, spaceId: id, originalKey: space.name_key }), () => setEditing(false)); }}>
          <input value={name} onChange={(e) => setName(e.target.value)} aria-label="Client name" style={{ ...inputStyle, flex: 1, minWidth: '220px', width: 'auto' }} />
          <input value={id} onChange={(e) => setId(e.target.value)} aria-label="Space ID" style={{ ...inputStyle, width: '200px' }} />
          <button type="submit" disabled={busy} style={small}>Save</button>
          <button type="button" style={small} onClick={() => { setEditing(false); setName(space.client_name); setId(space.space_id); }}>Cancel</button>
        </form>
      ) : (
        <div style={{ ...row, justifyContent: 'space-between' }}>
          <span style={{ fontSize: '0.86rem', flex: 1, minWidth: '200px' }}>{space.client_name}</span>
          <code style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>{space.space_id}</code>
          <button type="button" style={small} onClick={() => setEditing(true)}>Edit</button>
          <button type="button" disabled={busy} style={danger} onClick={() => { if (confirm(`Remove the space ID of ${space.client_name}?`)) run(() => deleteClientSpace(space.name_key)); }}>Delete</button>
        </div>
      )}
      <ErrorText error={error} />
    </div>
  );
}

function Spaces({ spaces, missing }) {
  const [query, setQuery] = useState('');
  const [name, setName] = useState('');
  const [id, setId] = useState('');
  const [bulk, setBulk] = useState('');
  const [saved, setSaved] = useState('');
  const add = useAction();
  const many = useAction();
  const q = query.trim().toLowerCase();
  const shown = spaces.filter((s) => !q || s.client_name.toLowerCase().includes(q) || s.space_id.toLowerCase().includes(q));
  return (
    <div style={cardStyle}>
      <h2 style={heading}>Client spaces ({spaces.length})</h2>
      {missing.length > 0 && <div style={{ fontSize: '0.83rem', color: '#f59e0b', marginBottom: '0.75rem' }}>Active SEO clients with no space ID ({missing.length}): {missing.join(', ')}</div>}
      <form style={{ ...row, marginBottom: '0.6rem' }} onSubmit={(e) => { e.preventDefault(); add.run(() => saveClientSpace({ clientName: name, spaceId: id }), () => { setName(''); setId(''); }); }}>
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Client name" aria-label="New client name" style={{ ...inputStyle, flex: 1, minWidth: '220px', width: 'auto' }} />
        <input value={id} onChange={(e) => setId(e.target.value)} placeholder="Space ID" aria-label="New space ID" style={{ ...inputStyle, width: '200px' }} />
        <button type="submit" disabled={add.busy || !name.trim() || !id.trim()} style={{ ...primaryBtn, opacity: name.trim() && id.trim() ? 1 : 0.5 }}>Add</button>
      </form>
      <ErrorText error={add.error} />
      <details style={{ marginBottom: '0.75rem' }}>
        <summary style={{ cursor: 'pointer', fontSize: '0.83rem', fontWeight: '600', color: 'var(--primary)' }}>Paste many at once</summary>
        <label style={{ ...labelStyle, marginTop: '0.6rem' }} htmlFor="bulk-spaces">One per line: Client name = space ID (existing names are updated)</label>
        <textarea id="bulk-spaces" value={bulk} onChange={(e) => setBulk(e.target.value)} rows={5} style={{ ...inputStyle, resize: 'vertical' }} />
        <button type="button" disabled={many.busy || !bulk.trim()} style={{ ...small, marginTop: '0.4rem' }}
          onClick={() => { setSaved(''); many.run(async () => { const r = await bulkSaveSpaces(bulk); if (r?.success) setSaved(`${r.saved} saved`); return r; }, () => setBulk('')); }}>Save list</button>
        {saved && <span style={{ color: 'var(--success)', fontSize: '0.82rem', marginLeft: '0.6rem' }}>{saved}</span>}
        <ErrorText error={many.error} />
      </details>
      <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search a client or space ID…" aria-label="Search client spaces" style={{ ...inputStyle, maxWidth: '320px', marginBottom: '0.4rem' }} />
      <div style={{ maxHeight: '420px', overflowY: 'auto' }}>
        {shown.map((s) => <SpaceRow key={`${s.name_key}|${s.space_id}`} space={s} />)}
        {shown.length === 0 && <p style={{ ...mutedStyle, margin: '0.5rem 0 0' }}>No match.</p>}
      </div>
    </div>
  );
}

export default function AdminClientChat({ connection, configured, sender, notice, testSpace, presets, spaces, missing, history }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem', maxWidth: '1000px' }}>
      <div>
        <h1 style={{ fontSize: '1.5rem', margin: '0 0 0.35rem' }}>Client Chat</h1>
        <p style={{ ...mutedStyle, fontSize: '0.875rem', margin: 0 }}>Support sends messages from here into each client&rsquo;s Google Chat space.</p>
      </div>
      <Connection connection={connection} configured={configured} notice={notice} sender={sender} />
      <TestSend testSpace={testSpace} connected={!!connection} />
      <div style={cardStyle}>
        <h2 style={{ ...heading, marginBottom: '0.25rem' }}>Default messages</h2>
        <p style={{ ...mutedStyle, margin: '0 0 0.5rem' }}>Each one is a button on Support&rsquo;s Client Messages page.</p>
        {presets.map((p) => <PresetRow key={`${p.id}|${p.title}|${p.message}|${p.mention_all}|${p.deactivates_client}`} preset={p} />)}
        <PresetRow />
      </div>
      <Spaces spaces={spaces} missing={missing} />
      <History rows={history} />
    </div>
  );
}
