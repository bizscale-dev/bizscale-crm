import { refuseUnlessAdminOrCron } from '@/lib/authz';
import { releaseDueQaTasks } from '@/lib/qaAssign';

/**
 * GET /api/cron/release-scheduled-tasks
 *
 * Called every minute by the VPS (/etc/cron.d/bizscale-release): sends the QA tasks whose scheduled
 * time has arrived.
 */
export async function GET(request) {
  const denied = await refuseUnlessAdminOrCron(request);
  if (denied) return denied;
  const released = await releaseDueQaTasks();
  return Response.json({ success: true, released });
}
