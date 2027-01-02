/**
 * Holds one application per tab it opened, in memory only, and passes on that
 * the employer confirmed it. Knows no password and no Shortliz session.
 */
import { isFormHost, jobKey, type FormPacket } from '../../src/lib/extension';
import type { Sent, ToBackground } from './types';

interface Held { packet: FormPacket; siteTab?: number }
const SITE = 'https://shortlist-snowy.vercel.app';
const WEEK = 7 * 864e5;
const key = (tab: number) => `tab-${tab}`;

const pending = async (): Promise<Sent[]> => {
  const { sent } = await chrome.storage.local.get('sent');
  return ((sent ?? []) as Sent[]).filter((s) => Date.now() - s.at < WEEK);
};

const release = async (tab: number) => { await chrome.storage.session.remove(key(tab)); await chrome.storage.session.set({ done: tab }); };
const note = (held: Held, type: 'skip' | 'closed') =>
  held.siteTab === undefined ? undefined : chrome.tabs.sendMessage(held.siteTab, { type, applicationId: held.packet.applicationId }).catch(() => {});

async function handle(msg: ToBackground, sender: chrome.runtime.MessageSender): Promise<unknown> {
  const tab = sender.tab?.id;
  if (tab === undefined || sender.frameId !== 0) return null;
  const fromSite = sender.origin === SITE;
  const fromForm = isFormHost(sender.url ?? '');

  if (fromSite && msg.type === 'open') {
    const { packet } = msg;
    if (!isFormHost(packet.url) || !jobKey(packet.url)) return { error: 'That form cannot be filled.' };
    // Stored before the page loads, so the form always finds it.
    // In a row, the next form takes over the tab of the one just finished.
    const last = packet.chain && packet.chain.n > 1 ? (await chrome.storage.session.get('done')).done as number | undefined : undefined;
    const reuse = last === undefined ? null : await chrome.tabs.get(last).catch(() => null);
    const to = reuse?.id ?? (await chrome.tabs.create({ url: 'about:blank', active: true, openerTabId: tab })).id!;
    await chrome.storage.session.set({ [key(to)]: { packet, siteTab: tab } satisfies Held });
    await chrome.storage.session.remove('done');
    await chrome.tabs.update(to, { url: packet.url, active: true });
    return { ok: true };
  }
  if (fromSite && msg.type === 'pending') return pending();
  if (fromSite && msg.type === 'saved') {
    await chrome.storage.local.set({ sent: (await pending()).filter((s) => s.applicationId !== msg.applicationId) });
    return { ok: true };
  }

  if (fromForm) {
    const held = (await chrome.storage.session.get(key(tab)))[key(tab)] as Held | undefined;
    if (!held || jobKey(sender.url ?? '') !== jobKey(held.packet.url)) return null;
    if (msg.type === 'packet') return held.packet;
    if (msg.type === 'skip') {
      await release(tab);
      await note(held, 'skip');
      return { ok: true };
    }
    if (msg.type === 'sent') {
      const id = held.packet.applicationId;
      await chrome.storage.local.set({ sent: [...(await pending()).filter((s) => s.applicationId !== id), { applicationId: id, ref: msg.ref, at: Date.now() }] });
      await release(tab);
      // The open Shortliz page saves it now; otherwise the next one to open does.
      if (held.siteTab !== undefined) await chrome.tabs.sendMessage(held.siteTab, { type: 'flush' }).catch(() => {});
      return { ok: true };
    }
  }
  return null;
}

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  handle(msg as ToBackground, sender).then(reply, () => reply({ error: 'Something went wrong. Try again.' }));
  return true;
});
// Closed before it was sent: the page that opened it can carry on.
chrome.tabs.onRemoved.addListener((tab) => void (async () => {
  const held = (await chrome.storage.session.get(key(tab)))[key(tab)] as Held | undefined;
  await chrome.storage.session.remove(key(tab));
  if (held) await note(held, 'closed');
})());
