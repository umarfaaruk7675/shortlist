/**
 * Where an application is: Job matched, Form filled, Applied.
 *
 * Read from what the worker already records, so there is nothing extra to
 * keep in step and nothing streamed from its browser.
 */

export type StepState = 'done' | 'now' | 'hold' | 'fail' | 'todo';
export interface FlowStep { label: string; state: StepState }

export interface FlowInput {
  status: string;
  last_error?: string | null;
  submit_attempted_at?: string | null;
  preview_path?: string | null;
}

/** Written by the worker while a test run is on this application. */
export const FILLING_NOTE = 'Dry run: Filling the form';
const READY = /^Dry run: Ready\b/;

/** The worker is on it right now. */
export function isWorking(a: FlowInput): boolean {
  return a.status === 'running' || (a.status === 'queued' && a.last_error === FILLING_NOTE);
}

export function flowOf(a: FlowInput): FlowStep[] {
  const sentOrTried = a.status === 'submitted' || !!a.submit_attempted_at;
  const filled: StepState =
    sentOrTried || (a.status === 'queued' && READY.test(a.last_error ?? '')) ? 'done'
    : a.status === 'needs_human' ? 'hold'
    : a.status === 'failed' ? 'fail'
    : isWorking(a) ? 'now'
    : 'todo';
  const applied: StepState =
    a.status === 'submitted' ? 'done'
    : filled !== 'done' ? 'todo'
    : a.status === 'running' ? 'now'
    : a.status === 'needs_human' ? 'hold'
    : a.status === 'failed' ? 'fail'
    : 'todo';
  return [
    { label: 'Job matched', state: 'done' },
    { label: filled === 'now' ? 'Filling form' : filled === 'hold' ? 'Form waiting' : filled === 'fail' ? 'Form not filled' : 'Form filled', state: filled },
    { label: applied === 'now' ? 'Applying' : applied === 'hold' ? 'Check it was sent' : applied === 'fail' ? 'Not applied' : 'Applied', state: applied },
  ];
}

/** The worker's note in words for the user, or null when the steps already say it. */
export function flowNote(a: FlowInput): string | null {
  const e = a.last_error ?? '';
  if (!e || e === FILLING_NOTE) return null;
  if (READY.test(e)) return 'Test run: the form was filled. Nothing was sent.';
  return e.replace(/^Dry run: /, 'Test run: ').slice(0, 120);
}
