'use server';

import { notifyTaskAssigner } from '@/lib/notifications';
import { getDb } from '@/lib/db';
import { verifySession } from '@/lib/session';
import { revalidatePath } from 'next/cache';
import { notifySupportTaskSubmitted } from '@/lib/support';
import { validateImages } from '@/lib/multiImages';
import { ensureRecurringManagerTasks } from '@/lib/recurringManagerTasks';
import { isPastDue } from '@/lib/formatTime';


async function requireWebSeoManager() {
  const session = await verifySession();
  // The Graphic Designer Executive receives admin tasks and submits them through this same flow.
  if (!session || !['web_seo_manager', 'graphic_designer_executive'].includes(session.role)) {
    return { error: 'Not authorized' };
  }
  return { session };
}

/**
 * Count of things this manager needs to look at — feeds the Tasks nav item's
 * notification dot (see the portal's LayoutClient.jsx). Two cases:
 *   1. An assigned task still awaiting their own submission (no due-date
 *      gating — an overdue, still-unsubmitted task keeps showing the dot,
 *      not silently stops once its deadline passes).
 *   2. A late submission the admin has just approved/rejected that they
 *      haven't opened their Tasks page to see yet (review_seen = 0 — see
 *      reviewTaskSubmission in admin/manager-tasks/actions.js). The dot
 *      disappears again once they actually view it there.
 */
export async function getUnsubmittedTaskCount() {
  const { session, error } = await requireWebSeoManager();
  if (error) return 0;

  await ensureRecurringManagerTasks();

  const db = await getDb();
  const row = await db.prepare(`
    SELECT COUNT(*) as c FROM manager_task_assignees
    WHERE user_id = ? AND (submitted_at IS NULL OR review_seen = 0)
  `).get(session.userId);
  return row?.c || 0;
}

/**
 * Submits this manager's own proof for one assigned task. Re-derives the
 * signed-in user from the session rather than trusting a client-supplied user
 * id, and confirms the (task_id, user_id) assignee row actually belongs to them
 * before writing — a manager can only submit their own assignment, never
 * another manager's.
 *
 * Late-submission approval: if submitted after the task's due_date/due_time,
 * a reason is mandatory and the submission goes to 'pending' admin review
 * instead of counting as done outright — see approveTaskSubmission/
 * rejectTaskSubmission in src/app/admin/manager-tasks/actions.js. Lateness is
 * decided once, here, at submit time (not re-derived later), so it stays
 * accurate even if the task's due date is edited afterward.
 */
export async function submitTaskProof(taskId, description, proofImageBase64, lateReason) {
  const { session, error: authError } = await requireWebSeoManager();
  if (authError) return { error: authError };

  const id = parseInt(taskId, 10);
  if (!id || Number.isNaN(id)) {
    return { error: 'Invalid task' };
  }

  const cleanedDescription = (description || '').trim();
  if (!cleanedDescription) {
    return { error: 'Description is required' };
  }
  // Pictures are optional: one data URL, or a list of up to 6. The first goes in proof_image_base64 (what
  // every viewer already reads), the rest in extra_proof_images.
  const checked = validateImages(proofImageBase64);
  if (checked.error) return { error: checked.error };
  const [firstImage = null, ...otherImages] = checked.images;

  try {
    const db = await getDb();

    const assignee = await db.prepare(`
      SELECT a.id, t.due_date, t.due_time FROM manager_task_assignees a
      JOIN manager_tasks t ON t.id = a.task_id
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
      UPDATE manager_task_assignees
      SET submission_description = ?, proof_image_base64 = ?, submitted_at = CURRENT_TIMESTAMP,
        is_late = ?, late_reason = ?, approval_status = ?, extra_proof_images = ?
      WHERE task_id = ? AND user_id = ?
    `).run(
      cleanedDescription, firstImage, isLate ? 1 : 0,
      isLate ? cleanedLateReason : null, isLate ? 'pending' : null,
      otherImages.length ? JSON.stringify(otherImages) : null,
      id, session.userId
    );
    await notifyTaskAssigner(db, { tier: 'manager', taskId: id, userId: session.userId, isLate });
    await notifySupportTaskSubmitted(db, id, session.userId);

    revalidatePath('/web-seo-manager/tasks');
    revalidatePath('/graphic-executive/my-tasks');

    return { success: true, isLate };
  } catch (err) {
    console.error('[ManagerTasks] submitTaskProof failed:', err);
    return { error: err.message || 'Failed to submit — please try again.' };
  }
}
