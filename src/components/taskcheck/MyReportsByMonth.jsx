'use client';

import { useState } from 'react';
import { pktDay } from '@/lib/formatTime';
import ReportsClient from '@/components/taskcheck/ReportsClient';
import ManagerQaReports from '@/components/ManagerQaReports';

const monthOf = (r) => pktDay(r.created_at).slice(0, 7);

function monthLabel(month) {
  const [year, m] = month.split('-').map(Number);
  return new Date(Date.UTC(year, m - 1, 1)).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
}

// A reported person's own Reports page, one month at a time (the current one first): the number cards
// and both lists follow the chosen month.
export default function MyReportsByMonth({ reports, qaReports, currentMonth, resolveAction, resolveDays }) {
  const [month, setMonth] = useState(currentMonth); // '' = all months
  const all = [...reports, ...qaReports];
  const months = [...new Set([currentMonth, ...all.map(monthOf)])].sort().reverse();
  const inMonth = (r) => !month || monthOf(r) === month;
  const shownQa = qaReports.filter(inMonth);
  // Unfixed work from an earlier month must not disappear just because the month changed.
  const olderOpen = month ? all.filter((r) => r.status === 'open' && monthOf(r) < month).length : 0;

  return (
    <>
      <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'center', flexWrap: 'wrap' }}>
        <label htmlFor="report-month" style={{ fontSize: '0.85rem', fontWeight: 600 }}>Month</label>
        <select id="report-month" value={month} onChange={(e) => setMonth(e.target.value)}
          style={{ padding: '0.45rem 0.75rem', borderRadius: '0.5rem', border: '1px solid var(--border)', backgroundColor: 'var(--background)', color: 'var(--foreground)', fontSize: '0.875rem' }}>
          {months.map((m) => <option key={m} value={m}>{monthLabel(m)}{m === currentMonth ? ' (current)' : ''}</option>)}
          <option value="">All months</option>
        </select>
        {olderOpen > 0 && (
          <button type="button" onClick={() => setMonth('')}
            style={{ padding: '0.4rem 0.8rem', borderRadius: '0.5rem', border: '1px solid #f59e0b', backgroundColor: 'rgba(245, 158, 11, 0.1)', color: '#f59e0b', fontSize: '0.8rem', fontWeight: 600, cursor: 'pointer' }}>
            {olderOpen} still open from earlier months. Show all
          </button>
        )}
      </div>
      <ReportsClient reports={reports.filter(inMonth)} mode="mine" />
      {shownQa.length > 0 && (
        <>
          <div>
            <h1 style={{ fontSize: '1.5rem', margin: '0 0 0.35rem' }}>QA Reports</h1>
            <p style={{ color: 'var(--text-muted)', margin: 0, fontSize: '0.875rem' }}>Issues QA flagged on your work. Fix them and submit the fix — QA confirms it.</p>
          </div>
          <ManagerQaReports reports={shownQa} resolveAction={resolveAction} resolveDays={resolveDays} allowImages />
        </>
      )}
    </>
  );
}
