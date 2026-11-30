// Tasks a Graphic Designer Executive gives to themselves. They are ordinary manager tasks (created_by =
// the assignee), so they show on My Tasks, are submitted the same way, and the admin sees them and
// decides on late ones. The creator can change or remove one only while it is unsubmitted and not yet
// due, so a deadline can't be moved or a task dropped once it is late.
import { parseUrgency } from '@/lib/taskUrgency';
import { nowUtc, pktToUtc } from '@/lib/qaAssign';

export const selfTaskOpen = (task) => !task.submitted_at && pktToUtc(task.due_date, String(task.due_time).slice(0, 5)) > nowUtc();

const NOT_YOURS = 'Task not found, or you did not give it to yourself';
const LOCKED = 'This task is already submitted or past its deadline, so it can no longer be changed';

async function loadSelfTask(db, userId, taskId) {
  return db.prepare(`
    SELECT t.id, t.due_date, t.due_time, a.submitted_at FROM manager_tasks t
    JOIN manager_task_assignees a ON a.task_id = t.id AND a.user_id = t.created_by
    WHERE t.id = ? AND t.created_by = ?
      AND NOT EXISTS (SELECT 1 FROM manager_task_assignees o WHERE o.task_id = t.id AND o.user_id != t.created_by)
  `).get(parseInt(taskId, 10) || 0, userId);
}

export async function updateSelfTaskFor(db, userId, taskId, fields) {
  const task = await loadSelfTask(db, userId, taskId);
  if (!task) return { error: NOT_YOURS };
  if (!selfTaskOpen(task)) return { error: LOCKED };

  const taskText = String(fields?.taskText || '').trim();
  const dueDate = String(fields?.dueDate || '').trim();
  const dueTime = String(fields?.dueTime || '').trim().slice(0, 5);
  if (!taskText) return { error: 'Task description is required' };
  const due = pktToUtc(dueDate, dueTime);
  if (!due) return { error: 'Give a due date and time' };
  if (due <= nowUtc()) return { error: 'The new deadline has already passed' };

  await db.prepare('UPDATE manager_tasks SET task_text = ?, due_date = ?, due_time = ?, urgency = ? WHERE id = ?')
    .run(taskText, dueDate, dueTime, parseUrgency(fields?.urgency), task.id);
  return { success: true };
}

export async function deleteSelfTaskFor(db, userId, taskId) {
  const task = await loadSelfTask(db, userId, taskId);
  if (!task) return { error: NOT_YOURS };
  if (!selfTaskOpen(task)) return { error: LOCKED };
  await db.prepare('DELETE FROM manager_task_assignees WHERE task_id = ?').run(task.id);
  await db.prepare('DELETE FROM manager_tasks WHERE id = ?').run(task.id);
  return { success: true };
}
