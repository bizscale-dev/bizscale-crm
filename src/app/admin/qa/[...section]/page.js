import { notFound } from 'next/navigation';
import QaStatsPage from '@/app/qa/stats/page';
import QaClientsStatsPage from '@/app/qa/clients-stats/page';
import QaReportsPage from '@/app/qa/reports/page';
import QaManagerTasksPage from '@/app/qa/manager-tasks/page';
import QaSeoAssociatesPage from '@/app/qa/seo-associates/page';
import QaWebSeoAssociatesPage from '@/app/qa/web-seo-associates/page';
import QaWebDeveloperPage from '@/app/qa/web-developer/page';
import QaDesignersPage from '@/app/qa/designers/page';
import QaSeoClientsPage from '@/app/qa/seo-clients/page';
import QaWebClientsPage from '@/app/qa/web-clients/page';
import QaEodPage from '@/app/qa/eod/page';
import QaEodManagerPage from '@/app/qa/eod/[id]/page';
import QaAssignTasksPage from '@/app/qa/assign-tasks/page';
import QaFollowUpsPage from '@/app/qa/follow-ups/page';

export const revalidate = 0;

const PAGES = {
  stats: QaStatsPage,
  'clients-stats': QaClientsStatsPage,
  'manager-tasks': QaManagerTasksPage,
  'seo-associates': QaSeoAssociatesPage,
  'web-seo-associates': QaWebSeoAssociatesPage,
  'web-developer': QaWebDeveloperPage,
  designers: QaDesignersPage,
  'seo-clients': QaSeoClientsPage,
  'web-clients': QaWebClientsPage,
  'follow-ups': QaFollowUpsPage,
};

export default async function AdminQaSectionPage({ params, searchParams }) {
  const [name, id, extra] = (await params).section;
  if (extra) notFound();
  const query = await searchParams;

  if (name === 'eod') {
    return id ? <QaEodManagerPage params={Promise.resolve({ id })} basePath="/admin/qa" /> : <QaEodPage basePath="/admin/qa" />;
  }
  if (id) notFound();
  if (name === 'reports') return <QaReportsPage readOnly status={query?.status} basePath="/admin/qa/reports" eodBase="/admin/qa/eod" />;
  if (name === 'resolved') return <QaReportsPage readOnly onlyResolved eodBase="/admin/qa/eod" />;
  // QA's Executives page is only a form to file a report by hand; admin sees the reports filed that way.
  if (name === 'executives') {
    return <QaReportsPage readOnly onlyManual status={query?.status} basePath="/admin/qa/executives" eodBase="/admin/qa/eod" />;
  }
  if (name === 'assign-tasks') return <QaAssignTasksPage allQa />;

  const Page = PAGES[name];
  if (!Page) notFound();
  return <Page searchParams={searchParams} />;
}
