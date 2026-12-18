export function Brand({ admin = false }: { admin?: boolean }) {
  return (
    <div className="brand">
      <span className="mark">S</span> Shortlist
      {admin && (
        <span style={{ fontSize: 10, color: 'var(--faint)', fontWeight: 600, letterSpacing: '.06em' }}>
          ADMIN
        </span>
      )}
    </div>
  );
}
