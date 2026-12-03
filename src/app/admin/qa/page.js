import { redirect } from 'next/navigation';
import { getDb } from '@/lib/db';
import { loadQaActivity, qaActivityMonths } from '@/lib/qaActivity';
import { pakistanDate, isIsoDate } from '@/lib/qaAssociateWork';
import QaActivityView from './QaActivityView';

export const revalidate = 0;

export default async function AdminQaActivityPage({ searchParams }) {
  const { tab, status, date, month } = await searchParams;
  // Old links used /admin/qa?tab=…
  if (/^[a-z-]+$/.test(tab || '')) redirect(`/admin/qa/${tab}${/^[a-z]+$/.test(status || '') ? `?status=${status}` : ''}`);

  const today = pakistanDate(0);
  const day = isIsoDate(date) && date <= today ? date : today;
  const db = await getDb();
  const months = await qaActivityMonths(db, today.slice(0, 7));
  // ?month=YYYY-MM shows a whole month instead of one day.
  const chosen = months.includes(month) ? month : '';
  const data = await loadQaActivity(db, chosen || day);
  return <QaActivityView key={chosen || day} {...data} date={day} month={chosen} months={months} today={today} />;
}
