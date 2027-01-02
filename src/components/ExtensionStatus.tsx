'use client';

import { useEffect, useState } from 'react';
import { EXTENSION_VERSION } from '@/lib/extension';

/** Whether the extension is in this browser, asked every time the page is looked at. */
export function ExtensionStatus() {
  const [version, setVersion] = useState<string | null>(null);
  useEffect(() => {
    const on = (e: MessageEvent) => {
      if (e.source === window && e.origin === location.origin && e.data?.source === 'shortliz-extension' && e.data.type === 'pong') setVersion(String(e.data.version));
    };
    const ping = () => window.postMessage({ source: 'shortliz', type: 'ping' }, location.origin);
    window.addEventListener('message', on);
    window.addEventListener('focus', ping);
    ping();
    return () => { window.removeEventListener('message', on); window.removeEventListener('focus', ping); };
  }, []);
  if (!version) return <p className="hint">Not installed in this browser yet.</p>;
  return version === EXTENSION_VERSION
    ? <p className="hint" role="status"><b>Installed and up to date.</b></p>
    : <p className="hint" role="status"><b>You have an old version.</b> Download it again and replace the folder, then press the reload arrow on its card.</p>;
}
