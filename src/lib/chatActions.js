'use server';

import { revalidatePath } from 'next/cache';
import { getDb } from '@/lib/db';
import { getUserWithRole } from '@/lib/authz';
import { getSpace, sendAndLog } from '@/lib/clientChat';
import { stopClientWork } from '@/lib/clientStop';
import { moveClientInSheets } from '@/lib/clientSheetMove';
import { MAX_MESSAGE, clientKey, composeMessage, parseSpaceId, parseSpaceLines } from '@/lib/chatText';

const clean = (v) => String(v || '').trim();
const NOT_ALLOWED = { error: 'Not authorized' };

function refresh() {
  revalidatePath('/support/messages');
  revalidatePath('/admin/chat');
}

// Adds what happened in the sheets to the message's history line.
async function noteSheets(db, messageId, sheets) {
  if (!messageId) return;
  const note = `Sheets: ${sheets.ok ? (sheets.results.join(', ') || 'asked') : `NOT moved (${sheets.error})`}`;
  try {
    await db.prepare("UPDATE chat_message_log SET action = CASE WHEN action IS NULL OR action = '' THEN ? ELSE action || ' | ' || ? END WHERE id = ?").run(note, note, messageId);
  } catch (err) {
    console.error('[ClientChat] could not log the sheet move:', err.message);
  }
}

function checkMessage(text) {
  if (!text) return 'Write a message';
  if (text.length > MAX_MESSAGE) return `The message is too long (max ${MAX_MESSAGE} characters)`;
  return null;
}

/* ---------- Sending ---------- */

/**
 * Sends a message into a client's space. A "stop the work" default message (presetId), or the Deactivate box
 * (deactivate), also takes the client out of the running campaigns — only after Google accepted the message.
 */
export async function sendClientMessage({ clientName, text, mentionAll, presetId, deactivate }) {
  const session = await getUserWithRole(['support', 'admin']);
  if (!session) return NOT_ALLOWED;
  const message = clean(text);
  const problem = checkMessage(message);
  if (problem) return { error: problem };
  if (!clean(clientName)) return { error: 'Pick a client' };
  const db = await getDb();
  const space = await getSpace(db, clientName);
  if (!space) return { error: 'No space ID found for this client. Ask the admin to add it.' };
  // Whether a default message deactivates is decided by what the admin set on it, not by the caller.
  const preset = presetId ? await db.prepare('SELECT deactivates_client FROM chat_message_presets WHERE id = ?').get(parseInt(presetId, 10) || 0) : null;
  if (presetId && !preset) return { error: 'That default message no longer exists — refresh the page' };
  const stop = !!deactivate || !!preset?.deactivates_client;

  const result = await sendAndLog(db, {
    userId: session.userId, clientName: space.client_name, spaceId: space.space_id, text: composeMessage(message, !!mentionAll),
  });
  if (result.error || !stop) {
    refresh();
    return result;
  }
  // The sheets are moved by n8n whatever happens to the campaign records here, so it is asked first and on its own.
  const sheets = await moveClientInSheets(space.client_name);
  try {
    const done = await stopClientWork(db, { clientName: space.client_name, userId: session.userId, messageId: result.messageId });
    for (const path of ['/admin/clients', '/admin/web-clients', '/associate', '/web-associate']) revalidatePath(path);
    await noteSheets(db, result.messageId, sheets);
    refresh();
    return { success: true, stopped: true, deactivated: done.map((d) => d.label), sheets };
  } catch (err) {
    await noteSheets(db, result.messageId, sheets);
    console.error('[ClientChat] deactivation failed:', err);
    refresh();
    return { error: 'The message was sent, but the client could NOT be deactivated — tell the admin.' };
  }
}

export async function sendTestMessage({ spaceId, text, mentionAll }) {
  const session = await getUserWithRole(['admin']);
  if (!session) return NOT_ALLOWED;
  const id = parseSpaceId(spaceId);
  if (!id) return { error: 'That is not a space ID' };
  const message = clean(text);
  const problem = checkMessage(message);
  if (problem) return { error: problem };
  const db = await getDb();
  await db.prepare("INSERT INTO settings (key, value) VALUES ('google_chat_test_space', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = CURRENT_TIMESTAMP").run(id);
  const result = await sendAndLog(db, { userId: session.userId, clientName: 'Test message', spaceId: id, text: composeMessage(message, !!mentionAll) });
  refresh();
  return result;
}

/* ---------- Admin: client spaces ---------- */

const upsertSpace = `
  INSERT INTO client_chat_spaces (name_key, client_name, space_id) VALUES (?, ?, ?)
  ON CONFLICT(name_key) DO UPDATE SET client_name = excluded.client_name, space_id = excluded.space_id, updated_at = CURRENT_TIMESTAMP
`;

// Two clients pointing at one space would send one client's messages to another.
async function otherOwner(db, spaceId, nameKey) {
  return db.prepare('SELECT client_name FROM client_chat_spaces WHERE space_id = ? AND name_key != ?').get(spaceId, nameKey);
}

export async function saveClientSpace({ clientName, spaceId, originalKey }) {
  if (!(await getUserWithRole(['admin']))) return NOT_ALLOWED;
  const name = clean(clientName).slice(0, 200);
  const id = parseSpaceId(spaceId);
  if (!name) return { error: 'Enter the client name' };
  if (!id) return { error: 'That is not a space ID' };
  const db = await getDb();
  const key = clientKey(name);
  const previous = clean(originalKey);
  if (previous !== key && (await db.prepare('SELECT 1 FROM client_chat_spaces WHERE name_key = ?').get(key))) {
    return { error: 'This client already has a space — edit that line instead' };
  }
  const owner = await otherOwner(db, id, previous || key);
  if (owner && clientKey(owner.client_name) !== key) return { error: `That space ID already belongs to ${owner.client_name}` };
  if (previous && previous !== key) await db.prepare('DELETE FROM client_chat_spaces WHERE name_key = ?').run(previous);
  await db.prepare(upsertSpace).run(key, name, id);
  refresh();
  return { success: true };
}

export async function bulkSaveSpaces(text) {
  if (!(await getUserWithRole(['admin']))) return NOT_ALLOWED;
  const { entries, bad } = parseSpaceLines(text);
  if (bad.length) return { error: `These lines are not "Client name = space ID": ${bad.slice(0, 3).join(' | ')}` };
  if (entries.length === 0) return { error: 'Paste at least one line' };
  const db = await getDb();
  // Check the whole list against itself and against what is stored before writing anything.
  const next = new Map((await db.prepare('SELECT name_key, client_name, space_id FROM client_chat_spaces').all()).map((s) => [s.name_key, { name: s.client_name, spaceId: s.space_id }]));
  for (const e of entries) next.set(clientKey(e.name), e);
  const owners = new Map();
  for (const e of next.values()) {
    if (owners.has(e.spaceId)) return { error: `One space ID is used for both ${owners.get(e.spaceId)} and ${e.name} — nothing was saved` };
    owners.set(e.spaceId, e.name);
  }
  await db.batch(entries.map((e) => ({ sql: upsertSpace, args: [clientKey(e.name), e.name, e.spaceId] })));
  refresh();
  return { success: true, saved: entries.length };
}

export async function deleteClientSpace(nameKey) {
  if (!(await getUserWithRole(['admin']))) return NOT_ALLOWED;
  const db = await getDb();
  await db.prepare('DELETE FROM client_chat_spaces WHERE name_key = ?').run(clean(nameKey));
  refresh();
  return { success: true };
}

/* ---------- Admin: default messages ---------- */

export async function savePreset({ id, title, message, mentionAll, deactivates }) {
  if (!(await getUserWithRole(['admin']))) return NOT_ALLOWED;
  const label = clean(title).slice(0, 60);
  const body = clean(message);
  if (!label) return { error: 'Give the button a name' };
  const problem = checkMessage(body);
  if (problem) return { error: problem };
  const db = await getDb();
  const presetId = parseInt(id, 10);
  if (presetId) {
    await db.prepare('UPDATE chat_message_presets SET title = ?, message = ?, mention_all = ?, deactivates_client = ? WHERE id = ?').run(label, body, mentionAll ? 1 : 0, deactivates ? 1 : 0, presetId);
  } else {
    await db.prepare('INSERT INTO chat_message_presets (title, message, mention_all, deactivates_client, sort_order) VALUES (?, ?, ?, ?, (SELECT COALESCE(MAX(sort_order), 0) + 1 FROM chat_message_presets))')
      .run(label, body, mentionAll ? 1 : 0, deactivates ? 1 : 0);
  }
  refresh();
  return { success: true };
}

export async function deletePreset(id) {
  if (!(await getUserWithRole(['admin']))) return NOT_ALLOWED;
  const db = await getDb();
  await db.prepare('DELETE FROM chat_message_presets WHERE id = ?').run(parseInt(id, 10) || 0);
  refresh();
  return { success: true };
}

export async function disconnectGoogleChat() {
  if (!(await getUserWithRole(['admin']))) return NOT_ALLOWED;
  const db = await getDb();
  await db.prepare('DELETE FROM google_chat_connection').run();
  refresh();
  return { success: true };
}
