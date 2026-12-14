import { getDb } from '@/lib/db';
import { getClientOwnership } from '@/lib/qaClientOwners';
import ExecutiveReportForm from '../executives/ExecutiveReportForm';
import { submitAssociateReport } from '../executives/actions';

export const revalidate = 0;

const ROLE_LABELS = {
  seo_associate: 'SEO Associates',
  senior_seo_associate: 'Senior SEO Associates',
  web_seo_associate: 'Web SEO Associates',
};

export default async function QaAssociatesReportPage() {
  const db = await getDb();

  const associates = await db.prepare(`
    SELECT id, name, role FROM users
    WHERE role IN ('seo_associate', 'senior_seo_associate', 'web_seo_associate') AND is_active = 1
    ORDER BY role, name
  `).all();

  const { clientNames } = await getClientOwnership(db, []);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
      <div>
        <h1 style={{ fontSize: '1.5rem', margin: '0 0 0.35rem' }}>Associates</h1>
        <p style={{ color: 'var(--text-muted)', margin: 0, fontSize: '0.875rem' }}>
          File a report by hand against one or more associates — pick who it is for and, if it concerns clients, the clients. It shows up on that associate&apos;s own Reports page
          (with a working-day deadline to resolve it) and in your Reports page, like the ones flagged from links and tasks.
        </p>
      </div>

      <ExecutiveReportForm
        managers={associates}
        clients={clientNames}
        owners={{}}
        roleLabels={ROLE_LABELS}
        action={submitAssociateReport}
        ownerless
        peopleLabel="Associates"
      />
    </div>
  );
}
