import { createNotificationsForUsers, getReportsLinkForRole } from '@/lib/notifications';
import { parseResolveDays, QA_SEVERITIES, QA_MAX_SCREENSHOT_BASE64 } from '@/lib/qaReports';

const clean = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

/** Checks what QA typed in the report form. Returns { error } or the cleaned values. */
export function readQaReportInput({ description, severity, link, screenshot, resolveDays }) {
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
  return { note, level, url: url || null, screenshot: screenshot || null, days: parseResolveDays(resolveDays) };
}

/**
 * Files an ordinary manual QA report on `person` and notifies them: they see it on their Reports page, fix it
 * within the deadline, and QA confirms. `task` (optional) is the task it is about: { text, devAssigneeId }
 * for an associate-tier task or { text, taskAssigneeId } for a manager task.
 */
export async function fileQaTaskReport(db, { qaUserId, person, task, input }) {
  const { note, level, url, screenshot, days } = input;
  const short = task ? task.text.replace(/\s+/g, ' ').slice(0, 80) : '';

  await db.prepare(`
    INSERT INTO qa_reports
      (qa_user_id, manager_id, eod_report_id, eod_entry_id, report_date, web_client_name, page_url, work_done, note,
       source, title, issue, severity, screenshot_base64, issue_group, resolve_days, dev_assignee_id, task_assignee_id)
    VALUES (?, ?, 0, 0, ?, '', ?, NULL, ?, 'manual', ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    qaUserId, person.id, new Date().toISOString().split('T')[0], url, note,
    task ? `Task: ${short}` : null, task ? task.text.slice(0, 500) : null, level, screenshot, crypto.randomUUID(), days,
    task?.devAssigneeId || null, task?.taskAssigneeId || null,
  );

  await createNotificationsForUsers(db, [person.id], {
    title: `New ${level} severity QA report`,
    message: `${short ? `${short}: ` : ''}${note.slice(0, 100)} — resolve within ${days} working day${days === 1 ? '' : 's'}`,
    link: getReportsLinkForRole(person.role),
  });
  return { success: true, name: person.name, days };
}
