import { getDb } from './db';
import { getWorkingDays } from './offDays';
import { getOffDaysSet } from './webSeoCampaignOffDays';
import { pakistanDate } from './qaAssociateWork';

const LINK_TYPES = { web2: 'webseo_web2_target', guestpost: 'webseo_guestpost_target' };

/**
 * Web SEO Associate task schedule: each associate's clients are split into 3 batches
 * (A/B/C) of roughly equal size. Batches rotate A→B→C→A... across the Web SEO
 * campaign's working days (weekends and admin-marked off-days skipped, same as the
 * SEO/writer generators), so each visit only a third of an associate's clients are
 * worked.
 *
 * Because 16 working days doesn't divide evenly by 3, batches don't all get the same
 * number of visits (e.g. batch A gets 6, batches B/C get 5 over 16 days) — the per-visit
 * target count is computed per client so the monthly total still lands exactly on the
 * campaign's configured target regardless of which batch a client is in.
 */
export async function generateWebSeoTasks(webSeoCampaignId) {
  const db = await getDb();
  const campaign = await db.prepare('SELECT * FROM webseo_campaigns WHERE id = ?').get(webSeoCampaignId);
  if (!campaign) throw new Error('Web SEO campaign not found');

  const totalDays = campaign.total_days || 16;
  const offDays = await getOffDaysSet(webSeoCampaignId);

  const monthlyTargets = {};
  for (const [type, field] of Object.entries(LINK_TYPES)) {
    monthlyTargets[type] = campaign[field] ?? 0;
  }

  // total_days means working days — the calendar range extends past weekends/off-days
  // as needed to fit all of them, same as generateSEOTasks/writerOffpageSync.
  const workingDays = getWorkingDays(campaign.start_date, totalDays, offDays);

  const associates = await db.prepare(`
    SELECT DISTINCT u.id, u.name
    FROM users u
    JOIN web_clients wc ON wc.assigned_associate_id = u.id AND wc.webseo_campaign_id = ? AND wc.is_active = 1
    WHERE u.role = 'web_seo_associate' AND u.is_active = 1
    ORDER BY u.name
  `).all(webSeoCampaignId);

  // Regeneration wipes and rebuilds every task row (needed since adding/removing a
  // client shifts batch assignments), which would otherwise reset completed_count to 0
  // for every already-passed visit — the completed-links sync only ever writes to
  // *today's* row, so a wiped past visit can never be refilled. Snapshot existing
  // progress first, keyed by (client, day, post type) — that combination stays stable
  // across regenerations since new clients are appended to a batch rather than inserted
  // into existing slots — so it can be re-applied to the freshly generated rows below.
  const priorCompleted = new Map();
  const priorRows = await db.prepare(`
    SELECT client_id, day_number, post_type, completed_count
    FROM webseo_tasks
    WHERE webseo_campaign_id = ? AND completed_count > 0
  `).all(webSeoCampaignId);
  for (const row of priorRows) {
    priorCompleted.set(`${row.client_id}|${row.day_number}|${row.post_type}`, row.completed_count);
  }

  // A visit that has already passed is only rebuilt if that exact row existed before. A client added or switched
  // on part-way through the month therefore only gets today and later — rebuilding the whole month for them would
  // leave "overdue" tasks nobody could have done.
  const priorKeys = new Set(
    (await db.prepare('SELECT client_id, day_number, post_type FROM webseo_tasks WHERE webseo_campaign_id = ?').all(webSeoCampaignId))
      .map((r) => `${r.client_id}|${r.day_number}|${r.post_type}`)
  );
  const today = pakistanDate(0);

  // Days up to and including today are never rewritten: a rebuild reshuffles the batches whenever a client is added,
  // removed or moved, and would otherwise lose finished work or hand today's visit to another associate. Those rows
  // are kept exactly as they are; for such a client only tomorrow onwards is rebuilt. (A day since marked off, or a
  // deactivated client, still drops out.)
  const workingDates = new Set(workingDays.map((d) => d.dateStr));
  const keptRows = (await db.prepare(`
    SELECT t.client_id, t.associate_id, t.day_number, t.task_date, t.post_type, t.target_count, t.completed_count, t.admin_label
    FROM webseo_tasks t
    JOIN web_clients wc ON wc.id = t.client_id AND wc.is_active = 1
    WHERE t.webseo_campaign_id = ? AND t.task_date <= ?
  `).all(webSeoCampaignId, today)).filter((r) => workingDates.has(r.task_date));
  const keptClients = new Set(keptRows.map((r) => r.client_id));

  // Visits an admin placed by hand on a later day (admin_label set) are kept as they are, and a client that has any gets
  // no rotation visits at all, so its work lands only on the days chosen. Only for a client still active and still with
  // the associate the visit was given to.
  const handRows = (await db.prepare(`
    SELECT t.client_id, t.associate_id, t.day_number, t.task_date, t.post_type, t.target_count, t.completed_count, t.admin_label
    FROM webseo_tasks t
    JOIN web_clients wc ON wc.id = t.client_id AND wc.is_active = 1 AND wc.assigned_associate_id = t.associate_id
    WHERE t.webseo_campaign_id = ? AND t.task_date > ? AND t.admin_label IS NOT NULL
  `).all(webSeoCampaignId, today)).filter((r) => workingDates.has(r.task_date));
  const handClients = new Set(handRows.map((r) => r.client_id));

  await db.prepare('DELETE FROM webseo_tasks WHERE webseo_campaign_id = ?').run(webSeoCampaignId);

  const rows = [...keptRows, ...handRows].map((r) => ({ ...r, webseo_campaign_id: webSeoCampaignId }));

  for (const associate of associates) {
    const clients = await db.prepare(`
      SELECT id FROM web_clients WHERE webseo_campaign_id = ? AND assigned_associate_id = ? AND is_active = 1 ORDER BY id
    `).all(webSeoCampaignId, associate.id);

    if (clients.length === 0) continue;

    // Split into 3 batches as evenly as possible (e.g. 17 -> 6/6/5, 18 -> 6/6/6).
    const base = Math.floor(clients.length / 3);
    const remainder = clients.length % 3;
    const batches = [[], [], []];
    let idx = 0;
    for (let b = 0; b < 3; b++) {
      const size = base + (b < remainder ? 1 : 0);
      batches[b] = clients.slice(idx, idx + size);
      idx += size;
    }

    for (let b = 0; b < 3; b++) {
      const batchClients = batches[b];
      if (batchClients.length === 0) continue;

      // This batch's visit days: every 3rd working day starting at offset b.
      const visitDays = workingDays.filter((_, i) => i % 3 === b);
      const visitCount = visitDays.length;
      if (visitCount === 0) continue;

      for (const client of batchClients) {
        for (const [postType, monthlyTarget] of Object.entries(monthlyTargets)) {
          if (monthlyTarget <= 0) continue;

          // Distribute the monthly target across this batch's visits so the total
          // exactly equals monthlyTarget regardless of how many visits the batch gets.
          const perVisitBase = Math.floor(monthlyTarget / visitCount);
          const extraVisits = monthlyTarget % visitCount;

          visitDays.forEach((visit, vIdx) => {
            const count = perVisitBase + (vIdx < extraVisits ? 1 : 0);
            const priorKey = `${client.id}|${visit.dayNumber}|${postType}`;
            // Past visit with no earlier row (first run of a brand-new campaign has no rows at all, so nothing is skipped).
            const skipPast = priorKeys.size > 0 && visit.dateStr < today && !priorKeys.has(priorKey);
            const alreadyKept = keptClients.has(client.id) && visit.dateStr <= today;
            if (count > 0 && !skipPast && !alreadyKept && !handClients.has(client.id)) {
              rows.push({
                webseo_campaign_id: webSeoCampaignId,
                client_id: client.id,
                associate_id: associate.id,
                day_number: visit.dayNumber,
                task_date: visit.dateStr,
                post_type: postType,
                target_count: count,
                completed_count: priorCompleted.get(priorKey) || 0,
              });
            }
          });
        }
      }
    }
  }

  if (rows.length > 0) {
    const insertSql = `
      INSERT INTO webseo_tasks (webseo_campaign_id, client_id, associate_id, day_number, task_date, post_type, target_count, completed_count, admin_label)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `;
    await db.batch(rows.map(r => ({
      sql: insertSql,
      args: [r.webseo_campaign_id, r.client_id, r.associate_id, r.day_number, r.task_date, r.post_type, r.target_count, r.completed_count, r.admin_label || null],
    })));
  }

  return { success: true, taskCount: rows.length, associateCount: associates.length };
}
