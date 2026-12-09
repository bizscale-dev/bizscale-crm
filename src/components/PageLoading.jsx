// Shown at once while a page of a portal is being prepared on the server, so clicking a menu item
// responds immediately instead of leaving the old page on screen.
export default function PageLoading() {
  const bar = (w, h = '1rem') => ({ width: w, height: h, borderRadius: '0.5rem', backgroundColor: 'var(--border)', animation: 'pageLoadingPulse 1.2s ease-in-out infinite' });
  return (
    <div role="status" aria-label="Loading" style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      <style>{'@keyframes pageLoadingPulse { 0%, 100% { opacity: 0.35; } 50% { opacity: 0.9; } }'}</style>
      <div style={bar('14rem', '1.75rem')} />
      <div style={bar('60%')} />
      <div style={{ ...bar('100%', '7rem'), borderRadius: '0.75rem' }} />
      <div style={{ ...bar('100%', '7rem'), borderRadius: '0.75rem' }} />
    </div>
  );
}
