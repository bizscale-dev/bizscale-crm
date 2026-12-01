import { getDb } from '@/lib/db';
import { pktDay } from '@/lib/formatTime';
import { withQaDue } from '@/lib/qaReports';
import WebDeveloperView from './WebDeveloperView';

export const revalidate = 0;

const imageCount = (column) => `CASE WHEN ${column} IS NULL OR ${column} = '' THEN 0 ELSE json_array_length(${column}) END`;

// QA's view of the Web Developer: their tasks, the Pass / Fail marks and reports made by the Web Developer
// Executive and the Web SEO managers (task_checks, task_check_reports) and QA's own reports.
export default async function QaWebDeveloperPage() {
  const db = await getDb();
  const developers = await db.prepare("SELECT id, name FROM users WHERE role = 'web_developer_seo' AND is_active = 1 ORDER BY name").all();
  const ids = developers.map((d) => d.id);
  const marks = ids.map(() => '?').join(',');
  const none = ids.length === 0;

  const tasks = none ? [] : await db.prepare(`
    SELECT a.id AS assignee_id, a.task_id, a.user_id, t.task_text, t.due_date, t.due_time, t.urgency, m.name AS assigned_by,
      a.submitted_at, a.submission_description, a.is_late, a.late_reason,
      (a.proof_image_base64 IS NOT NULL AND a.proof_image_base64 != '') AS has_proof, ${imageCount('a.extra_proof_images')} AS extra_count,
      c.status AS check_status, c.checked_at, cu.name AS checked_by_name
    FROM associate_task_assignees a
    JOIN associate_tasks t ON t.id = a.task_id
    LEFT JOIN users m ON m.id = t.created_by
    LEFT JOIN task_checks c ON c.task_id = a.task_id AND c.user_id = a.user_id
    LEFT JOIN users cu ON cu.id = c.checked_by
    WHERE a.user_id IN (${marks})
    ORDER BY a.submitted_at IS NOT NULL, COALESCE(a.submitted_at, t.due_date) DESC
    LIMIT 600
  `).all(...ids);

  // Every Pass / Fail mark, for the per-person counts.
  const checks = none ? [] : await db.prepare(`
    SELECT c.user_id, c.status, c.checked_at, c.checked_by, u.name AS by_name, u.role AS by_role
    FROM task_checks c LEFT JOIN users u ON u.id = c.checked_by WHERE c.user_id IN (${marks})
  `).all(...ids);

  const teamReports = none ? [] : await db.prepare(`
    SELECT r.id, r.task_id, r.user_id, r.task_text, r.comment, r.link, r.status, r.rejection_count, r.created_at,
      r.resolution_note, r.resolved_at, r.created_by AS by_id, u.name AS by_name, u.role AS by_role,
      (r.image_base64 IS NOT NULL AND r.image_base64 != '') AS has_image, ${imageCount('r.resolution_images')} AS fix_count
    FROM task_check_reports r LEFT JOIN users u ON u.id = r.created_by
    WHERE r.user_id IN (${marks}) ORDER BY r.created_at DESC, r.id DESC
  `).all(...ids);

  const qaReports = none ? [] : withQaDue(await db.prepare(`
    SELECT q.id, q.manager_id AS user_id, q.title, q.web_client_name, q.issue, q.note, q.page_url, q.severity, q.status, q.rejection_count,
      q.created_at, q.resolve_days, q.resolution_note, q.resolved_at, q.dev_assignee_id, q.qa_user_id AS by_id, u.name AS by_name,
      (q.screenshot_base64 IS NOT NULL AND q.screenshot_base64 != '') AS has_image, ${imageCount('q.fix_images')} AS fix_count
    FROM qa_reports q LEFT JOIN users u ON u.id = q.qa_user_id
    WHERE q.manager_id IN (${marks}) ORDER BY q.created_at DESC, q.id DESC
  `).all(...ids));

  const reports = [
    ...teamReports.map((r) => ({ ...r, source: 'team' })),
    ...qaReports.map((r) => ({ ...r, by_role: 'qa', source: 'qa' })),
  ].sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));

  return <WebDeveloperView developers={developers} tasks={tasks} checks={checks} reports={reports} today={pktDay(new Date().toISOString())} />;
}
