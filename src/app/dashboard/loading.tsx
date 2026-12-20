/**
 * Shown the moment a dashboard link is clicked, while the server gets the
 * page ready, so a click always answers at once instead of seeming stuck.
 * Next also prefetches this shell, so moving between tabs feels instant.
 */
export default function Loading() {
  return (
    <div className="skel-page" aria-busy="true" aria-label="Loading">
      <div className="skel skel-title" />
      <div className="skel skel-sub" />
      <div className="skel-grid">
        {Array.from({ length: 6 }, (_, i) => (
          <div className="skel-card" key={i}>
            <div className="skel-row"><div className="skel skel-dot" /><div className="skel skel-line" style={{ width: '45%' }} /></div>
            <div className="skel skel-line" style={{ width: '80%', height: 14 }} />
            <div className="skel skel-line" style={{ width: '60%' }} />
            <div className="skel skel-line" style={{ width: '35%' }} />
          </div>
        ))}
      </div>
    </div>
  );
}
