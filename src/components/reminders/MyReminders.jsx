import { getDb } from '@/lib/db';
import { verifySession } from '@/lib/session';
import { pktDay } from '@/lib/formatTime';
import ReminderList from './ReminderList';

// The Reminders page of a portal: every reminder QA has sent to the signed-in person, latest first.
export default async function MyReminders() {
  const session = await verifySession();
  const db = await getDb();

  const rows = await db.prepare(`
    SELECT r.id, r.message, r.created_at, u.name AS sent_by
    FROM qa_reminder_recipients x
    JOIN qa_reminders r ON r.id = x.reminder_id
    LEFT JOIN users u ON u.id = r.qa_user_id
    WHERE x.user_id = ?
    ORDER BY r.id DESC
  `).all(session?.userId || 0);

  // Month is worked out in Pakistan time, so a late-night reminder is filed under the right one.
  const reminders = rows.map((r) => ({
    id: r.id,
    message: r.message,
    created_at: r.created_at,
    sent_by: r.sent_by || 'QA',
    month: pktDay(r.created_at).slice(0, 7),
  }));

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
      <div>
        <h1 style={{ fontSize: '1.5rem', margin: '0 0 0.35rem' }}>Reminders</h1>
        <p style={{ color: 'var(--text-muted)', margin: 0, fontSize: '0.875rem' }}>
          Every reminder QA has sent you, latest first.
        </p>
      </div>
      <ReminderList reminders={reminders} />
    </div>
  );
}
