import { reportSubject } from '@/lib/qaReports';

// Everything the QA team did on one Pakistan calendar day, newest first, for the admin's QA Activity page.
// Stored times are UTC, so a day is shifted by Pakistan's +5 hours. A deleted report leaves no trace.
const onDay = (column) => `date(${column}, '+5 hours') = ?`;

export async function loadQaActivity(db, day) {
  const people = await db.prepare("SELECT id, name FROM users WHERE role = 'qa' ORDER BY name").all();
  const events = [];
  const add = (type, at, userId, userName, title, detail, href) => events.push({ type, at, userId, userName, title, detail: detail || '', href });

  const reportColumns = 'q.id, q.source, q.title, q.web_client_name, q.work_done, q.note, m.name AS manager_name';
  const reportRows = (userColumn, timeColumn) => db.prepare(`
    SELECT ${reportColumns}, q.${timeColumn} AS at, u.id AS user_id, u.name AS user_name
    FROM qa_reports q
    JOIN users u ON u.id = q.${userColumn} AND u.role = 'qa'
    LEFT JOIN users m ON m.id = q.manager_id
    WHERE ${onDay(`q.${timeColumn}`)}
  `).all(day);

  for (const r of await reportRows('qa_user_id', 'created_at')) {
    add('report', r.at, r.user_id, r.user_name, `Reported ${r.manager_name || 'someone'} — ${reportSubject(r)}`, r.note, '/admin/qa/reports');
  }
  for (const r of await reportRows('qa_user_id', 'edited_at')) {
    add('edit', r.at, r.user_id, r.user_name, `Edited a report on ${r.manager_name || 'someone'} — ${reportSubject(r)}`, r.note, '/admin/qa/reports');
  }
  for (const r of await reportRows('followup_checked_by', 'followup_checked_at')) {
    add('followup', r.at, r.user_id, r.user_name, `Did the follow-up on ${r.manager_name || 'someone'} — ${reportSubject(r)}`, '', '/admin/qa/reports');
  }

  // Confirmed / rejected fixes and written comments all live in the report's thread.
  const comments = await db.prepare(`
    SELECT ${reportColumns}, c.kind, c.body, c.created_at AS at, u.id AS user_id, u.name AS user_name
    FROM qa_report_comments c
    JOIN users u ON u.id = c.user_id AND u.role = 'qa'
    JOIN qa_reports q ON q.id = c.report_id
    LEFT JOIN users m ON m.id = q.manager_id
    WHERE ${onDay('c.created_at')}
  `).all(day);
  const verbs = { confirmed: ['confirm', 'Confirmed the fix of'], rejected: ['reject', 'Rejected the fix of'] };
  for (const c of comments) {
    const [type, verb] = verbs[c.kind] || ['comment', 'Commented on a report of'];
    add(type, c.at, c.user_id, c.user_name, `${verb} ${c.manager_name || 'someone'} — ${reportSubject(c)}`, c.body, '/admin/qa/reports');
  }

  // Link checks are one row per link: shown as one line per QA person and client.
  const checks = await db.prepare(`
    SELECT k.kind, k.client_id, u.id AS user_id, u.name AS user_name,
      COALESCE(CASE WHEN k.kind = 'web' THEN w.name ELSE c.name END, 'a removed client') AS client_name,
      SUM(k.status = 'pass') AS passed, SUM(k.status = 'fail') AS failed, MAX(k.checked_at) AS at
    FROM qa_link_checks k
    JOIN users u ON u.id = k.checked_by AND u.role = 'qa'
    LEFT JOIN clients c ON k.kind = 'seo' AND c.id = k.client_id
    LEFT JOIN web_clients w ON k.kind = 'web' AND w.id = k.client_id
    WHERE ${onDay('k.checked_at')}
    GROUP BY u.id, k.kind, k.client_id
  `).all(day);
  for (const k of checks) {
    add('check', k.at, k.user_id, k.user_name, `Checked links of ${String(k.client_name).trim()}`, `${k.passed} passed · ${k.failed} failed`, k.kind === 'web' ? '/admin/qa/web-clients' : '/admin/qa/seo-clients');
  }

  for (const [tasks, assignees] of [['manager_tasks', 'manager_task_assignees'], ['associate_tasks', 'associate_task_assignees']]) {
    const rows = await db.prepare(`
      SELECT t.task_text, t.due_date, t.created_at AS at, u.id AS user_id, u.name AS user_name, group_concat(p.name, ', ') AS people
      FROM ${tasks} t
      JOIN users u ON u.id = t.created_by AND u.role = 'qa'
      LEFT JOIN ${assignees} a ON a.task_id = t.id
      LEFT JOIN users p ON p.id = a.user_id
      WHERE ${onDay('t.created_at')}
      GROUP BY t.id
    `).all(day);
    for (const t of rows) add('task', t.at, t.user_id, t.user_name, `Assigned a task to ${t.people || 'nobody'} (due ${t.due_date})`, t.task_text, '/admin/qa/assign-tasks');
  }

  events.sort((a, b) => String(b.at).localeCompare(String(a.at)));
  const totals = people.map((p) => {
    const own = events.filter((e) => e.userId === p.id);
    const links = checks.filter((k) => k.user_id === p.id);
    const count = (type) => own.filter((e) => e.type === type).length;
    return {
      id: p.id,
      name: p.name,
      reports: count('report'),
      confirmed: count('confirm'),
      rejected: count('reject'),
      passed: links.reduce((n, k) => n + Number(k.passed), 0),
      failed: links.reduce((n, k) => n + Number(k.failed), 0),
      followups: count('followup'),
      tasks: count('task'),
      last: own[0]?.at || null,
    };
  });
  return { events, totals };
}
