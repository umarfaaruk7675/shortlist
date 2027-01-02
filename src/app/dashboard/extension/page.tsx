import type { Metadata } from 'next';
import Link from 'next/link';
import { ExtensionStatus } from '@/components/ExtensionStatus';
import { EXTENSION_FILE } from '@/lib/extension';

export const metadata: Metadata = { title: 'Browser extension' };

const STEPS = [
  'Download the file and unzip it. Keep the folder: Chrome reads it from there.',
  'In Chrome, open chrome://extensions and turn on Developer mode, at the top right.',
  'Press Load unpacked and choose the shortliz-extension folder.',
  'Reload Shortliz. Press Apply to all in your Tracker, or Fill it in for me on any job.',
];

export default function ExtensionPage() {
  return (
    <>
      <header className="v2-head"><h1>Browser extension</h1></header>
      <div className="ext">
        <p>Some employers check that a person is applying, with a puzzle or a code sent by email. Only you can pass that. The extension opens the form in your own Chrome with your details and resume filled in. You check it, pass the check and press Submit.</p>
        <ExtensionStatus />
        <p><a className="btn btn-primary" href={EXTENSION_FILE} download>Download the extension</a></p>
        <h2>Install it, once</h2>
        <ol>{STEPS.map((s) => <li key={s}>{s}</li>)}</ol>
        <p className="hint">It works in Chrome, Edge and Brave on a computer, not on a phone.</p>
        <h2>What it can see</h2>
        <p>It runs on Shortliz and on Greenhouse, Lever and Ashby forms only. It fills a form only when you opened it from Shortliz, and it never presses Submit.</p>
        <p><Link className="link" href="/dashboard/applications">Back to Tracker</Link></p>
      </div>
    </>
  );
}
