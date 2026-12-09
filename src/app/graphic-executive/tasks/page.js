import { getDb } from '@/lib/db';
import { verifySession } from '@/lib/session';
import AssociateTasksClient from './AssociateTasksClient';
import { ensureRecurringAssociateTasks } from '@/lib/recurringAssociateTasks';
import { ensureRecurringManagerTasks } from '@/lib/recurringManagerTasks';
import { selfTaskOpen } from '@/lib/selfTasks';
import { proofUrls, IMAGE_COUNT_SQL } from '@/lib/multiImages';

export const revalidate = 0;

// The Graphic Designer Executive assigns tasks to the Graphics Designers and to themselves.
const ASSOCIATE_ROLES = ['graphic_designer'];
const ROLE_PLACEHOLDERS = ASSOCIATE_ROLES.map(() => '?').join(',');
const ROLE_TAGS = {};

export default async function GraphicExecutiveTasksPage() {
  const session = await verifySession();
  await ensureRecurringAssociateTasks();
  await ensureRecurringManagerTasks();
  const db = await getDb();

  const associates = await db.prepare(`
    SELECT id, name, role FROM users WHERE role IN (${ROLE_PLACEHOLDERS}) AND is_active = 1 ORDER BY name
  `).all(...ASSOCIATE_ROLES);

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
      JOIN users u ON u.id = ta.user_id WHERE ta.template_id = t.id AND u.role IN (${ROLE_PLACEHOLDERS})
    )
    ORDER BY t.created_at DESC
  `).all(...ASSOCIATE_ROLES);

  // What the Executive gave to themselves (manager tasks), shown in the same list.
  const me = await db.prepare('SELECT id, name FROM users WHERE id = ?').get(session.userId);
  const selfRows = await db.prepare(`
    SELECT t.id as task_id, t.created_by, t.task_text, t.due_date, t.due_time, t.created_at, t.template_id, t.urgency,
      (COALESCE(octet_length(t.attachment_base64), 0) > 0) AS has_attachment,
      a.id as assignee_row_id, a.submitted_at, a.submission_description,
      (COALESCE(octet_length(a.proof_image_base64), 0) > 0) AS has_proof, ${IMAGE_COUNT_SQL('a.extra_proof_images')} AS extra_count,
      a.is_late, a.late_reason, a.approval_status
    FROM manager_tasks t
    JOIN manager_task_assignees a ON a.task_id = t.id AND a.user_id = t.created_by
    WHERE t.created_by = ?
    ORDER BY t.created_at DESC
  `).all(session.userId);
  const selfTasks = selfRows.map((row) => ({
    id: row.task_id, self: true, editable: selfTaskOpen(row), task_text: row.task_text, due_date: row.due_date, due_time: row.due_time,
    created_at: row.created_at, created_by: row.created_by, template_id: row.template_id, urgency: row.urgency, has_attachment: !!row.has_attachment,
    assignees: [{
      id: row.assignee_row_id, user_id: session.userId, name: me.name, submitted_at: row.submitted_at, submission_description: row.submission_description,
      proof_urls: proofUrls('/api/manager-task-proof', row.assignee_row_id, !!row.has_proof, row.extra_count, row.submitted_at), is_late: row.is_late, late_reason: row.late_reason, approval_status: row.approval_status,
    }],
  }));
  const selfTemplates = (await db.prepare(`
    SELECT id, task_text, weekdays, duration_days, due_time, is_active, urgency FROM manager_task_templates
    WHERE created_by = ? ORDER BY created_at DESC
  `).all(session.userId)).map((t) => ({ ...t, self: true, assignee_names: 'Myself' }));

  return (
    <AssociateTasksClient
      meId={session?.userId}
      templates={[...selfTemplates, ...templateRows]}
      associates={[{ id: me.id, name: `Myself (${me.name})` }, ...associates.map((a) => ({ id: a.id, name: ROLE_TAGS[a.role] ? `${a.name} (${ROLE_TAGS[a.role]})` : a.name }))]}
      tasks={[...selfTasks, ...byTask.values()].sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))}
    />
  );
}
