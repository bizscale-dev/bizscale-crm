import { getDb } from '@/lib/db';
import { getConnection, loadClientList, loadHistory, loadPresets } from '@/lib/clientChat';
import SupportMessages from '@/components/chat/SupportMessages';

export const revalidate = 0;

export default async function SupportMessagesPage() {
  const db = await getDb();
  const [clients, presets, history, connection] = await Promise.all([loadClientList(db), loadPresets(db), loadHistory(db, 50), getConnection(db)]);
  return <SupportMessages clients={clients} presets={presets} history={history} connected={!!connection} />;
}
