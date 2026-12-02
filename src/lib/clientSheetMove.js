// "Stop the Work" also moves the client out of the Active Clients tab of the Google Sheets. That is done by an
// n8n workflow ("Remove Client - Move to Old Clients"): we POST { clientName } to its webhook, it looks the
// client up in both sheets, moves the row and answers { client, results: [{ sheet, status }] }.
const DEFAULT_URL = 'https://n8n.bizscale.pk/webhook/remove-client';
const WAIT_MS = 45000; // the workflow reads, copies and deletes in two sheets

/**
 * Asks n8n to move the client in the sheets. Never throws: { ok: true, results: ['<sheet>: <status>'] } or
 * { ok: false, error }. Sending a message must not depend on it, so the caller only reports what happened.
 */
export async function moveClientInSheets(clientName) {
  const url = process.env.N8N_REMOVE_CLIENT_WEBHOOK_URL || DEFAULT_URL;
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ clientName: String(clientName || '').trim() }),
      signal: AbortSignal.timeout(WAIT_MS),
      cache: 'no-store',
    });
    if (!res.ok) {
      console.error('[ClientSheet] n8n answered', res.status);
      return { ok: false, error: res.status === 404 ? 'the n8n workflow is not published (404)' : `n8n answered ${res.status}` };
    }
    const data = await res.json().catch(() => null);
    const results = Array.isArray(data?.results)
      ? data.results.map((r) => `${r?.sheet || 'Sheet'}: ${r?.status || 'done'}`)
      : [];
    return { ok: true, results };
  } catch (err) {
    console.error('[ClientSheet] could not reach n8n:', err.message);
    return { ok: false, error: err.name === 'TimeoutError' ? 'n8n took too long to answer' : 'could not reach n8n' };
  }
}
