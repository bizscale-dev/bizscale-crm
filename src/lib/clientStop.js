// "Stop the Work": takes a client out of the running campaigns (SEO and Web SEO), the same way the admin's
// Deactivate button does — inactive, marked as deactivated by hand so the nightly sheet syncs leave it
// off, and its upcoming tasks removed. The removed tasks are kept in client_stop_log.
import { createNotificationsForUsers } from '@/lib/notifications';

const norm = (s) => String(s || '').toLowerCase().replace(/&/g, ' and ').replace(/\b(llc|llp|inc)\b/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim();

// The records that are this client: same name (ignoring "LLC", "&", punctuation). If there is none, the
// only one whose name starts with it or the other way round ("Blue Pacific" / "Blue Pacific Cape Cod");
// with two such candidates nothing is guessed.
function matching(records, clientName) {
  const wanted = norm(clientName);
  if (!wanted) return [];
  const names = (r) => [r.name, r.business_name].map(norm).filter(Boolean);
  const exact = records.filter((r) => names(r).includes(wanted));
  if (exact.length) return exact;
  const close = records.filter((r) => names(r).some((n) => n.startsWith(`${wanted} `) || wanted.startsWith(`${n} `)));
  return close.length === 1 ? close : [];
}

const CAMPAIGNS = [
  {
    kind: 'seo', label: 'SEO', campaigns: 'campaigns', clients: 'clients', campaignColumn: 'campaign_id', tasks: 'seo_tasks',
    taskCampaignColumn: 'campaign_id', extra: 'NULL AS business_name', link: '/admin/clients',
  },
  {
    kind: 'web', label: 'Web SEO', campaigns: 'webseo_campaigns', clients: 'web_clients', campaignColumn: 'webseo_campaign_id', tasks: 'webseo_tasks',
    taskCampaignColumn: 'webseo_campaign_id', extra: 'business_name', link: '/admin/web-clients',
  },
];

/** A function telling, for a client name, which active campaign records "Stop the Work" would deactivate. */
export async function loadStopPlanner(db) {
  const sets = [];
  for (const c of CAMPAIGNS) {
    const campaign = await db.prepare(`SELECT id, name FROM ${c.campaigns} WHERE status = 'active' ORDER BY id DESC LIMIT 1`).get();
    if (!campaign) continue;
    const records = await db.prepare(`
      SELECT id, TRIM(name) AS name, ${c.extra}, assigned_associate_id FROM ${c.clients} WHERE ${c.campaignColumn} = ? AND is_active = 1
    `).all(campaign.id);
    sets.push({ ...c, campaign, records });
  }
  return (clientName) => sets.flatMap((s) => matching(s.records, clientName).map((r) => ({
    kind: s.kind, id: r.id, name: r.name, campaignId: s.campaign.id, associateId: r.assigned_associate_id || null,
    label: `${s.label} campaign ${s.campaign.name}`,
  })));
}

/**
 * Deactivates the client everywhere it is active. Returns what was deactivated (maybe nothing). All of it
 * happens in one transaction.
 */
export async function stopClientWork(db, { clientName, userId, messageId }) {
  const targets = (await loadStopPlanner(db))(clientName);
  if (targets.length === 0) return [];
  const today = new Date().toISOString().split('T')[0]; // as the admin's Deactivate: today's tasks are kept

  const run = db.transaction(async (tx) => {
    const done = [];
    for (const t of targets) {
      const c = CAMPAIGNS.find((x) => x.kind === t.kind);
      const changed = await tx.prepare(`UPDATE ${c.clients} SET is_active = 0, manually_deactivated = 1 WHERE id = ? AND is_active = 1`).run(t.id);
      if (!changed.changes) continue;
      const where = `client_id = ? AND ${c.taskCampaignColumn} = ? AND task_date > ?`;
      const removed = await tx.prepare(`SELECT * FROM ${c.tasks} WHERE ${where}`).all(t.id, t.campaignId, today);
      await tx.prepare(`DELETE FROM ${c.tasks} WHERE ${where}`).run(t.id, t.campaignId, today);
      await tx.prepare(`
        INSERT INTO client_stop_log (message_id, user_id, kind, client_id, client_name, campaign_id, removed_tasks)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(messageId || null, userId, t.kind, t.id, t.name, t.campaignId, JSON.stringify(removed.map((r) => ({ ...r }))));
      done.push({ ...t, removedTasks: removed.length });
    }
    if (done.length && messageId) {
      await tx.prepare('UPDATE chat_message_log SET action = ? WHERE id = ?').run(`Deactivated: ${done.map((d) => d.label).join(', ')}`, messageId);
    }
    return done;
  });
  const done = await run();

  // Telling people is a courtesy: it must not make a completed deactivation look failed.
  try {
    if (done.length) {
      const admins = await db.prepare("SELECT id FROM users WHERE role = 'admin' AND is_active = 1").all();
      const who = (await db.prepare('SELECT name FROM users WHERE id = ?').get(userId))?.name || 'Support';
      await createNotificationsForUsers(db, admins.map((a) => a.id), {
        title: 'Client deactivated — Stop the Work',
        message: `${who} stopped work for ${clientName} (${done.map((d) => d.label).join(', ')})`,
        link: done[0].kind === 'web' ? '/admin/web-clients' : '/admin/clients',
      });
      for (const d of done.filter((x) => x.associateId)) {
        await createNotificationsForUsers(db, [d.associateId], {
          title: 'Stop the Work', message: `Stop working on ${d.name} — the client has been deactivated.`, link: d.kind === 'web' ? '/web-associate' : '/associate',
        });
      }
    }
  } catch (err) {
    console.error('[ClientStop] notifications failed:', err.message);
  }
  return done;
}
