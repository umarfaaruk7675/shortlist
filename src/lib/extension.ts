/** Shared by the site and the browser extension (extension/). */

/** Raise this with every change to the extension: an older one is asked to update. */
export const EXTENSION_VERSION = '1.1.0';
export const EXTENSION_FILE = '/shortliz-extension.zip';

/** Why an application waits while the user has its form open. The database skips notes with this text. */
export const IN_BROWSER = 'You are finishing this one in your own browser.';

const HOSTS = /(^|\.)(greenhouse\.io|lever\.co|ashbyhq\.com)$/;

/** An https address on one of the form hosts the extension works on. */
export function isFormHost(url: string): boolean {
  try { const u = new URL(url); return u.protocol === 'https:' && HOSTS.test(u.hostname); } catch { return false; }
}

/**
 * The job's own id in a form address. The extension fills a page only when its
 * address holds the same id, so browsing on to another job fills nothing.
 */
export function jobKey(url: string): string | null {
  try {
    const u = new URL(url);
    const token = u.searchParams.get('token') ?? u.searchParams.get('gh_jid');
    if (token && /^\d{4,}$/.test(token)) return token;
    return /[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/i.exec(u.pathname)?.[0].toLowerCase() ?? /\/jobs\/(\d{4,})/.exec(u.pathname)?.[1] ?? null;
  } catch { return null; }
}

/** Everything the extension needs to fill one form. Only ever the signed-in user's own data. */
export interface FormPacket {
  applicationId: string;
  url: string;
  title: string;
  company: string;
  applicant: import('../../worker/answers').Applicant;
  resume: { name: string; base64: string };
  /** Set when several are applied to in a row: which one this is. */
  chain?: { n: number; total: number };
}
