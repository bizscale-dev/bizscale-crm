import { getDb } from '@/lib/db';
import { proofUrls } from '@/lib/multiImages';
import ManagerTasksClient from './ManagerTasksClient';
import { ensureRecurringManagerTasks } from '@/lib/recurringManagerTasks';
import { getOnboardingTemplate } from '@/lib/onboardingChecklists';

export const revalidate = 0;

const ROLE_LABELS = {
  seo_manager: 'SEO Manager',
  senior_seo_associate: 'Senior SEO Associate',
  web_seo_manager: 'Web SEO Manager',
  writers_manager: 'Writers Manager',
  graphic_designer_executive: 'Graphic Designer Executive',
};

export default async function ManagerTasksPage() {
  await ensureRecurringManagerTasks();
  const db = await getDb();

  const managers = await db.prepare(`
    SELECT id, name, role FROM users
    WHERE role IN ('seo_manager','web_seo_manager','writers_manager','senior_seo_associate','graphic_designer_executive') AND is_active = 1
    ORDER BY role, name
  `).all();

  const rows = await db.prepare(`
    SELECT t.id as task_id, t.task_text, t.due_date, t.due_time, t.created_at, t.created_by, t.template_id, t.urgency, t.is_default, t.checklist,
      CASE WHEN a.extra_proof_images IS NULL OR a.extra_proof_images = '' THEN 0 ELSE json_array_length(a.extra_proof_images) END AS extra_count,
      a.checklist_done, a.id as assignee_row_id, a.user_id, u.name as manager_name, u.role as manager_role,
      a.submitted_at, a.submission_description, (a.proof_image_base64 IS NOT NULL AND a.proof_image_base64 != '') AS has_proof,
      a.is_late, a.late_reason, a.approval_status
    FROM manager_tasks t
    JOIN manager_task_assignees a ON a.task_id = t.id
    JOIN users u ON u.id = a.user_id
    ORDER BY t.created_at DESC, u.name ASC
  `).all();

  // Group the flat joined rows back into { task, assignees: [...] } shapes, same
  // "fetch flat, group in JS" style used by EodReportClient's per-report grouping.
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
        is_default: row.is_default,
        checklist: row.checklist,
        assignees: [],
      });
    }
    byTask.get(row.task_id).assignees.push({
      id: row.assignee_row_id,
      user_id: row.user_id,
      checklist_done: row.checklist_done,
      name: row.manager_name,
      role: row.manager_role,
      submitted_at: row.submitted_at,
      submission_description: row.submission_description,
      proof_url: row.has_proof ? `/api/manager-task-proof/${row.assignee_row_id}` : null,
      proof_urls: proofUrls('/api/manager-task-proof', row.assignee_row_id, !!row.has_proof, row.extra_count),
      is_late: row.is_late,
      late_reason: row.late_reason,
      approval_status: row.approval_status,
    });
  }

  const templateRows = await db.prepare(`
    SELECT t.id, t.task_text, t.weekdays, t.duration_days, t.due_time, t.is_active, t.urgency,
      (SELECT GROUP_CONCAT(u.name, ', ') FROM manager_task_template_assignees ta
        JOIN users u ON u.id = ta.user_id WHERE ta.template_id = t.id) as assignee_names
    FROM manager_task_templates t ORDER BY t.created_at DESC
  `).all();

  // Every task any manager has assigned to their own associates, across all 3
  // portals — shared tables (see src/lib/db.js's associate_tasks family), no
  // per-portal filter needed here since role-scoping only matters at
  // create/write time. This feeds the "check & balance" filter below: pick a
  // manager, see both what admin assigned THEM and what THEY assigned down.
  const associateTaskRows = await db.prepare(`
    SELECT t.id as task_id, t.task_text, t.due_date, t.due_time, t.created_at, t.template_id, t.urgency,
      t.created_by as manager_id,
      a.id as assignee_row_id, a.user_id, u.name as associate_name, u.role as associate_role,
      a.submitted_at, a.submission_description, (a.proof_image_base64 IS NOT NULL AND a.proof_image_base64 != '') AS has_proof, CASE WHEN a.extra_proof_images IS NULL OR a.extra_proof_images = '' THEN 0 ELSE json_array_length(a.extra_proof_images) END AS extra_count,
      a.is_late, a.late_reason, a.approval_status
    FROM associate_tasks t
    JOIN associate_task_assignees a ON a.task_id = t.id
    JOIN users u ON u.id = a.user_id
    ORDER BY t.created_at DESC, u.name ASC
  `).all();

  const byAssociateTask = new Map();
  for (const row of associateTaskRows) {
    if (!byAssociateTask.has(row.task_id)) {
      byAssociateTask.set(row.task_id, {
        id: row.task_id,
        task_text: row.task_text,
        due_date: row.due_date,
        due_time: row.due_time,
        created_at: row.created_at,
        template_id: row.template_id,
        urgency: row.urgency,
        manager_id: row.manager_id,
        assignees: [],
      });
    }
    byAssociateTask.get(row.task_id).assignees.push({
      id: row.assignee_row_id,
      user_id: row.user_id,
      name: row.associate_name,
      role: row.associate_role,
      submitted_at: row.submitted_at,
      submission_description: row.submission_description,
      proof_url: row.has_proof ? `/api/task-proof/${row.assignee_row_id}` : null,
      proof_urls: proofUrls('/api/task-proof', row.assignee_row_id, !!row.has_proof, row.extra_count),
      is_late: row.is_late,
      late_reason: row.late_reason,
      approval_status: row.approval_status,
    });
  }

  const onboardingTemplates = {
    gbp: await getOnboardingTemplate(db, 'gbp'),
    web: await getOnboardingTemplate(db, 'web'),
  };
  const webManagers = managers.filter((m) => m.role === 'web_seo_manager').map((m) => ({ id: m.id, name: m.name }));

  // The Graphics Designers and every task any of them has been given (admin's, the Executive's, ...), newest first.
  const designers = await db.prepare("SELECT id, name, role FROM users WHERE role IN ('graphic_designer', 'graphic_designer_executive') AND is_active = 1 ORDER BY name").all();
  const designerTasks = [
    ...[...byAssociateTask.values()]
      .map((t) => ({ ...t, id: `a${t.id}`, assignees: t.assignees.filter((a) => a.role === 'graphic_designer') }))
      .filter((t) => t.assignees.length > 0),
    // What admin gave the Executive (manager tasks).
    ...[...byTask.values()]
      .map((t) => ({ ...t, id: `m${t.id}`, assignees: t.assignees.filter((a) => a.role === 'graphic_designer_executive') }))
      .filter((t) => t.assignees.length > 0),
  ].sort((x, y) => String(y.created_at).localeCompare(String(x.created_at)));

  // Ranking check tasks (admin-created "check every client" tasks) with each associate's progress.
  const rankingRows = await db.prepare(`
    SELECT t.id, t.task_text, t.due_date, u.name, a.checklist, a.checklist_done, a.submitted_at
    FROM associate_tasks t
    JOIN associate_task_assignees a ON a.task_id = t.id
    JOIN users u ON u.id = a.user_id
    WHERE t.kind = 'monthly_clients'
    ORDER BY t.due_date DESC, t.id DESC, u.name
  `).all();
  const countOf = (v) => { try { const a = JSON.parse(v || '[]'); return Array.isArray(a) ? a.length : 0; } catch { return 0; } };
  const rankingMap = new Map();
  for (const r of rankingRows) {
    if (!rankingMap.has(r.id)) rankingMap.set(r.id, { id: r.id, title: r.task_text.split(/\s+[—-]\s+/)[0].trim(), due_date: r.due_date, people: [] });
    rankingMap.get(r.id).people.push({ name: r.name, total: countOf(r.checklist), done: r.submitted_at ? countOf(r.checklist) : countOf(r.checklist_done), submitted: !!r.submitted_at });
  }
  const rankingTasks = [...rankingMap.values()];

  return (
    <ManagerTasksClient
      rankingTasks={rankingTasks}
      designers={designers}
      designerTasks={designerTasks}
      onboardingTemplates={onboardingTemplates}
      webManagers={webManagers}
      templates={templateRows}
      managers={managers.map((m) => ({ ...m, roleLabel: ROLE_LABELS[m.role] || m.role }))}
      tasks={[...byTask.values()]}
      associateTasks={[...byAssociateTask.values()]}
      roleLabels={ROLE_LABELS}
    />
  );
}
