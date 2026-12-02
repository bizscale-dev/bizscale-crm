import { SEO_SUPPORT_RANGES } from '@/lib/qaClientOwners';

// "GBP Posting" tasks (kind = 'gbp_posting'): each assignee gets a checkbox for every active client of their
// Support numbers (M Hussain 1-4, Hamza 5-7, Mudassar 8-10), with the client's GBP link from the sheet under it.
// Returns { names, links } (same order), or null when the person owns no range or has no clients.
export async function gbpChecklistFor(db, userName) {
  const range = SEO_SUPPORT_RANGES.find((r) => r.managerName.toLowerCase() === String(userName || '').trim().toLowerCase());
  if (!range) return null;
  const campaign = await db.prepare(`
    SELECT id FROM campaigns ORDER BY (status = 'active') DESC, id DESC LIMIT 1
  `).get();
  if (!campaign) return null;
  const clients = await db.prepare(`
    SELECT TRIM(name) AS name, TRIM(COALESCE(gbp_link, '')) AS link FROM clients
    WHERE campaign_id = ? AND is_active = 1 AND support_number BETWEEN ? AND ?
    ORDER BY support_number, sort_order, id
  `).all(campaign.id, range.from, range.to);
  if (clients.length === 0) return null;
  return { names: clients.map((c) => c.name), links: clients.map((c) => c.link) };
}

// Writes one assignee's own client list onto their row of a task.
export async function setGbpChecklist(db, assigneeId, list) {
  await db.prepare('UPDATE manager_task_assignees SET checklist = ?, checklist_links = ? WHERE id = ?')
    .run(JSON.stringify(list.names), JSON.stringify(list.links), assigneeId);
}
