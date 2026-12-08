import { getDb } from '@/lib/db';
import { verifySession } from '@/lib/session';
import { proofUrls, IMAGE_COUNT_SQL } from '@/lib/multiImages';
import AssociateTasksClient from './AssociateTasksClient';
import { ensureRecurringAssociateTasks } from '@/lib/recurringAssociateTasks';

export const revalidate = 0;

// Web SEO associates and the Web Developer - SEO both receive tasks from the Web SEO managers.
const ASSOCIATE_ROLES = ['web_seo_associate', 'web_developer_seo'];
const ROLE_PLACEHOLDERS = ASSOCIATE_ROLES.map(() => '?').join(',');
const ROLE_TAGS = { web_developer_seo: 'Web Developer' };

export default async function WebSeoManagerAssociateTasksPage() {
  const session = await verifySession();
  await ensureRecurringAssociateTasks();
  const db = await getDb();

  const associates = await db.prepare(`
    SELECT id, name, role FROM users WHERE role IN (${ROLE_PLACEHOLDERS}) AND is_active = 1 ORDER BY name
  `).all(...ASSOCIATE_ROLES);

  const rows = await db.prepare(`
    SELECT t.id as task_id, t.created_by, t.task_text, t.due_date, t.due_time, t.created_at, t.template_id, t.urgency,
      (t.attachment_base64 IS NOT NULL AND t.attachment_base64 != '') AS has_attachment,
      a.id as assignee_row_id, a.user_id, u.name as associate_name,
      a.submitted_at, a.submission_description,
      (a.proof_image_base64 IS NOT NULL AND a.proof_image_base64 != '') AS has_proof,
      ${IMAGE_COUNT_SQL('a.extra_proof_images')} AS extra_count,
      a.is_late, a.late_reason, a.approval_status
    FROM associate_tasks t
    JOIN associate_task_assignees a ON a.task_id = t.id
    JOIN users u ON u.id = a.user_id
    WHERE u.role IN (${ROLE_PLACEHOLDERS})
    ORDER BY t.created_at DESC, u.name ASC
  `).all(...ASSOCIATE_ROLES);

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
      // Links, not the pictures themselves: each one is fetched only when the submission is opened.
      proof_urls: proofUrls('/api/task-proof', row.assignee_row_id, !!row.has_proof, row.extra_count),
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
      JOIN users u ON u.id = ta.user_id WHERE ta.template_id = t.id AND u.role IN (${ROLE_PLACEHOLDERS})
    )
    ORDER BY t.created_at DESC
  `).all(...ASSOCIATE_ROLES);

  return (
    <AssociateTasksClient
      meId={session?.userId}
      templates={templateRows}
      associates={associates.map((a) => ({ id: a.id, name: ROLE_TAGS[a.role] ? `${a.name} (${ROLE_TAGS[a.role]})` : a.name }))}
      tasks={[...byTask.values()]}
    />
  );
}
