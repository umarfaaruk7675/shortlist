import type { ReactNode } from 'react';
import { ChevronRight } from 'lucide-react';

/**
 * One category of a long page, closed until tapped. Categories sharing a
 * `group` open one at a time. Built on <details>, so it works from the
 * keyboard, in find-in-page and before scripts load.
 */
export function Category({ id, title, note, done, group, defaultOpen = false, children }: {
  id?: string; title: string; note?: ReactNode; done?: boolean; group?: string; defaultOpen?: boolean; children: ReactNode;
}) {
  return (
    <details className="cat" id={id} name={group} open={defaultOpen}>
      <summary>
        <ChevronRight aria-hidden="true" />
        <b>{title}</b>
        {note && <span className={done ? 'ok' : undefined}>{note}</span>}
      </summary>
      <div className="cat-body">{children}</div>
    </details>
  );
}
