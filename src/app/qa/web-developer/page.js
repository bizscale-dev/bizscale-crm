import { pktDay } from '@/lib/formatTime';
import { loadWebDeveloperData } from '@/lib/webDeveloperData';
import WebDeveloperView from './WebDeveloperView';

export const revalidate = 0;

export default async function QaWebDeveloperPage() {
  const data = await loadWebDeveloperData();
  return <WebDeveloperView {...data} today={pktDay(new Date().toISOString())} />;
}
