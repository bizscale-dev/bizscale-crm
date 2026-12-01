import { getDb } from '@/lib/db';
import { proofUrls } from '@/lib/multiImages';
import { pktDay } from '@/lib/formatTime';
import { withQaDue } from '@/lib/qaReports';
import { ensureRecurringAssociateTasks } from '@/lib/recurringAssociateTasks';
import { ensureRecurringManagerTasks } from '@/lib/recurringManagerTasks';
import DesignersView from './DesignersView';

export const revalidate = 0;

const columns = `t.id AS task_id, t.task_text, t.due_date, t.due_time, t.urgency, t.created_by,
  m.name AS assigned_by, m.role AS assigned_by_role, (t.attachment_base64 IS NOT NULL AND t.attachment_base64 != '') AS has_attachment,
  a.id AS row_id, a.user_id, u.name, u.role, a.submitted_at, a.submission_description,
  (a.proof_image_base64 IS NOT NULL AND a.proof_image_base64 != '') AS has_proof,
  CASE WHEN a.extra_proof_images IS NULL OR a.extra_proof_images = '' THEN 0 ELSE json_array_length(a.extra_proof_images) END AS extra_count,
  a.is_late, a.late_reason, a.approval_status`;

// Every task of the Graphics Designers and the Graphic Designer Executive. Designers' tasks are in the
// associate tables (checked Pass / Fail by the Executive); the Executive's are manager tasks.
export default async function QaDesignersPage() {
  await ensureRecurringAssociateTasks();
  await ensureRecurringManagerTasks();
  const db = await getDb();

  const people = await db.prepare(`
    SELECT id, name, role, is_active FROM users WHERE role IN ('graphic_designer', 'graphic_designer_executive')
    ORDER BY role = 'graphic_designer_executive' DESC, name
  `).all();

  const designerRows = await db.prepare(`
    SELECT ${columns}, c.status AS check_status, cu.name AS checked_by_name
    FROM associate_task_assignees a
    JOIN associate_tasks t ON t.id = a.task_id
    JOIN users u ON u.id = a.user_id AND u.role = 'graphic_designer'
    LEFT JOIN users m ON m.id = t.created_by
    LEFT JOIN task_checks c ON c.task_id = a.task_id AND c.user_id = a.user_id
    LEFT JOIN users cu ON cu.id = c.checked_by
  `).all();
  const executiveRows = await db.prepare(`
    SELECT ${columns}, NULL AS check_status, NULL AS checked_by_name
    FROM manager_task_assignees a
    JOIN manager_tasks t ON t.id = a.task_id
    JOIN users u ON u.id = a.user_id AND u.role = 'graphic_designer_executive'
    LEFT JOIN users m ON m.id = t.created_by
  `).all();

  const shape = (kind, proofBase, attachmentBase) => ({ has_proof, extra_count, has_attachment, row_id, ...r }) => ({
    ...r,
    id: `${kind}${row_id}`,
    proof_urls: proofUrls(proofBase, row_id, !!has_proof, extra_count),
    attachment_url: has_attachment ? `${attachmentBase}/${r.task_id}` : null,
  });
  const tasks = [
    ...designerRows.map(shape('a', '/api/task-proof', '/api/task-attachment')),
    ...executiveRows.map(shape('m', '/api/manager-task-proof', '/api/manager-task-attachment')),
  ].sort((x, y) => `${y.due_date} ${y.due_time}`.localeCompare(`${x.due_date} ${x.due_time}`) || x.name.localeCompare(y.name));

  // QA's own reports on these tasks: dev_assignee_id points at a designer's task, task_assignee_id at the Executive's.
  const imageCount = "CASE WHEN q.fix_images IS NULL OR q.fix_images = '' THEN 0 ELSE json_array_length(q.fix_images) END";
  const reports = withQaDue(await db.prepare(`
    SELECT q.id, q.title, q.web_client_name, q.note, q.page_url, q.severity, q.status, q.rejection_count, q.created_at, q.resolve_days,
      q.resolution_note, q.resolved_at, q.dev_assignee_id, q.task_assignee_id, u.name AS by_name,
      (q.screenshot_base64 IS NOT NULL AND q.screenshot_base64 != '') AS has_image, ${imageCount} AS fix_count
    FROM qa_reports q
    JOIN users p ON p.id = q.manager_id AND p.role IN ('graphic_designer', 'graphic_designer_executive')
    LEFT JOIN users u ON u.id = q.qa_user_id
    WHERE q.dev_assignee_id IS NOT NULL OR q.task_assignee_id IS NOT NULL
    ORDER BY q.created_at DESC, q.id DESC
  `).all());
  const reportsByTask = new Map();
  for (const r of reports) {
    const key = r.dev_assignee_id ? `a${r.dev_assignee_id}` : `m${r.task_assignee_id}`;
    if (!reportsByTask.has(key)) reportsByTask.set(key, []);
    reportsByTask.get(key).push({ ...r, source: 'qa', by_role: 'qa' });
  }
  for (const t of tasks) t.reports = reportsByTask.get(t.id) || [];

  const withTasks = new Set(tasks.map((t) => t.user_id));
  return <DesignersView people={people.filter((p) => p.is_active || withTasks.has(p.id))} tasks={tasks} today={pktDay(new Date().toISOString())} />;
}
