import { getDb } from '@/lib/db';
import { verifySession } from '@/lib/session';
import { imageResponse } from '@/lib/multiImages';

// The image attached to a manager task (for example one the Graphic Designer Executive gave himself).
// Visible to the person who created it, to its assignees, and to admin / QA / HR.
export async function GET(_request, { params }) {
  const session = await verifySession();
  if (!session) return new Response('Unauthorized', { status: 401 });
  const { taskId } = await params;
  const id = parseInt(taskId, 10);
  if (!id) return new Response('Not found', { status: 404 });

  const db = await getDb();
  const task = await db.prepare('SELECT created_by, attachment_base64 FROM manager_tasks WHERE id = ?').get(id);
  if (!task?.attachment_base64) return new Response('Not found', { status: 404 });

  let allowed = ['admin', 'qa', 'hr'].includes(session.role) || task.created_by === session.userId;
  if (!allowed) {
    allowed = !!(await db.prepare('SELECT 1 AS x FROM manager_task_assignees WHERE task_id = ? AND user_id = ?').get(id, session.userId));
  }
  if (!allowed) return new Response('Forbidden', { status: 403 });

  return imageResponse(task.attachment_base64);
}
