// Messages to the clients' Google Chat spaces. They are sent through one connected Google account (OAuth,
// scope chat.messages.create — it can only post messages), which must be a member of each space. Which
// space belongs to which client is kept in client_chat_spaces, by client name (clients are copied into
// every month's campaign, so their ids change).
import { getSeoClientNames } from '@/lib/support';
import { clientKey } from '@/lib/chatText';
import { loadStopPlanner } from '@/lib/clientStop';

export const CHAT_SCOPE = 'https://www.googleapis.com/auth/chat.messages.create';
// The two Google addresses can be pointed elsewhere for local testing only.
const tokenUrl = () => process.env.GOOGLE_CHAT_TOKEN_URL || 'https://oauth2.googleapis.com/token';
const apiBase = () => process.env.GOOGLE_CHAT_API_BASE || 'https://chat.googleapis.com';

export function chatConfig() {
  return {
    clientId: process.env.GOOGLE_CHAT_CLIENT_ID || '',
    clientSecret: process.env.GOOGLE_CHAT_CLIENT_SECRET || '',
    redirectUri: process.env.GOOGLE_CHAT_REDIRECT_URI || '',
    // If set, only this Google account can be connected.
    sender: (process.env.GOOGLE_CHAT_SENDER || '').trim().toLowerCase(),
  };
}

export async function requestToken(params) {
  const { clientId, clientSecret } = chatConfig();
  const res = await fetch(tokenUrl(), {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, ...params }),
    signal: AbortSignal.timeout(20000),
  });
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, data };
}

export async function saveConnection(db, { email, refreshToken, accessToken, expiresIn, userId }) {
  await db.prepare('DELETE FROM google_chat_connection').run();
  await db.prepare('INSERT INTO google_chat_connection (id, email, refresh_token, access_token, expires_at, connected_by) VALUES (1, ?, ?, ?, ?, ?)')
    .run(email, refreshToken, accessToken, Date.now() + (expiresIn || 3600) * 1000, userId);
}

// Who is connected — never returns the tokens.
export async function getConnection(db) {
  const row = await db.prepare('SELECT email, connected_at FROM google_chat_connection WHERE id = 1').get();
  return row ? { email: row.email, connectedAt: row.connected_at } : null;
}

class ChatError extends Error {}

async function getAccessToken(db) {
  const row = await db.prepare('SELECT refresh_token, access_token, expires_at FROM google_chat_connection WHERE id = 1').get();
  if (!row) throw new ChatError('Google Chat is not connected yet — ask the admin to connect it.');
  if (row.access_token && Number(row.expires_at) > Date.now() + 60000) return row.access_token;
  const { ok, data } = await requestToken({ grant_type: 'refresh_token', refresh_token: row.refresh_token });
  if (!ok || !data.access_token) {
    if (data.error === 'invalid_grant') throw new ChatError('The Google Chat connection has expired — ask the admin to connect it again.');
    throw new ChatError(`Google sign-in failed (${data.error || 'unknown error'}).`);
  }
  await db.prepare('UPDATE google_chat_connection SET access_token = ?, expires_at = ? WHERE id = 1')
    .run(data.access_token, Date.now() + (data.expires_in || 3600) * 1000);
  return data.access_token;
}

async function postMessage(db, spaceId, text) {
  const token = await getAccessToken(db);
  const res = await fetch(`${apiBase()}/v1/spaces/${encodeURIComponent(spaceId)}/messages`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json; charset=UTF-8' },
    body: JSON.stringify({ text }),
    signal: AbortSignal.timeout(20000),
  });
  const data = await res.json().catch(() => ({}));
  if (res.ok) return data.name || null;
  const detail = String(data.error?.message || `Google Chat responded ${res.status}`).slice(0, 300);
  if (res.status === 404) throw new ChatError(`Space not found — check the space ID, and that the sending account is a member. (${detail})`);
  if (res.status === 403) throw new ChatError(`Google refused the message — check that the sending account is a member of this space. (${detail})`);
  throw new ChatError(detail);
}

/**
 * Sends one message and records it. The same text to the same space within 30 seconds is refused, so
 * a double click or a second person pressing the same button doesn't post it twice.
 */
export async function sendAndLog(db, { userId, clientName, spaceId, text }) {
  const claim = await db.prepare(`
    INSERT INTO chat_message_log (user_id, client_name, space_id, message_text)
    SELECT ?, ?, ?, ?
    WHERE NOT EXISTS (
      SELECT 1 FROM chat_message_log
      WHERE space_id = ? AND message_text = ? AND status != 'failed' AND created_at > datetime('now', '-30 seconds')
    )
  `).run(userId, clientName, spaceId, text, spaceId, text);
  if (!claim.changes) return { error: 'This exact message was just sent to this client — wait half a minute before sending it again.' };
  const id = claim.lastInsertRowid;
  try {
    const name = await postMessage(db, spaceId, text);
    await db.prepare("UPDATE chat_message_log SET status = 'sent', google_message_name = ? WHERE id = ?").run(name, id);
    return { success: true, messageId: id };
  } catch (err) {
    // A timeout or dropped connection can't tell us whether Google got the message.
    const known = err instanceof ChatError;
    const message = known ? err.message : 'No clear answer from Google — check the space before sending again.';
    if (!known) console.error('[ClientChat] send failed:', err);
    await db.prepare("UPDATE chat_message_log SET status = 'failed', error = ? WHERE id = ?").run(message, id);
    return { error: message };
  }
}

export async function getSpace(db, clientName) {
  return db.prepare('SELECT client_name, space_id FROM client_chat_spaces WHERE name_key = ?').get(clientKey(clientName));
}

export async function loadSpaces(db) {
  return db.prepare('SELECT name_key, client_name, space_id FROM client_chat_spaces ORDER BY name_key').all();
}

// Everyone a message can be picked for: the active SEO clients plus every client that has a space
// (that includes deactivated and web-only clients). spaceId is null where none is stored; `stops` lists
// the campaigns "Stop the Work" would deactivate it in.
export async function loadClientList(db) {
  const [spaces, seo, planStop] = await Promise.all([loadSpaces(db), getSeoClientNames(db), loadStopPlanner(db)]);
  const list = new Map(spaces.map((s) => [s.name_key, { name: s.client_name, spaceId: s.space_id }]));
  for (const name of seo) if (!list.has(clientKey(name))) list.set(clientKey(name), { name, spaceId: null });
  return [...list.values()]
    .map((c) => ({ ...c, stops: planStop(c.name).map((t) => ({ label: t.label, name: t.name })) }))
    .sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase()));
}

export async function loadPresets(db) {
  return db.prepare('SELECT id, title, message, mention_all, deactivates_client FROM chat_message_presets ORDER BY sort_order, id').all();
}

export async function loadHistory(db, limit = 50) {
  return db.prepare(`
    SELECT l.id, l.client_name, l.message_text, l.status, l.error, l.action, l.created_at, u.name AS sent_by
    FROM chat_message_log l LEFT JOIN users u ON u.id = l.user_id
    ORDER BY l.id DESC LIMIT ?
  `).all(limit);
}
