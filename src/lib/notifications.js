// Where a recipient's Tasks page lives, by role — the single source of
// truth for every notification's `link`, used by both assignment tiers
// (admin -> manager, manager -> associate).
const TASKS_LINK_BY_ROLE = {
  seo_manager: '/seo-manager/tasks',
  web_seo_manager: '/web-seo-manager/tasks',
  writers_manager: '/writers-manager/tasks',
  seo_associate: '/associate/manager-tasks',
  web_seo_associate: '/web-associate/manager-tasks',
  writer: '/writer/manager-tasks',
  web_developer_seo: '/web-developer/tasks',
  // Admin-assigned tasks (the extra Tasks page); associate-tier tasks from the SEO managers
  // use the shared /associate/manager-tasks page, see recurringAssociateTasks.js.
  senior_seo_associate: '/associate/senior-tasks',
  graphic_designer: '/graphic-designer/tasks',
  graphic_designer_executive: '/graphic-executive/my-tasks',
};

export function getTasksLinkForRole(role) {
  return TASKS_LINK_BY_ROLE[role] || '/';
}

// Where a manager's QA Reports page lives, by role.
const REPORTS_LINK_BY_ROLE = {
  seo_manager: '/seo-manager/reports',
  web_seo_manager: '/web-seo-manager/reports',
  writers_manager: '/writers-manager/reports',
  web_developer_seo: '/web-developer/reports',
  senior_seo_associate: '/associate/senior-reports',
  seo_associate: '/associate/reports',
  web_seo_associate: '/web-associate/reports',
  graphic_designer: '/graphic-designer/reports',
  graphic_designer_executive: '/graphic-executive/reports',
  web_developer_executive: '/web-dev-executive/reports',
};

export function getReportsLinkForRole(role) {
  return REPORTS_LINK_BY_ROLE[role] || '/';
}

// Where the Pass/Fail task-check reports live (Web Developer / Graphic Designer Executives report
// the tasks their team submitted): the reported person fixes it, the Executive confirms.
const CHECK_REPORTS_LINK_BY_ROLE = {
  web_developer_seo: '/web-developer/reports',
  graphic_designer: '/graphic-designer/reports',
  web_developer_executive: '/web-dev-executive/reports',
  web_seo_manager: '/web-seo-manager/developer-reports',
  graphic_designer_executive: '/graphic-executive/reports',
};

export function getCheckReportsLinkForRole(role) {
  return CHECK_REPORTS_LINK_BY_ROLE[role] || '/';
}

/**
 * Bulk-inserts one notification row per recipient — called right after a
 * task's assignee rows are created (one-off assignment or a recurring
 * template's spawned occurrence), never from client code. Takes the
 * caller's already-open `db` handle rather than opening its own.
 */
export async function createNotificationsForUsers(db, userIds, { title, message, link }) {
  for (const userId of userIds) {
    await db.prepare(`
      INSERT INTO notifications (user_id, title, message, link) VALUES (?, ?, ?, ?)
    `).run(userId, title, message, link);
  }
}

// Where each kind of assigner looks at what came back.
const SUBMISSIONS_LINK_BY_ROLE = {
  admin: '/admin/manager-tasks',
  qa: '/qa/assign-tasks',
  seo_manager: '/seo-manager/associate-tasks',
  web_seo_manager: '/web-seo-manager/associate-tasks',
  writers_manager: '/writers-manager/associate-tasks',
  graphic_designer_executive: '/graphic-executive/tasks',
};

/**
 * Tells whoever assigned a task that one of its assignees has just submitted it. `tier` says which
 * table the task is in: 'manager' (manager_tasks) or 'associate' (associate_tasks). A task someone
 * added for themselves notifies nobody. Never throws: a failed notification must not undo a submission.
 */
export async function notifyTaskAssigner(db, { tier, taskId, userId, isLate = false }) {
  try {
    const table = tier === 'manager' ? 'manager_tasks' : 'associate_tasks';
    const task = await db.prepare(`
      SELECT t.task_text, t.created_by, u.role AS creator_role
      FROM ${table} t JOIN users u ON u.id = t.created_by
      WHERE t.id = ? AND u.is_active = 1
    `).get(taskId);
    if (!task || task.created_by === userId) return;
    const person = await db.prepare('SELECT name FROM users WHERE id = ?').get(userId);
    await createNotificationsForUsers(db, [task.created_by], {
      title: isLate ? 'Task completed late: needs your approval' : 'Task completed',
      message: `${person?.name || 'Someone'} completed: ${task.task_text.slice(0, 120)}`,
      link: SUBMISSIONS_LINK_BY_ROLE[task.creator_role] || '/',
    });
  } catch (err) {
    console.error('[Notifications] notifyTaskAssigner failed:', err);
  }
}
