/**
 * The mark is the product in one shape: a long list narrowing to a short one.
 * Three bars, each half the width of the one above, the last in the accent —
 * the one role left standing. It survives 16px because it is three rectangles.
 */
export function Logo({ size = 22 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      focusable="false"
      className="logo"
    >
      <rect x="2.5" y="4.4" width="19" height="3.4" rx="1.7" fill="currentColor" opacity=".26" />
      <rect x="2.5" y="10.3" width="12" height="3.4" rx="1.7" fill="currentColor" opacity=".55" />
      <rect x="2.5" y="16.2" width="6" height="3.4" rx="1.7" fill="var(--accent)" />
    </svg>
  );
}

export function Brand({ admin = false }: { admin?: boolean }) {
  return (
    <div className="brand">
      <Logo />
      <span className="brand-word">Shortlist</span>
      {admin && <span className="brand-tag">ADMIN</span>}
    </div>
  );
}
