import { AdminQaView } from '@/components/qa/QaView';
import QaTabs from './QaTabs';

// Every page of the QA portal, read only, inside the admin portal.
export default function AdminQaLayout({ children }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
      <QaTabs />
      <AdminQaView>{children}</AdminQaView>
    </div>
  );
}
