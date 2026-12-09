import { getDb } from '@/lib/db';
import { verifySession } from '@/lib/session';
import AssociateTasksClient from './AssociateTasksClient';
import { ensureRecurringAssociateTasks } from '@/lib/recurringAssociateTasks';
import { proofUrls, IMAGE_COUNT_SQL } from '@/lib/multiImages';

export const revalidate = 0;

const ASSOCIATE_ROLE = 'seo_associate'; // only used for the notification link — seniors share it

export default async function SeoManagerAssociateTasksPage() {
  const session = await verifySession();
  await ensureRecurringAssociateTasks();
  const db = await getDb();

  const associates = await db.prepare(`
    SELECT id, name FROM users WHERE role IN ('seo_associate', 'senior_seo_associate') AND is_active = 1 ORDER BY name
  `).all();

  const rows = await db.prepare(`
    SELECT t.id as task_id, t.created_by, t.task_text, t.due_date, t.due_time, t.created_at, t.template_id, t.urgency,
      (COALESCE(octet_length(t.attachment_base64), 0) > 0) AS has_attachment,
      a.id as assignee_row_id, a.user_id, u.name as associate_name,
      a.submitted_at, a.submission_description,
      (COALESCE(octet_length(a.proof_image_base64), 0) > 0) AS has_proof, ${IMAGE_COUNT_SQL('a.extra_proof_images')} AS extra_count,
      a.is_late, a.late_reason, a.approval_status
    FROM associate_tasks t
    JOIN associate_task_assignees a ON a.task_id = t.id
    JOIN users u ON u.id = a.user_id
    WHERE u.role IN ('seo_associate', 'senior_seo_associate')
    ORDER BY t.created_at DESC, u.name ASC
  `).all();

  const byTask = new Map();
  for (const row of rows) {
    if (!byTask.has(row.task_id)) {
      byTask.set(row.task_id, {
        id: row.task_id,
        task_text: row.task_text,
        due_date: row.due_date,
        due_time: row.due_time,
        created_at: row.created_at,
        created_by: row.created_by,
        template_id: row.template_id,
        urgency: row.urgency,
        has_attachment: !!row.has_attachment,
        assignees: [],
      });
    }
    byTask.get(row.task_id).assignees.push({
      id: row.assignee_row_id,
      user_id: row.user_id,
      name: row.associate_name,
      submitted_at: row.submitted_at,
      submission_description: row.submission_description,
      // A link, not the picture itself: it is fetched only when the submission is opened.
      proof_urls: proofUrls('/api/task-proof', row.assignee_row_id, !!row.has_proof, row.extra_count, row.submitted_at),
      is_late: row.is_late,
      late_reason: row.late_reason,
      approval_status: row.approval_status,
    });
  }

  const templateRows = await db.prepare(`
    SELECT t.id, t.task_text, t.weekdays, t.duration_days, t.due_time, t.is_active, t.urgency,
      (SELECT GROUP_CONCAT(u.name, ', ') FROM associate_task_template_assignees ta
        JOIN users u ON u.id = ta.user_id WHERE ta.template_id = t.id) as assignee_names
    FROM associate_task_templates t
    WHERE EXISTS (
      SELECT 1 FROM associate_task_template_assignees ta
      JOIN users u ON u.id = ta.user_id WHERE ta.template_id = t.id AND u.role IN ('seo_associate', 'senior_seo_associate')
    )
    ORDER BY t.created_at DESC
  `).all();

  return (
    <AssociateTasksClient
      meId={session?.userId}
      templates={templateRows}
      associates={associates}
      tasks={[...byTask.values()]}
    />
  );
}
