// Tasks QA assigns, either straight away or scheduled. A scheduled one is only a row in
// qa_scheduled_tasks until its time comes, so nobody sees it early; it then becomes ordinary manager /
// associate tasks. Release is triggered every minute by the server (/api/cron/release-scheduled-tasks)
// and also whenever someone's portal checks for notifications or opens a tasks page.
import { getDb } from '@/lib/db';
import { createNotificationsForUsers, getTasksLinkForRole } from '@/lib/notifications';
import { MANAGER_TIER_ROLES, ASSOCIATE_TIER_ROLES } from '@/app/qa/assign-tasks/roles';

const PKT_OFFSET_MS = 5 * 60 * 60 * 1000; // Pakistan has no daylight saving
const utcText = (ms) => new Date(ms).toISOString().slice(0, 19).replace('T', ' ');

/** A Pakistan date + time as the UTC text the database uses, or '' if it isn't a real moment. */
export function pktToUtc(date, time) {
  const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date || '');
  const t = /^(\d{1,2}):(\d{2})$/.exec(time || '');
  if (!d || !t || +t[1] > 23 || +t[2] > 59) return '';
  const ms = Date.UTC(+d[1], +d[2] - 1, +d[3], +t[1], +t[2]);
  if (new Date(ms).toISOString().slice(0, 10) !== date) return ''; // e.g. 31 February
  return utcText(ms - PKT_OFFSET_MS);
}

export const nowUtc = () => utcText(Date.now());

/** The people among `ids` who can be given a task now (active, assignable role). */
export async function assignablePeople(db, ids) {
  if (ids.length === 0) return [];
  const roles = [...MANAGER_TIER_ROLES, ...ASSOCIATE_TIER_ROLES];
  return db.prepare(`
    SELECT id, name, role FROM users
    WHERE id IN (${ids.map(() => '?').join(',')}) AND role IN (${roles.map(() => '?').join(',')}) AND is_active = 1
  `).all(...ids, ...roles);
}

/** Creates the task rows (inside the caller's transaction): managers and associates use separate tables. */
export async function insertQaTask(tx, { taskText, dueDate, dueTime, urgency, createdBy, people }) {
  const tiers = [
    ['manager_tasks', 'manager_task_assignees', MANAGER_TIER_ROLES],
    ['associate_tasks', 'associate_task_assignees', ASSOCIATE_TIER_ROLES],
  ];
  for (const [table, assignees, roles] of tiers) {
    const group = people.filter((p) => roles.includes(p.role));
    if (group.length === 0) continue;
    const r = await tx.prepare(`INSERT INTO ${table} (task_text, due_date, due_time, created_by, urgency) VALUES (?, ?, ?, ?, ?)`)
      .run(taskText, dueDate, dueTime, createdBy, urgency);
    for (const p of group) await tx.prepare(`INSERT INTO ${assignees} (task_id, user_id) VALUES (?, ?)`).run(r.lastInsertRowid, p.id);
  }
}

/** Notifies each person, grouped by role because their Tasks page differs per role. */
export async function notifyQaTask(db, people, { taskText, dueDate, dueTime }) {
  const byRole = new Map();
  for (const p of people) {
    if (!byRole.has(p.role)) byRole.set(p.role, []);
    byRole.get(p.role).push(p.id);
  }
  for (const [role, userIds] of byRole) {
    await createNotificationsForUsers(db, userIds, {
      title: 'New Task from QA',
      message: `${taskText.slice(0, 140)} — due ${dueDate} ${dueTime}`,
      link: getTasksLinkForRole(role),
    });
  }
}

const idsOf = (json) => { try { const v = JSON.parse(json); return Array.isArray(v) ? v.map(Number).filter(Boolean) : []; } catch { return []; } };

async function releaseOne(db, row) {
  const people = await assignablePeople(db, idsOf(row.assignee_ids));
  if (people.length === 0) {
    const gone = await db.prepare("UPDATE qa_scheduled_tasks SET status = 'failed', error = ? WHERE id = ? AND status = 'scheduled'")
      .run('None of the selected people can be given a task any more', row.id);
    if (gone.changes) {
      await createNotificationsForUsers(db, [row.created_by], { title: 'Scheduled task not sent', message: row.task_text.slice(0, 140), link: '/qa/assign-tasks' });
    }
    return;
  }
  const task = { taskText: row.task_text, dueDate: row.due_date, dueTime: row.due_time, urgency: row.urgency, createdBy: row.created_by, people };
  // Claim and create in one transaction: it happens exactly once, or not at all and is retried.
  const send = db.transaction(async (tx) => {
    const claimed = await tx.prepare("UPDATE qa_scheduled_tasks SET status = 'released', released_at = CURRENT_TIMESTAMP WHERE id = ? AND status = 'scheduled'").run(row.id);
    if (!claimed.changes) return false;
    await insertQaTask(tx, task);
    return true;
  });
  if (await send()) await notifyQaTask(db, people, task);
}

/** Sends every scheduled task whose time has come. Never throws — it runs inside page loads and polls. */
export async function releaseDueQaTasks(existingDb) {
  try {
    const db = existingDb || await getDb();
    const due = await db.prepare(`
      SELECT id, task_text, due_date, due_time, urgency, created_by, assignee_ids FROM qa_scheduled_tasks
      WHERE status = 'scheduled' AND release_at <= ? ORDER BY release_at, id LIMIT 20
    `).all(nowUtc());
    let released = 0;
    for (const row of due) {
      try {
        await releaseOne(db, row);
        released += 1;
      } catch (err) {
        console.error(`[QA] scheduled task ${row.id} not sent yet:`, err.message);
      }
    }
    return released;
  } catch (err) {
    console.error('[QA] releasing scheduled tasks failed:', err.message);
    return 0;
  }
}
