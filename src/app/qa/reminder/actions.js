'use server';

import { getDb } from '@/lib/db';
import { verifySession } from '@/lib/session';
import { revalidatePath } from 'next/cache';
import { createNotificationsForUsers } from '@/lib/notifications';
import { EXCLUDED_ROLES } from './roleLabels';

// Where each role lands when they click the notification: their Reminders page, or their portal home if they have none.
const HOME_BY_ROLE = {
  seo_associate: '/associate/reminders',
  senior_seo_associate: '/associate/reminders',
  writer: '/writer',
  manager: '/manager',
  web_seo_associate: '/web-associate/reminders',
  writers_manager: '/writers-manager',
  seo_manager: '/seo-manager/reminders',
  web_seo_manager: '/web-seo-manager/reminders',
  hr: '/hr',
  qa: '/qa',
  web_developer_seo: '/web-developer/reminders',
  web_developer_executive: '/web-dev-executive',
  graphic_designer: '/graphic-designer/reminders',
  graphic_designer_executive: '/graphic-executive/reminders',
  support: '/support',
};

const MAX_MESSAGE = 1000;

/**
 * QA sends a typed reminder to one or more people (any active user except admin). Each
 * recipient gets a notification, and the reminder + who it went to is saved in QA's history.
 */
export async function sendReminder({ message, userIds }) {
  const session = await verifySession();
  if (!session || session.role !== 'qa') return { error: 'Not authorized' };

  const text = typeof message === 'string' ? message.trim() : '';
  if (!text) return { error: 'Type a message first' };
  if (text.length > MAX_MESSAGE) return { error: `Message is too long (max ${MAX_MESSAGE} characters)` };

  const ids = [...new Set((Array.isArray(userIds) ? userIds : []).map((i) => parseInt(i, 10)).filter(Boolean))];
  if (ids.length === 0) return { error: 'Pick at least one person' };
  if (ids.length > 500) return { error: 'Too many people selected' };

  const db = await getDb();
  const people = await db.prepare(
    `SELECT id, name, role FROM users WHERE is_active = 1 AND role NOT IN (${EXCLUDED_ROLES.map(() => '?').join(',')}) AND id != ? AND id IN (${ids.map(() => '?').join(',')})`
  ).all(...EXCLUDED_ROLES, session.userId, ...ids);
  if (people.length !== ids.length) return { error: 'One of the selected people was not found' };

  const created = await db.prepare('INSERT INTO qa_reminders (qa_user_id, message) VALUES (?, ?)').run(session.userId, text);
  const reminderId = Number(created.lastInsertRowid);
  await db.batch(people.map((p) => ({
    sql: 'INSERT INTO qa_reminder_recipients (reminder_id, user_id, user_name, user_role) VALUES (?, ?, ?, ?)',
    args: [reminderId, p.id, p.name, p.role],
  })));

  for (const p of people) {
    await createNotificationsForUsers(db, [p.id], {
      title: 'Reminder from QA',
      message: text,
      link: HOME_BY_ROLE[p.role] || '/',
    });
  }

  revalidatePath('/qa/reminder');
  return { success: true, count: people.length };
}
