'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

const GROUPS = [
  { label: 'Activity', tabs: [['', 'QA Activity']] },
  { label: 'Performance & Reports', tabs: [['stats', 'Stats'], ['clients-stats', 'Clients Stats'], ['reports', 'Reports'], ['resolved', 'Resolved']] },
  { label: 'Team Management', tabs: [['manager-tasks', 'Managers Tasks'], ['seo-associates', 'SEO Associates'], ['web-seo-associates', 'Web SEO Associates'], ['web-developer', 'Web Developer'], ['designers', 'Designers'], ['seo-clients', 'SEO Clients'], ['web-clients', 'Web Clients'], ['executives', 'Executives']] },
  { label: 'Daily Operations', tabs: [['eod', 'EOD'], ['assign-tasks', 'Assigned Tasks'], ['follow-ups', 'Follow-ups']] },
];

export default function QaTabs() {
  const current = usePathname().split('/')[3] || '';
  return (
    <nav style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem', borderBottom: '1px solid var(--border)', paddingBottom: '0.9rem' }}>
      {GROUPS.map((g) => (
        <div key={g.label} style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap', alignItems: 'center' }}>
          <span style={{ fontSize: '0.68rem', fontWeight: '700', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em', minWidth: '160px' }}>{g.label}</span>
          {g.tabs.map(([key, label]) => {
            const on = current === key;
            return (
              <Link key={key} href={key ? `/admin/qa/${key}` : '/admin/qa'} aria-current={on ? 'page' : undefined} style={{
                padding: '0.35rem 0.9rem', borderRadius: '2rem', fontSize: '0.82rem', fontWeight: '600', textDecoration: 'none',
                border: `1.5px solid ${on ? 'var(--primary)' : 'var(--border)'}`,
                backgroundColor: on ? 'rgba(22, 178, 147, 0.1)' : 'transparent',
                color: on ? 'var(--primary)' : 'var(--text-muted)',
              }}>{label}</Link>
            );
          })}
        </div>
      ))}
    </nav>
  );
}
