'use server';

import { getDb } from '@/lib/db';
import { verifySession } from '@/lib/session';
import { revalidatePath } from 'next/cache';

const MANAGER_ROLES = ['seo_manager', 'web_seo_manager', 'writers_manager', 'senior_seo_associate', 'graphic_designer_executive'];
const PORTAL_PATHS = {
  seo_manager: '/seo-manager/tasks',
  web_seo_manager: '/web-seo-manager/tasks',
  writers_manager: '/writers-manager/tasks',
  senior_seo_associate: '/associate/senior-tasks',
  graphic_designer_executive: '/graphic-executive/my-tasks',
};

/**
 * Ticks, unticks or pauses one item of a checklist task for the signed-in manager.
 * Only their own assignment can be changed, and only until they've submitted it.
 * Pausing (GBP Posting only) marks the client done and remembers that it was paused.
 */
export async function setChecklistItem(taskId, index, checked, paused = false) {
  const session = await verifySession();
  if (!session || !MANAGER_ROLES.includes(session.role)) return { error: 'Not authorized' };

  const id = parseInt(taskId, 10);
  const idx = parseInt(index, 10);
  if (!id || Number.isNaN(idx) || idx < 0) return { error: 'Invalid item' };

  try {
    const db = await getDb();
    const row = await db.prepare(`
      SELECT a.id, a.submitted_at, a.checklist_done, a.checklist_paused, t.kind, COALESCE(a.checklist, t.checklist) AS checklist
      FROM manager_task_assignees a JOIN manager_tasks t ON t.id = a.task_id
      WHERE a.task_id = ? AND a.user_id = ?
    `).get(id, session.userId);
    if (!row) return { error: 'This task is not assigned to you' };
    if (row.submitted_at) return { error: 'This task is already submitted' };

    let items = [];
    try { items = JSON.parse(row.checklist || '[]'); } catch { items = []; }
    if (!Array.isArray(items) || idx >= items.length) return { error: 'Invalid item' };

    if (paused && row.kind !== 'gbp_posting') return { error: 'This task cannot be paused' };

    const toSet = (value) => {
      try { const list = JSON.parse(value || '[]'); return new Set(Array.isArray(list) ? list : []); } catch { return new Set(); }
    };
    const toJson = (set) => JSON.stringify([...set].sort((a, b) => a - b));
    const done = toSet(row.checklist_done);
    const pausedSet = toSet(row.checklist_paused);
    if (checked || paused) done.add(idx); else done.delete(idx);
    if (paused) pausedSet.add(idx); else pausedSet.delete(idx);

    await db.prepare('UPDATE manager_task_assignees SET checklist_done = ?, checklist_paused = ? WHERE id = ?')
      .run(toJson(done), toJson(pausedSet), row.id);

    revalidatePath(PORTAL_PATHS[session.role]);
    revalidatePath('/admin/manager-tasks');
    return { success: true };
  } catch (err) {
    console.error('[ManagerTasks] setChecklistItem failed:', err);
    return { error: 'Could not save — please try again.' };
  }
}
