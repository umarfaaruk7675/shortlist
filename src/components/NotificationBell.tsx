'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Bell } from 'lucide-react';
import { SkillDialog } from '@/components/SkillCheck';
import type { Note } from '@/lib/notifications';

function ago(iso: string) {
  const m = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 60_000));
  if (m < 1) return 'now';
  if (m < 60) return `${m} min ago`;
  if (m < 1440) return `${Math.floor(m / 60)} h ago`;
  const d = Math.floor(m / 1440);
  return d === 1 ? 'yesterday' : d < 7 ? `${d} days ago` : new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}

const mark = (body: object) => fetch('/api/notifications', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null);

function NoteText({ n }: { n: Note }) {
  return (
    <>
      <b>{n.title}{!n.read_at && <span className="sr-only"> (unread)</span>}</b>
      {n.body && <span>{n.body}</span>}
      <time dateTime={n.created_at} suppressHydrationWarning>{ago(n.created_at)}</time>
    </>
  );
}

/** The bell in the header: a count of unread notes, and the list. */
export function NotificationBell({ initial, ownPdf }: { initial: Note[]; ownPdf: boolean }) {
  const [notes, setNotes] = useState(initial);
  const [open, setOpen] = useState(false);
  /** The weekly skills question that is open on screen. */
  const [asking, setAsking] = useState<string | null>(null);
  const [toast, setToast] = useState('');
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const unread = notes.filter((n) => !n.read_at).length;

  const load = useCallback(async () => {
    if (document.hidden) return;
    const res = await fetch('/api/notifications').catch(() => null);
    if (res?.ok) setNotes((await res.json() as { notes: Note[] }).notes);
  }, []);

  useEffect(() => {
    const soon = () => void load();
    const t = setInterval(soon, 60_000);
    window.addEventListener('focus', soon);
    return () => { clearInterval(t); window.removeEventListener('focus', soon); };
  }, [load]);

  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); button.current?.focus(); } };
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('pointerdown', away); document.removeEventListener('keydown', esc); };
  }, [open]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(''), 5_000);
    return () => clearTimeout(t);
  }, [toast]);

  function read(id?: string) {
    const now = new Date().toISOString();
    setNotes((ns) => ns.map((n) => (n.read_at || (id && n.id !== id) ? n : { ...n, read_at: now })));
    void mark(id ? { id } : {});
  }

  return (
    <div className="bell" ref={box}>
      <button
        ref={button} type="button" className="theme-toggle" aria-expanded={open} aria-controls="notes"
        aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'}
        onClick={() => { setOpen((v) => !v); if (!open) void load(); }}
      >
        <Bell />{unread > 0 && <i aria-hidden="true">{unread > 9 ? '9+' : unread}</i>}
      </button>
      {open && (
        <section className="notes" id="notes" aria-label="Notifications">
          <header><b>Notifications</b>{unread > 0 && <button type="button" className="link" onClick={() => read()}>Mark all read</button>}</header>
          {notes.length === 0 ? <p className="notes-none">Nothing yet. Updates on your applications and new jobs show up here.</p> : (
            <ul>
              {notes.map((n) => (
                <li key={n.id}>
                  {n.kind === 'skills' ? (
                    // Stays unread until it is answered.
                    <button type="button" className={n.read_at ? 'note' : 'note new'} onClick={() => { setOpen(false); setAsking(n.id); }}><NoteText n={n} /></button>
                  ) : (
                    <Link href={n.href ?? '/dashboard'} className={n.read_at ? 'note' : 'note new'} onClick={() => { setOpen(false); if (!n.read_at) read(n.id); }}><NoteText n={n} /></Link>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
      {asking && (
        <SkillDialog
          ownPdf={ownPdf}
          onClose={() => { setAsking(null); button.current?.focus(); }}
          onAnswered={(text) => { read(asking); setAsking(null); if (text) setToast(text); button.current?.focus(); }}
        />
      )}
      <p className={toast ? 'toast on' : 'toast'} role="status">{toast}</p>
    </div>
  );
}
