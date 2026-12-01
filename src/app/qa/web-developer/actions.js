'use server';

import { revalidatePath } from 'next/cache';
import { getUserWithRole } from '@/lib/authz';
import { getDb } from '@/lib/db';
import { readQaReportInput, fileQaTaskReport } from '@/lib/qaTaskReport';

/**
 * QA reports the Web Developer, either in general or about one of their tasks. It is an ordinary manual QA
 * report: the developer sees it on their Reports page, fixes it within the deadline, and QA confirms.
 */
export async function reportWebDeveloper({ userId, assigneeId, description, severity, link, screenshot, resolveDays }) {
  const session = await getUserWithRole(['qa']);
  if (!session) return { error: 'Not authorized' };

  const input = readQaReportInput({ description, severity, link, screenshot, resolveDays });
  if (input.error) return input;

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
    const result = await fileQaTaskReport(db, {
      qaUserId: session.userId, person: developer, input,
      task: task ? { text: task.task_text, devAssigneeId: task.id } : null,
    });
    for (const path of ['/qa/web-developer', '/qa/reports', '/web-developer/reports']) revalidatePath(path);
    return result;
  } catch (err) {
    console.error('[QA] reportWebDeveloper failed:', err);
    return { error: 'Could not file the report — please try again.' };
  }
}
