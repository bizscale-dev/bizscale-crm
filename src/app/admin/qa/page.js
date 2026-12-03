import { redirect } from 'next/navigation';
import { getDb } from '@/lib/db';
import { loadQaActivity } from '@/lib/qaActivity';
import { pakistanDate, isIsoDate } from '@/lib/qaAssociateWork';
import QaActivityView from './QaActivityView';

export const revalidate = 0;

export default async function AdminQaActivityPage({ searchParams }) {
  const { tab, status, date } = await searchParams;
  // Old links used /admin/qa?tab=…
  if (/^[a-z-]+$/.test(tab || '')) redirect(`/admin/qa/${tab}${/^[a-z]+$/.test(status || '') ? `?status=${status}` : ''}`);

  const today = pakistanDate(0);
  const day = isIsoDate(date) && date <= today ? date : today;
  const data = await loadQaActivity(await getDb(), day);
  return <QaActivityView key={day} {...data} date={day} today={today} />;
}
