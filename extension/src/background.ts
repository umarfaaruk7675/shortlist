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

async function handle(msg: ToBackground, sender: chrome.runtime.MessageSender): Promise<unknown> {
  const tab = sender.tab?.id;
  if (tab === undefined || sender.frameId !== 0) return null;
  const fromSite = sender.origin === SITE;
  const fromForm = isFormHost(sender.url ?? '');

  if (fromSite && msg.type === 'open') {
    const { packet } = msg;
    if (!isFormHost(packet.url) || !jobKey(packet.url)) return { error: 'That form cannot be filled.' };
    // Stored before the page loads, so the form always finds it.
    const opened = await chrome.tabs.create({ url: 'about:blank', active: true, openerTabId: tab });
    await chrome.storage.session.set({ [key(opened.id!)]: { packet, siteTab: tab } satisfies Held });
    await chrome.tabs.update(opened.id!, { url: packet.url });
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
    if (msg.type === 'sent') {
      const id = held.packet.applicationId;
      await chrome.storage.local.set({ sent: [...(await pending()).filter((s) => s.applicationId !== id), { applicationId: id, ref: msg.ref, at: Date.now() }] });
      await chrome.storage.session.remove(key(tab));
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
chrome.tabs.onRemoved.addListener((tab) => { void chrome.storage.session.remove(key(tab)); });
