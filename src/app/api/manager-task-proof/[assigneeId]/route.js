import { getDb } from '@/lib/db';
import { verifySession } from '@/lib/session';
import { imageResponse, parseImages } from '@/lib/multiImages';

// One manager's submitted proof image (admin -> manager tasks), served as a real image so the big
// all-managers pages don't have to inline every base64 picture. Visible to admin, QA, HR, the
// manager who submitted it, whoever assigned the task, and the support person it came from.
export async function GET(request, { params }) {
  const session = await verifySession();
  if (!session) return new Response('Unauthorized', { status: 401 });
  const { assigneeId } = await params;
  const id = parseInt(assigneeId, 10);
  if (!id) return new Response('Not found', { status: 404 });

  const db = await getDb();
  const row = await db.prepare(`
    SELECT a.proof_image_base64, a.extra_proof_images, a.user_id, t.created_by,
      (SELECT s.created_by FROM support_tasks s WHERE s.manager_task_id = t.id) AS support_user_id
    FROM manager_task_assignees a JOIN manager_tasks t ON t.id = a.task_id
    WHERE a.id = ?
  `).get(id);
  if (!row?.proof_image_base64) return new Response('Not found', { status: 404 });

  const allowed = ['admin', 'qa', 'hr'].includes(session.role) || row.user_id === session.userId || row.created_by === session.userId
    || (session.role === 'support' && row.support_user_id === session.userId);
  if (!allowed) return new Response('Forbidden', { status: 403 });

  // ?i=1.. selects one of the extra pictures
  const i = parseInt(new URL(request.url).searchParams.get('i'), 10) || 0;
  return imageResponse(i > 0 ? parseImages(row.extra_proof_images)[i - 1] : row.proof_image_base64);
}
