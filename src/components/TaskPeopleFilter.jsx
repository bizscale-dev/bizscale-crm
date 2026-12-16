'use client';

// Filter for a manager's "Assigned Tasks" list: pick one person to see only what was assigned to them,
// and / or only the tasks the signed-in manager assigned.

export function filterAssignedTasks(tasks, { personId, mineOnly, meId }) {
  return tasks
    .filter((t) => !mineOnly || t.created_by === meId)
    .map((t) => (personId ? { ...t, assignees: t.assignees.filter((a) => a.user_id === personId) } : t))
    .filter((t) => t.assignees.length > 0);
}

function Chip({ active, onClick, children }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={active}
      style={{
        padding: '0.3rem 0.75rem', borderRadius: '1rem', cursor: 'pointer', fontSize: '0.78rem', fontWeight: active ? 600 : 500,
        border: `1px solid ${active ? 'var(--primary)' : 'var(--border)'}`,
        backgroundColor: active ? 'rgba(22, 178, 147, 0.1)' : 'transparent',
        color: active ? 'var(--primary)' : 'var(--text-muted)',
      }}>
      {children}
    </button>
  );
}

export default function TaskPeopleFilter({ tasks, people, meId, personId, onPersonChange, mineOnly, onMineOnlyChange }) {
  const pool = filterAssignedTasks(tasks, { personId: null, mineOnly, meId });
  const countFor = (id) => pool.filter((t) => t.assignees.some((a) => a.user_id === id)).length;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem', marginBottom: '1.25rem' }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
        <Chip active={!personId} onClick={() => onPersonChange(null)}>Everyone ({pool.length})</Chip>
        {people.map((p) => (
          <Chip key={p.id} active={personId === p.id} onClick={() => onPersonChange(p.id)}>{p.name} ({countFor(p.id)})</Chip>
        ))}
      </div>
      <label style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.8rem', color: 'var(--text-muted)', cursor: 'pointer' }}>
        <input type="checkbox" checked={mineOnly} onChange={(e) => onMineOnlyChange(e.target.checked)} />
        Only tasks I assigned
      </label>
    </div>
  );
}
