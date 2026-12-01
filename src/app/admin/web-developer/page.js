import { pktDay } from '@/lib/formatTime';
import { loadWebDeveloperData } from '@/lib/webDeveloperData';
import AdminWebDeveloperView from './AdminWebDeveloperView';

export const revalidate = 0;

export default async function AdminWebDeveloperPage() {
  const data = await loadWebDeveloperData();
  return <AdminWebDeveloperView {...data} today={pktDay(new Date().toISOString())} />;
}
