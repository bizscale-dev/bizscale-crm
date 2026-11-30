'use client';

import { useMemo, useState } from 'react';
import { cardStyle, StatPill } from '../qaStyles';
import QaBarChart from '../QaBarChart';
import { DateRangeControls, quickBtn, StatusChip, TypeTag, formatResolveTime, labelStyle, inputStyle, th, td } from '../QaStatsShared';
import { SOURCES, MANAGER_FILTER_ROLES, ASSOCIATE_FILTER_ROLES, associateOf, bucketize, filedDate, formatDay, inRange, isManagerReport, matchesPerson, monthRange, statusOf, summarize } from '../statsUtils';

const ROLE_LABELS = {
  web_seo_manager: 'Web SEO Managers',
  seo_manager: 'SEO Managers',
  senior_seo_associate: 'Senior SEO Associates',
  writers_manager: 'Writers Managers',
  seo_associate: 'SEO Associates',
  web_seo_associate: 'Web SEO Associates',
  writer: 'Writers',
  web_developer_seo: 'Web Developers',
  graphic_designer: 'Graphic Designers',
};
const singular = (role) => (ROLE_LABELS[role] || role).replace(/s$/, '');
const SEVERITY_COLORS = { high: 'var(--danger)', medium: '#f59e0b', low: 'var(--success)' };
const LIST_CAP = 100;

function subjectOf(r) {
  if (r.source === 'manual') return r.title || r.web_client_name || 'Manual report';
  if (r.source === 'manager_task') return `Task: ${(r.work_done || '').slice(0, 80)}`;
  return r.web_client_name;
}

// One side of the filter: an "All …" button, then the people grouped by role.
function PeopleFilter({ label, allLabel, allValue, roles, people, value, onChange }) {
  return (
    <div>
      <label style={labelStyle}>{label}</label>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
          <button type="button" style={quickBtn(value === allValue)} onClick={() => onChange(allValue)}>{allLabel}</button>
        </div>
        {roles.map((role) => {
          const list = people.filter((p) => p.role === role);
          if (list.length === 0) return null;
          return (
            <div key={role} style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
              <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)', minWidth: '7.5rem' }}>{ROLE_LABELS[role] || role}</span>
              {list.map((p) => (
                <button key={p.id} type="button" style={quickBtn(value === String(p.id))} onClick={() => onChange(String(p.id))}>{p.name}</button>
              ))}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// Filed / open / overdue / resolved per person. `personOf` says whom a report counts for (or null).
function tally(reports, personOf, nowMs) {
  const map = new Map();
  for (const r of reports) {
    const p = personOf(r);
    if (!p) continue;
    if (!map.has(p.id)) map.set(p.id, { ...p, total: 0, open: 0, overdue: 0, resolved: 0 });
    const row = map.get(p.id);
    row.total += 1;
    const st = statusOf(r, nowMs);
    if (st === 'resolved') row.resolved += 1; else { row.open += 1; if (st === 'overdue') row.overdue += 1; }
  }
  return [...map.values()].sort((a, b) => b.total - a.total);
}

function BreakdownTable({ title, column, rows, onPick }) {
  return (
    <div style={cardStyle}>
      <h2 style={{ fontSize: '1.05rem', margin: '0 0 1rem' }}>{title}</h2>
      <div style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr>{[column, 'Issues', 'Open', 'Overdue', 'Resolved'].map((h) => <th key={h} style={th}>{h}</th>)}</tr>
          </thead>
          <tbody>
            {rows.map((m) => (
              <tr key={m.id} onClick={() => onPick(String(m.id))} style={{ cursor: 'pointer' }}>
                <td style={td}><strong>{m.name}</strong> <span style={{ color: 'var(--text-muted)', fontSize: '0.72rem' }}>· {singular(m.role)}</span></td>
                <td style={td}>{m.total}</td>
                <td style={{ ...td, color: m.open ? '#f59e0b' : undefined }}>{m.open}</td>
                <td style={{ ...td, color: m.overdue ? 'var(--danger)' : undefined }}>{m.overdue}</td>
                <td style={{ ...td, color: 'var(--success)' }}>{m.resolved}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p style={{ fontSize: '0.72rem', color: 'var(--text-muted)', margin: '0.75rem 0 0' }}>Click a name to drill into their issues.</p>
    </div>
  );
}

export default function QaStatsView({ reports, people, today }) {
  // '' = everyone, 'managers', 'associates', or one person's id
  const [filter, setFilter] = useState('');
  const initial = monthRange(today, 0);
  const [from, setFrom] = useState(initial.from);
  const [to, setTo] = useState(initial.to);
  const [nowMs] = useState(() => Date.now());

  const filtered = useMemo(
    () => reports.filter((r) => matchesPerson(r, filter) && inRange(filedDate(r), from, to)),
    [reports, filter, from, to]
  );
  const summary = useMemo(() => summarize(filtered, nowMs), [filtered, nowMs]);
  const { buckets, unit } = useMemo(() => bucketize(filtered, from, to), [filtered, from, to]);

  const byManager = useMemo(
    () => tally(filtered, (r) => (isManagerReport(r) ? { id: r.manager_id, name: r.manager_name, role: r.manager_role } : null), nowMs),
    [filtered, nowMs]
  );
  const byAssociate = useMemo(() => tally(filtered, associateOf, nowMs), [filtered, nowMs]);

  const group = filter === '' || filter === 'managers' || filter === 'associates';
  const selectedName = filter === 'managers' ? 'All managers' : filter === 'associates' ? 'All associates' : people.find((p) => String(p.id) === filter)?.name;
  const sorted = [...filtered].sort((a, b) => (a.created_at < b.created_at ? 1 : -1));

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
      <div>
        <h1 style={{ fontSize: '1.5rem', margin: '0 0 0.35rem' }}>Stats</h1>
        <p style={{ color: 'var(--text-muted)', margin: 0, fontSize: '0.875rem' }}>
          Issues QA has raised, by month. Pick a manager or an associate (or leave it on everyone) and set the dates to see
          how many were filed, how fast they got resolved, and how it trended.
        </p>
      </div>

      <div style={{ ...cardStyle, display: 'flex', flexDirection: 'column', gap: '1.1rem' }}>
        <div>
          <button type="button" style={quickBtn(!filter)} onClick={() => setFilter('')}>Everyone</button>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '1.1rem 2rem', marginTop: '1rem' }}>
            <PeopleFilter label="Managers" allLabel="All managers" allValue="managers" roles={MANAGER_FILTER_ROLES} people={people} value={filter} onChange={setFilter} />
            <PeopleFilter label="Associates" allLabel="All associates" allValue="associates" roles={ASSOCIATE_FILTER_ROLES} people={people} value={filter} onChange={setFilter} />
          </div>
        </div>
        <DateRangeControls from={from} to={to} setFrom={setFrom} setTo={setTo} today={today} allowAllTime />
      </div>

      <div style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap' }}>
        <StatPill label="Issues filed" value={summary.total} color="var(--primary)" />
        <StatPill label="Open" value={summary.open} color="#f59e0b" />
        <StatPill label="Overdue" value={summary.overdue} color="var(--danger)" />
        <StatPill label="Resolved" value={summary.resolved} color="var(--success)" />
        <StatPill label="Avg. time to resolve" value={formatResolveTime(summary.avgResolveDays)} color="var(--foreground)" />
        <StatPill label="Resolved on time" value={summary.onTimePct === null ? '—' : `${summary.onTimePct}%`} color="var(--foreground)" />
      </div>

      <div style={cardStyle}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: '1rem' }}>
          <h2 style={{ fontSize: '1.05rem', margin: 0 }}>Issues in this period</h2>
          <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
            {sorted.length > LIST_CAP ? `Latest ${LIST_CAP} of ${sorted.length}` : `${sorted.length} total`}
          </span>
        </div>
        {sorted.length === 0 ? (
          <p style={{ color: 'var(--text-muted)', margin: 0, textAlign: 'center', padding: '1rem 0' }}>Nothing filed in this period.</p>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr>{['Filed', group && 'Person', 'Type', 'About', 'Note', 'Status'].filter(Boolean).map((h) => <th key={h} style={th}>{h}</th>)}</tr>
              </thead>
              <tbody>
                {sorted.slice(0, LIST_CAP).map((r) => (
                  <tr key={r.id}>
                    <td style={{ ...td, whiteSpace: 'nowrap' }}>{formatDay(filedDate(r))}</td>
                    {group && <td style={td}>{r.manager_name}{r.associate_name && r.associate_id !== r.manager_id ? ` · ${r.associate_name}` : ''}</td>}
                    <td style={td}><TypeTag source={r.source} />{r.severity && <div style={{ fontSize: '0.68rem', color: SEVERITY_COLORS[r.severity], textTransform: 'uppercase', fontWeight: '700', marginTop: '0.15rem' }}>{r.severity}</div>}</td>
                    <td style={{ ...td, maxWidth: '220px', wordBreak: 'break-word' }}>{subjectOf(r)}</td>
                    <td style={{ ...td, maxWidth: '320px', color: 'var(--text-muted)', wordBreak: 'break-word' }}>{r.note.length > 140 ? `${r.note.slice(0, 140)}…` : r.note}</td>
                    <td style={td}><StatusChip status={statusOf(r, nowMs)} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '1.5rem' }}>
        <div style={cardStyle}>
          <h2 style={{ fontSize: '1.05rem', margin: '0 0 1rem' }}>By type</h2>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.7rem' }}>
            {SOURCES.map((s) => {
              const n = summary.bySource[s.key] || 0;
              const pct = summary.total ? (n / summary.total) * 100 : 0;
              return (
                <div key={s.key}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.82rem', marginBottom: '0.25rem' }}>
                    <span>{s.label}</span><strong>{n}</strong>
                  </div>
                  <div style={{ height: '6px', backgroundColor: 'var(--border)', borderRadius: '3px', overflow: 'hidden' }}>
                    <div style={{ width: `${pct}%`, height: '100%', backgroundColor: s.color }} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div style={cardStyle}>
          <h2 style={{ fontSize: '1.05rem', margin: '0 0 0.3rem' }}>Severity</h2>
          <p style={{ fontSize: '0.72rem', color: 'var(--text-muted)', margin: '0 0 1rem' }}>Manual reports only — EOD and task flags don&apos;t carry a severity.</p>
          <div style={{ display: 'flex', gap: '0.75rem' }}>
            {['high', 'medium', 'low'].map((k) => (
              <div key={k} style={{ flex: 1, padding: '0.75rem', backgroundColor: 'var(--background)', border: '1px solid var(--border)', borderRadius: '0.5rem', textAlign: 'center' }}>
                <div style={{ fontSize: '1.4rem', fontWeight: '700', color: SEVERITY_COLORS[k] }}>{summary.bySeverity[k]}</div>
                <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', textTransform: 'uppercase', marginTop: '0.15rem' }}>{k}</div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {group && filter !== 'associates' && byManager.length > 0 && (
        <BreakdownTable title="By manager" column="Manager" rows={byManager} onPick={setFilter} />
      )}
      {group && filter !== 'managers' && byAssociate.length > 0 && (
        <BreakdownTable title="By associate" column="Associate" rows={byAssociate} onPick={setFilter} />
      )}

      <div style={cardStyle}>
        <h2 style={{ fontSize: '1.05rem', margin: '0 0 1rem' }}>
          Issues over time{selectedName ? ` — ${selectedName}` : ''}
        </h2>
        <QaBarChart buckets={buckets} unit={unit} />
      </div>
    </div>
  );
}
