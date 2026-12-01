'use server';

import { revalidatePath } from 'next/cache';
import { getUserWithRole } from '@/lib/authz';
import { getDb } from '@/lib/db';
import { createNotificationsForUsers, getReportsLinkForRole } from '@/lib/notifications';
import { parseResolveDays, QA_SEVERITIES, QA_MAX_SCREENSHOT_BASE64 } from '@/lib/qaReports';

const clean = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

/**
 * QA reports the Web Developer, either in general or about one of their tasks. It is an ordinary manual QA
 * report: the developer sees it on their Reports page, fixes it within the deadline, and QA confirms.
 */
export async function reportWebDeveloper({ userId, assigneeId, description, severity, link, screenshot, resolveDays }) {
  const session = await getUserWithRole(['qa']);
  if (!session) return { error: 'Not authorized' };

  const note = clean(description, 3000);
  const level = clean(severity, 10).toLowerCase();
  if (!note) return { error: 'Describe the problem' };
  if (!QA_SEVERITIES.includes(level)) return { error: 'Pick a severity (high, medium or low)' };
  let url = clean(link, 2000);
  if (url) {
    if (!/^https?:\/\//i.test(url)) url = `https://${url}`;
    try { new URL(url); } catch { return { error: 'That link does not look valid' }; }
  }
  if (screenshot && (typeof screenshot !== 'string' || !/^data:image\/[a-z0-9.+-]+;base64,/i.test(screenshot))) return { error: 'The picture looks invalid — try attaching it again' };
  if (screenshot && screenshot.length > QA_MAX_SCREENSHOT_BASE64) return { error: 'The picture is too large (max 2MB)' };
  const days = parseResolveDays(resolveDays);

  try {
    const db = await getDb();
    const developer = await db.prepare("SELECT id, name, role FROM users WHERE id = ? AND role = 'web_developer_seo' AND is_active = 1").get(parseInt(userId, 10) || 0);
    if (!developer) return { error: 'Web Developer not found' };

    let task = null;
    if (assigneeId) {
      task = await db.prepare(`
        SELECT a.id, t.task_text FROM associate_task_assignees a JOIN associate_tasks t ON t.id = a.task_id
        WHERE a.id = ? AND a.user_id = ?
      `).get(parseInt(assigneeId, 10) || 0, developer.id);
      if (!task) return { error: 'That task was not found — refresh the page' };
    }
    const short = task ? task.task_text.replace(/\s+/g, ' ').slice(0, 80) : '';

    await db.prepare(`
      INSERT INTO qa_reports
        (qa_user_id, manager_id, eod_report_id, eod_entry_id, report_date, web_client_name, page_url, work_done, note,
         source, title, issue, severity, screenshot_base64, issue_group, resolve_days, dev_assignee_id)
      VALUES (?, ?, 0, 0, ?, '', ?, NULL, ?, 'manual', ?, ?, ?, ?, ?, ?, ?)
    `).run(
      session.userId, developer.id, new Date().toISOString().split('T')[0], url || null, note,
      task ? `Task: ${short}` : null, task ? task.task_text.slice(0, 500) : null, level, screenshot || null, crypto.randomUUID(), days,
      task ? task.id : null,
    );

    await createNotificationsForUsers(db, [developer.id], {
      title: `New ${level} severity QA report`,
      message: `${short ? `${short}: ` : ''}${note.slice(0, 100)} — resolve within ${days} working day${days === 1 ? '' : 's'}`,
      link: getReportsLinkForRole(developer.role),
    });
    for (const path of ['/qa/web-developer', '/qa/reports', '/web-developer/reports']) revalidatePath(path);
    return { success: true, name: developer.name, days };
  } catch (err) {
    console.error('[QA] reportWebDeveloper failed:', err);
    return { error: 'Could not file the report — please try again.' };
  }
}
