import { flowOf, type FlowInput, type StepState } from '@/lib/flow';

const SAY: Record<StepState, string> = { done: 'done', now: 'in progress', hold: 'waiting for you', fail: 'failed', todo: 'not yet' };

/** Job matched, Form filled, Applied. Skipped applications have no steps. */
export function FlowSteps({ app }: { app: FlowInput }) {
  if (app.status === 'abandoned') return null;
  return (
    <ol className="flow">
      {flowOf(app).map((s) => (
        <li key={s.label} className={`flow-${s.state}`} aria-current={s.state === 'now' ? 'step' : undefined}>
          {s.label}<span className="sr-only"> ({SAY[s.state]})</span>
        </li>
      ))}
    </ol>
  );
}
