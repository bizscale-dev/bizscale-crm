'use server';

import { notifyTaskAssigner } from '@/lib/notifications';
import { getDb } from '@/lib/db';
import { verifySession } from '@/lib/session';
import { revalidatePath } from 'next/cache';
import { ensureRecurringAssociateTasks } from '@/lib/recurringAssociateTasks';
import { applyClientCheck } from '@/lib/clientCheckTask';
import { isPastDue } from '@/lib/formatTime';

// ~2MB of raw image bytes, inflated by base64's ~1.37x overhead — matches the
// client-side cap in ManagerTasksClient.jsx. Re-validated here since
// client-side validation alone isn't trustworthy.
const MAX_BASE64_LENGTH = 2 * 1024 * 1024 * 1.37;

async function requireSeoAssociate() {
  const session = await verifySession();
  if (!session || !['seo_associate', 'senior_seo_associate'].includes(session.role)) {
    return { error: 'Not authorized' };
  }
  return { session };
}

/**
 * Count of things this associate needs to look at — feeds the Manager Tasks
 * nav item's notification dot. Mirrors getUnsubmittedTaskCount in
 * seo-manager/tasks/actions.js, one tier down:
 *   1. An assigned task still awaiting their own submission.
 *   2. A late submission their manager has just approved/rejected that they
 *      haven't opened their Manager Tasks page to see yet (review_seen = 0).
 */
export async function getUnsubmittedAssociateTaskCount() {
  const { session, error } = await requireSeoAssociate();
  if (error) return 0;

  await ensureRecurringAssociateTasks();

  const db = await getDb();
  const row = await db.prepare(`
    SELECT COUNT(*) as c FROM associate_task_assignees
    WHERE user_id = ? AND (submitted_at IS NULL OR review_seen = 0)
  `).get(session.userId);
  return row?.c || 0;
}

/**
 * Submits this associate's own proof for one assigned task. Re-derives the
 * signed-in user from the session rather than trusting a client-supplied id,
 * and confirms the (task_id, user_id) assignee row actually belongs to them
 * before writing. Mirrors submitTaskProof in seo-manager/tasks/actions.js.
 */
export async function submitAssociateTaskProof(taskId, description, proofImageBase64, lateReason) {
  const { session, error: authError } = await requireSeoAssociate();
  if (authError) return { error: authError };

  const id = parseInt(taskId, 10);
  if (!id || Number.isNaN(id)) {
    return { error: 'Invalid task' };
  }

  const cleanedDescription = (description || '').trim();
  if (!cleanedDescription) {
    return { error: 'Description is required' };
  }
  const hasImage = !!proofImageBase64;
  if (hasImage) {
    if (typeof proofImageBase64 !== 'string' || !proofImageBase64.startsWith('data:image/')) {
      return { error: 'Proof image looks invalid — try re-attaching it' };
    }
    if (proofImageBase64.length > MAX_BASE64_LENGTH) {
      return { error: 'Proof image is too large (max 2MB)' };
    }
  }

  try {
    const db = await getDb();

    const assignee = await db.prepare(`
      SELECT a.id, t.due_date, t.due_time FROM associate_task_assignees a
      JOIN associate_tasks t ON t.id = a.task_id
      WHERE a.task_id = ? AND a.user_id = ?
    `).get(id, session.userId);
    if (!assignee) {
      return { error: 'This task is not assigned to you' };
    }

    const isLate = isPastDue(assignee.due_date, assignee.due_time);

    const cleanedLateReason = (lateReason || '').trim();
    if (isLate && !cleanedLateReason) {
      return { error: 'This task is overdue — please give a reason before submitting' };
    }

    await db.prepare(`
      UPDATE associate_task_assignees
      SET submission_description = ?, proof_image_base64 = ?, submitted_at = CURRENT_TIMESTAMP,
        is_late = ?, late_reason = ?, approval_status = ?
      WHERE task_id = ? AND user_id = ?
    `).run(
      cleanedDescription, hasImage ? proofImageBase64 : null, isLate ? 1 : 0,
      isLate ? cleanedLateReason : null, isLate ? 'pending' : null,
      id, session.userId
    );
    await notifyTaskAssigner(db, { tier: 'associate', taskId: id, userId: session.userId, isLate });

    revalidatePath('/associate/manager-tasks');

    return { success: true, isLate };
  } catch (err) {
    console.error('[AssociateTasks] submitAssociateTaskProof failed:', err);
    return { error: err.message || 'Failed to submit — please try again.' };
  }
}

/**
 * Ticks or unticks one client of a monthly "check every client" task (the ranking checks) for the
 * signed-in associate. The task submits itself once every client is ticked: the description lists the
 * clients, and a task finished after its due time goes to their manager for approval like any late one.
 */
export async function setClientCheck(taskId, index, checked) {
  const { session, error: authError } = await requireSeoAssociate();
  if (authError) return { error: authError };
  try {
    const db = await getDb();
    const result = await applyClientCheck(db, session.userId, taskId, index, checked);
    if (result.success) revalidatePath('/associate/manager-tasks');
    return result;
  } catch (err) {
    console.error('[AssociateTasks] setClientCheck failed:', err);
    return { error: 'Could not save — please try again.' };
  }
}
