'use server';

import { getDb } from '@/lib/db';
import { verifySession } from '@/lib/session';
import { revalidatePath } from 'next/cache';
import { parseUrgency } from '@/lib/taskUrgency';
import { assignablePeople, insertQaTask, notifyQaTask, nowUtc, pktToUtc } from '@/lib/qaAssign';
import { pastDeadlineError } from '@/lib/formatTime';

async function requireQa() {
  const session = await verifySession();
  return session && session.role === 'qa' ? session : null;
}

/**
 * QA assigns one task to any mix of people. Managers (SEO / Web SEO / Writers) get it as an admin-style
 * manager task on their Tasks page; associates, Web Developers, Graphics Designers and Writers get it as
 * an associate task on their Manager Tasks page. Both tiers already have their own submit flow, so the
 * recipients submit as usual and QA sees the result in the list on this page. Assignee ids are
 * re-validated against users (active, one of the assignable roles) — the client's list is never trusted.
 *
 * With assign_date + assign_time (Pakistan time) the task is only scheduled: it is sent at that moment,
 * which must be in the future and before the due date and time.
 */
export async function createQaTask(formData) {
  const session = await requireQa();
  if (!session) return { error: 'Not authorized' };

  const taskText = (formData.get('task_text') || '').toString().trim();
  const dueDate = (formData.get('due_date') || '').toString().trim();
  const dueTime = (formData.get('due_time') || '').toString().trim();
  const urgency = parseUrgency(formData.get('urgency'));
  const scheduled = formData.get('schedule') === '1';
  const ids = [...new Set(formData.getAll('assignee_ids').map((v) => parseInt(v, 10)).filter((n) => !Number.isNaN(n)))];

  if (!taskText) return { error: 'Task description is required' };
  if (taskText.length > 5000) return { error: 'Task description is too long (max 5000 characters)' };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) return { error: 'Due date is required' };
  if (!/^\d{1,2}:\d{2}$/.test(dueTime)) return { error: 'Due time is required' };
  if (ids.length === 0) return { error: 'Select at least one person to assign this task to' };
  const pastError = pastDeadlineError(dueDate, dueTime);
  if (pastError) return { error: pastError };

  let releaseAt = '';
  if (scheduled) {
    releaseAt = pktToUtc((formData.get('assign_date') || '').toString().trim(), (formData.get('assign_time') || '').toString().trim());
    const dueAt = pktToUtc(dueDate, dueTime);
    if (!releaseAt) return { error: 'Pick the date and time to assign the task' };
    if (!dueAt) return { error: 'The due date or time is not valid' };
    if (releaseAt <= nowUtc()) return { error: 'The scheduled time has already passed — pick a later one, or choose "Assign now"' };
    if (releaseAt >= dueAt) return { error: 'The scheduled time must be before the due date and time' };
  }

  try {
    const db = await getDb();
    const people = await assignablePeople(db, ids);
    if (people.length === 0) return { error: 'None of the selected people can be assigned tasks' };

    if (scheduled) {
      await db.prepare(`
        INSERT INTO qa_scheduled_tasks (task_text, due_date, due_time, urgency, assignee_ids, release_at, created_by)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(taskText, dueDate, dueTime, urgency, JSON.stringify(people.map((p) => p.id)), releaseAt, session.userId);
      revalidatePath('/qa/assign-tasks');
      return { success: true, scheduled: true, assignedCount: people.length };
    }

    const task = { taskText, dueDate, dueTime, urgency, createdBy: session.userId, people };
    const create = db.transaction(async (tx) => insertQaTask(tx, task));
    await create();
    await notifyQaTask(db, people, task);

    revalidatePath('/qa/assign-tasks');
    return { success: true, assignedCount: people.length };
  } catch (err) {
    console.error('[QA] createQaTask failed:', err);
    return { error: err.message || 'Failed to create task — please try again.' };
  }
}

/** Drops a scheduled task that has not been sent yet (or clears one that could not be sent). */
export async function cancelScheduledQaTask(id) {
  const session = await requireQa();
  if (!session) return { error: 'Not authorized' };
  try {
    const db = await getDb();
    const result = await db.prepare(`
      UPDATE qa_scheduled_tasks SET status = 'cancelled' WHERE id = ? AND created_by = ? AND status IN ('scheduled', 'failed')
    `).run(parseInt(id, 10) || 0, session.userId);
    revalidatePath('/qa/assign-tasks');
    return result.changes ? { success: true } : { error: 'This task has already been sent' };
  } catch (err) {
    console.error('[QA] cancelScheduledQaTask failed:', err);
    return { error: 'Could not cancel — please try again.' };
  }
}
