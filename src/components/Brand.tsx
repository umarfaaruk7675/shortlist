/**
 * The Shortliz mark: a Z drawn as the product works. The top stroke is the long
 * list of jobs, the diagonal is the filter, and the short bottom stroke ends in a
 * tick: the roles that fit, applied to. White on the accent badge so it holds up
 * at 16px as a favicon and on dark or light surfaces.
 */
export const BRAND = 'Shortliz';
export const DOMAIN = 'shortlizai.com';
/** Where people write about their data. Set NEXT_PUBLIC_CONTACT_EMAIL once a mailbox exists. */
export const CONTACT_EMAIL = process.env.NEXT_PUBLIC_CONTACT_EMAIL || `support@${DOMAIN}`;

export function Logo({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" focusable="false">
      <rect width="24" height="24" rx="7" fill="var(--accent)" />
      <path
        d="M6.6 6.2h10.4L7.4 15.8h3.7l2.1 2.1 4.3-4.6"
        stroke="#fff"
        strokeWidth="2.3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function Wordmark() {
  return (
    <span className="wordmark">
      Shortliz<span className="wordmark-ai">AI</span>
    </span>
  );
}

export function Brand() {
  return (
    <span className="brandlink">
      <Logo />
      <Wordmark />
    </span>
  );
}
