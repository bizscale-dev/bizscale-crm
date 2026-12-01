'use server';

import { revalidatePath } from 'next/cache';
import { getUserWithRole } from '@/lib/authz';
import { getDb } from '@/lib/db';
import { readQaReportInput, fileQaTaskReport } from '@/lib/qaTaskReport';

// The two kinds of card on the Designers page: 'a12' is a Graphics Designer's task, 'm5' the Executive's.
const KINDS = {
  a: { assignees: 'associate_task_assignees', tasks: 'associate_tasks', role: 'graphic_designer', link: 'devAssigneeId' },
  m: { assignees: 'manager_task_assignees', tasks: 'manager_tasks', role: 'graphic_designer_executive', link: 'taskAssigneeId' },
};

/** QA reports one task of a Graphics Designer or of the Graphic Designer Executive. */
export async function reportDesignerTask({ assigneeId, description, severity, link, screenshot, resolveDays }) {
  const session = await getUserWithRole(['qa']);
  if (!session) return { error: 'Not authorized' };

  const match = /^([am])(\d+)$/.exec(String(assigneeId || ''));
  if (!match) return { error: 'Invalid task' };
  const kind = KINDS[match[1]];
  const input = readQaReportInput({ description, severity, link, screenshot, resolveDays });
  if (input.error) return input;

  try {
    const db = await getDb();
    const row = await db.prepare(`
      SELECT a.id AS row_id, t.task_text, u.id, u.name, u.role
      FROM ${kind.assignees} a
      JOIN ${kind.tasks} t ON t.id = a.task_id
      JOIN users u ON u.id = a.user_id AND u.role = ? AND u.is_active = 1
      WHERE a.id = ?
    `).get(kind.role, parseInt(match[2], 10));
    if (!row) return { error: 'That task was not found, or the account is no longer active — refresh the page' };

    const result = await fileQaTaskReport(db, {
      qaUserId: session.userId, person: row, input,
      task: { text: row.task_text, [kind.link]: row.row_id },
    });
    for (const path of ['/qa/designers', '/qa/reports', '/graphic-designer/reports', '/graphic-executive/reports']) revalidatePath(path);
    return result;
  } catch (err) {
    console.error('[QA] reportDesignerTask failed:', err);
    return { error: 'Could not file the report — please try again.' };
  }
}
