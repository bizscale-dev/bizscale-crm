'use client';

import { useState } from 'react';
import { sendClientMessage } from '@/lib/chatActions';
import { composeMessage, showMessage, soundsLikeStop } from '@/lib/chatText';
import { ErrorText, useAction, useAutoRefresh, cardStyle, inputStyle, labelStyle, primaryBtn, ghostBtn, mutedStyle } from '@/components/support/shared';
import { History } from './shared';

// Support: pick a client, then press a default message or write one. Every send is confirmed first,
// because a message to the wrong client can't be taken back from here.
export default function SupportMessages({ clients, presets, history, connected }) {
  useAutoRefresh();
  const [clientName, setClientName] = useState('');
  const [text, setText] = useState('');
  const [mentionAll, setMentionAll] = useState(true);
  const [sentTo, setSentTo] = useState('');
  const [outcome, setOutcome] = useState('');
  // null = follow the text (ticked when it says to stop the work); true / false once Support clicks the box.
  const [stopChoice, setStopChoice] = useState(null);
  const { busy, error, run } = useAction();
  const stopTyped = stopChoice ?? soundsLikeStop(text);

  const client = clients.find((c) => c.name === clientName);
  const noSpace = !!client && !client.spaceId;
  const ready = !!client && !noSpace && connected && !busy;

  // What the confirmation says will happen to the client when the message also stops the work.
  const stopWarning = () => (client.stops.length
    ? `\n\n⚠ This will also DEACTIVATE this client:\n${client.stops.map((s) => `• ${s.label}${s.name === client.name ? '' : ` (as "${s.name}")`}`).join('\n')}\nIts upcoming tasks are removed.`
    : '\n\nThis client is not active in a running campaign, so nothing will be deactivated.') + '\nThe client is also moved out of Active Clients in the Google Sheets.';

  const send = ({ body, all, stop, presetId, after }) => {
    if (!ready) return;
    setSentTo('');
    setOutcome('');
    if (!confirm(`Send to "${client.name}"?\n\n${showMessage(composeMessage(body.trim(), all))}${stop ? stopWarning() : ''}`)) return;
    const name = client.name;
    run(async () => {
      const result = await sendClientMessage({ clientName: name, text: body, mentionAll: all, presetId, deactivate: stop });
      if (result?.stopped) {
        const campaigns = result.deactivated.length ? `Deactivated in: ${result.deactivated.join(', ')}.` : 'It was not active in a running campaign, so nothing was deactivated.';
        const sheets = result.sheets?.ok
          ? `Sheets — ${result.sheets.results.join('; ') || 'asked to move the client'}.`
          : `The client was NOT moved in the Google Sheets (${result.sheets?.error || 'unknown reason'}) — tell the admin.`;
        setOutcome(`${campaigns} ${sheets}`);
      }
      return result;
    }, () => { setSentTo(name); after?.(); });
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem', maxWidth: '950px' }}>
      <div>
        <h1 style={{ fontSize: '1.5rem', margin: '0 0 0.35rem' }}>Client Messages</h1>
        <p style={{ ...mutedStyle, fontSize: '0.875rem', margin: 0 }}>Send a message into a client&rsquo;s Google Chat space.</p>
      </div>

      {!connected && <div role="alert" style={{ ...cardStyle, color: 'var(--danger)' }}>Google Chat is not connected yet. Ask the admin to connect it.</div>}

      <div style={{ ...cardStyle, display: 'flex', flexDirection: 'column', gap: '1rem' }}>
        <div style={{ maxWidth: '460px' }}>
          <label style={labelStyle} htmlFor="chat-client">Client</label>
          <select id="chat-client" value={clientName} onChange={(e) => { setClientName(e.target.value); setSentTo(''); }} style={inputStyle}>
            <option value="">Select a client…</option>
            {clients.map((c) => <option key={c.name} value={c.name}>{c.name}{c.spaceId ? '' : ' — no space ID'}</option>)}
          </select>
          {noSpace && <div role="alert" style={{ color: 'var(--danger)', fontSize: '0.83rem', marginTop: '0.4rem' }}>No space ID found for this client. Ask the admin to add it.</div>}
        </div>

        {presets.length > 0 && (
          <div>
            <span style={labelStyle}>Default messages</span>
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
              {presets.map((p) => (
                <button key={p.id} type="button" disabled={!ready} onClick={() => send({ body: p.message, all: !!p.mention_all, stop: !!p.deactivates_client, presetId: p.id })}
                  title={`${showMessage(composeMessage(p.message, !!p.mention_all))}${p.deactivates_client ? ' — also deactivates the client' : ''}`}
                  style={{ ...primaryBtn, backgroundColor: 'var(--danger)', opacity: ready ? 1 : 0.5 }}>{p.title}</button>
              ))}
            </div>
            {!client && <div style={{ ...mutedStyle, marginTop: '0.35rem' }}>Select a client first.</div>}
            {presets.some((p) => p.deactivates_client) && (
              <div style={{ ...mutedStyle, marginTop: '0.35rem' }}>{presets.filter((p) => p.deactivates_client).map((p) => `"${p.title}"`).join(', ')} also deactivates the client in the running campaigns.</div>
            )}
          </div>
        )}

        <form onSubmit={(e) => { e.preventDefault(); send({ body: text, all: mentionAll, stop: stopTyped, after: () => { setText(''); setStopChoice(null); } }); }} style={{ borderTop: '1px solid var(--border)', paddingTop: '1rem', display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
          <label style={labelStyle} htmlFor="chat-text">Or write a message</label>
          <textarea id="chat-text" value={text} onChange={(e) => setText(e.target.value)} rows={3} style={{ ...inputStyle, resize: 'vertical' }} placeholder="Message to the client's space" />
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
            <label style={{ display: 'flex', gap: '0.4rem', alignItems: 'center', fontSize: '0.85rem', cursor: 'pointer' }}>
              <input type="checkbox" checked={mentionAll} onChange={(e) => setMentionAll(e.target.checked)} /> Notify everyone (@all)
            </label>
            <label style={{ display: 'flex', gap: '0.4rem', alignItems: 'center', fontSize: '0.85rem', cursor: 'pointer', marginRight: 'auto', color: stopTyped ? 'var(--danger)' : 'inherit' }}>
              <input type="checkbox" checked={stopTyped} onChange={(e) => setStopChoice(e.target.checked)} /> Stop the work — deactivate this client
            </label>
            <button type="submit" disabled={!ready || !text.trim()} style={{ ...ghostBtn, borderColor: 'var(--primary)', color: 'var(--primary)', opacity: ready && text.trim() ? 1 : 0.5 }}>{busy ? 'Sending…' : 'Send message'}</button>
          </div>
        </form>
        <ErrorText error={error} />
        {sentTo && !error && <div role="status" style={{ color: 'var(--success)', fontSize: '0.87rem', fontWeight: '600' }}>✓ Sent to {sentTo}{outcome && <div style={{ color: 'var(--foreground)', fontWeight: '500', marginTop: '0.2rem' }}>{outcome}</div>}</div>}
      </div>

      <History rows={history} />
    </div>
  );
}
