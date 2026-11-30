import { getDb } from '@/lib/db';
import { withQaDue } from '@/lib/qaReports';
import { MANAGER_FILTER_ROLES, ASSOCIATE_FILTER_ROLES } from '../statsUtils';
import QaStatsClient from './QaStatsClient';

export const revalidate = 0;

export default async function QaStatsPage() {
  const db = await getDb();

  const roles = [...MANAGER_FILTER_ROLES, ...ASSOCIATE_FILTER_ROLES];
  const people = await db.prepare(`
    SELECT id, name, role FROM users
    WHERE role IN (${roles.map(() => '?').join(',')}) AND is_active = 1
    ORDER BY name
  `).all(...roles);

  // Every report ever filed (screenshots deliberately left out — they're big
  // and the stats view never shows them). The view filters by person and
  // date range in the browser, so switching filters is instant.
  const rows = await db.prepare(`
    SELECT q.id, q.source, q.status, q.created_at, q.resolve_days, q.resolved_at,
      q.severity, q.title, q.web_client_name, q.work_done, q.note,
      q.manager_id, m.name as manager_name, m.role as manager_role,
      q.associate_id, a.name as associate_name, a.role as associate_role
    FROM qa_reports q
    JOIN users m ON m.id = q.manager_id
    LEFT JOIN users a ON a.id = q.associate_id
    ORDER BY q.created_at DESC
  `).all();

  const today = new Date().toISOString().split('T')[0];

  return <QaStatsClient reports={withQaDue(rows)} people={people} today={today} />;
}
