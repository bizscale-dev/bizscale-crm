import { getDb } from '@/lib/db';
import { chatConfig, getConnection, loadClientList, loadHistory, loadPresets, loadSpaces } from '@/lib/clientChat';
import AdminClientChat from '@/components/chat/AdminClientChat';

export const revalidate = 0;

export default async function AdminClientChatPage({ searchParams }) {
  const params = await searchParams;
  const db = await getDb();
  const [connection, presets, spaces, clients, history, test] = await Promise.all([
    getConnection(db),
    loadPresets(db),
    loadSpaces(db),
    loadClientList(db),
    loadHistory(db, 100),
    db.prepare("SELECT value FROM settings WHERE key = 'google_chat_test_space'").get(),
  ]);
  const { clientId, clientSecret, redirectUri, sender } = chatConfig();
  const error = typeof params?.chat_error === 'string' ? params.chat_error.slice(0, 200) : '';
  const notice = error ? { error: true, text: error } : params?.chat === 'connected' && connection ? { text: 'Google Chat is connected.' } : null;

  return (
    <AdminClientChat
      connection={connection}
      configured={!!(clientId && clientSecret && redirectUri)}
      sender={sender}
      notice={notice}
      testSpace={test?.value || ''}
      presets={presets}
      spaces={spaces}
      missing={clients.filter((c) => !c.spaceId).map((c) => c.name)}
      history={history}
    />
  );
}
