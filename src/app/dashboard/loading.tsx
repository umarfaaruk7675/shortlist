/**
 * Shown the moment a dashboard link is clicked, while the server gets the
 * page ready, so a click always answers at once instead of seeming stuck.
 * Next also prefetches this shell, so moving between tabs feels instant.
 */
export default function Loading() {
  return (
    <div aria-busy="true" aria-label="Loading">
      <div className="skel skel-title" />
      <div className="skel skel-sub" />
      {Array.from({ length: 6 }, (_, i) => (
        <div className="skel-row" key={i}>
          <span className="skel skel-dot" />
          <div>
            <div className="skel skel-line" style={{ width: '45%', height: 14 }} />
            <div className="skel skel-line" style={{ width: '65%' }} />
          </div>
        </div>
      ))}
    </div>
  );
}
