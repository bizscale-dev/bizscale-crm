import { getDb } from '@/lib/db';
import { verifySession } from '@/lib/session';
import ReminderForm from './ReminderForm';
import ReminderHistory from './ReminderHistory';
import { EXCLUDED_ROLES } from './roleLabels';

export const revalidate = 0;

export default async function QaReminderPage() {
  const session = await verifySession();
  const db = await getDb();

  const people = await db.prepare(`
    SELECT id, name, role FROM users
    WHERE is_active = 1 AND role NOT IN (${EXCLUDED_ROLES.map(() => '?').join(',')}) AND id != ?
    ORDER BY role, name
  `).all(...EXCLUDED_ROLES, session?.userId || 0);

  const reminders = await db.prepare(`
    SELECT r.id, r.message, r.created_at, u.name AS sent_by
    FROM qa_reminders r JOIN users u ON u.id = r.qa_user_id
    ORDER BY r.id DESC LIMIT 200
  `).all();
  const recipients = reminders.length
    ? await db.prepare(`
        SELECT reminder_id, user_name, user_role FROM qa_reminder_recipients
        WHERE reminder_id IN (${reminders.map(() => '?').join(',')}) ORDER BY id
      `).all(...reminders.map((r) => r.id))
    : [];
  const byReminder = new Map();
  for (const r of recipients) {
    if (!byReminder.has(r.reminder_id)) byReminder.set(r.reminder_id, []);
    byReminder.get(r.reminder_id).push({ name: r.user_name, role: r.user_role });
  }
  const history = reminders.map((r) => ({ ...r, to: byReminder.get(r.id) || [] }));

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
      <div>
        <h1 style={{ fontSize: '1.5rem', margin: '0 0 0.35rem' }}>Reminder</h1>
        <p style={{ color: 'var(--text-muted)', margin: 0, fontSize: '0.875rem' }}>
          Type a message and pick who it is for. Each person gets it as a notification, and it is saved in your history below.
        </p>
      </div>
      <ReminderForm people={people} />
      <ReminderHistory history={history} />
    </div>
  );
}
