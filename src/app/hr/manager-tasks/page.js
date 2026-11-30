import { getDb } from '@/lib/db';
import ManagerTasksView from './ManagerTasksView';

export const revalidate = 0;

export default async function HrManagerTasksPage() {
  const db = await getDb();

  const rows = await db.prepare(`
    SELECT t.id as task_id, t.task_text, t.due_date, t.due_time, t.template_id, t.urgency, t.is_default,
      a.id as assignee_id, u.id as manager_id, u.name as manager_name, u.role as manager_role,
      a.submitted_at, a.submission_description, (a.proof_image_base64 IS NOT NULL AND a.proof_image_base64 != '') AS has_proof, CASE WHEN a.extra_proof_images IS NULL OR a.extra_proof_images = '' THEN 0 ELSE json_array_length(a.extra_proof_images) END AS extra_count,
      a.is_late, a.late_reason, a.approval_status
    FROM manager_tasks t
    JOIN manager_task_assignees a ON a.task_id = t.id
    JOIN users u ON u.id = a.user_id
    ORDER BY t.due_date DESC, u.name ASC
  `).all();

  return <ManagerTasksView rows={rows} />;
}
