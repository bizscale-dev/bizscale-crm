import { getDb } from '@/lib/db';
import { verifySession } from '@/lib/session';
import ManagerTasksClient from './ManagerTasksClient';
import { ensureRecurringAssociateTasks } from '@/lib/recurringAssociateTasks';
import { proofUrls, IMAGE_COUNT_SQL } from '@/lib/multiImages';

export const revalidate = 0;

export default async function AssociateManagerTasksPage() {
  const session = await verifySession();
  await ensureRecurringAssociateTasks();
  const db = await getDb();

  const tasks = await db.prepare(`
    SELECT t.id as task_id, t.task_text, t.due_date, t.due_time,
      a.id AS assignee_row_id, a.submitted_at, a.submission_description,
      (COALESCE(octet_length(a.proof_image_base64), 0) > 0) AS has_proof,
      ${IMAGE_COUNT_SQL('a.extra_proof_images')} AS extra_count,
      a.is_late, a.late_reason, a.approval_status, t.template_id, t.urgency, (SELECT role FROM users WHERE id = t.created_by) = 'qa' AS by_qa,  t.kind, a.checklist, a.checklist_done,
      (COALESCE(octet_length(t.attachment_base64), 0) > 0) AS has_attachment
    FROM associate_task_assignees a
    JOIN associate_tasks t ON t.id = a.task_id
    WHERE a.user_id = ?
    ORDER BY t.due_date ASC, t.due_time ASC
  `).all(session.userId);

  // Opening this page IS "reading" a just-arrived review result — clears the
  // nav dot that reviewTaskSubmission (seo-manager/associate-tasks/actions.js)
  // lit up.
  await db.prepare(`
    UPDATE associate_task_assignees SET review_seen = 1 WHERE user_id = ? AND review_seen = 0
  `).run(session.userId);

  // Pictures are fetched one by one when a submission is opened, not sent with the page.
  const shown = tasks.map(({ has_proof, extra_count, ...t }) => ({ ...t, proof_urls: proofUrls('/api/task-proof', t.assignee_row_id, !!has_proof, extra_count, t.submitted_at) }));
  return <ManagerTasksClient tasks={shown} />;
}
