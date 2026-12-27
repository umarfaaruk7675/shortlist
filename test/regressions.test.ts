import assert from 'node:assert/strict';
import { inventoryResume } from '../src/lib/match/keywords';
import { listJobsSafe } from '../src/lib/ats/connectors';
import { saveDefaultResume } from '../src/lib/resume/save';

async function main() {
  // A skill whose first hit sits inside a longer one must still be found.
  const inv = inventoryResume('Skills: JavaScript and Java, Selenium WebDriver');
  assert.ok(inv.has('java'), `java missing from ${[...inv.keys()].join(', ')}`);
  assert.ok(inv.has('javascript'));
  assert.ok(!inventoryResume('Skills: JavaScript only').has('java'));

  // Adzuna credentials must never reach an error message.
  process.env.ADZUNA_APP_ID = 'secretid'; process.env.ADZUNA_APP_KEY = 'secretkey';
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async () => new Response('', { status: 404 })) as typeof fetch;
  const r = await listJobsSafe('adzuna', 'in/it-jobs');
  globalThis.fetch = realFetch;
  assert.ok(r.error, 'expected an error');
  assert.ok(!/secretid|secretkey/.test(r.error!), `leaked: ${r.error}`);

  // New text drops the old builder draft and file; same text keeps both.
  const run = async (text: string) => {
    let patch: Record<string, unknown> = {};
    const sb = { from: () => {
      const q: Record<string, unknown> = {};
      q.select = () => q; q.eq = () => q;
      q.maybeSingle = async () => ({ data: { id: '1', parsed_text: 'old', parsed: { builder: { a: 1 } } }, error: null });
      q.update = (p: Record<string, unknown>) => { patch = p; return { eq: async () => ({ error: null }) }; };
      return q;
    } };
    await saveDefaultResume(sb as never, 'u', { parsed_text: text, parsed: { skills: [] } });
    return patch;
  };
  assert.deepEqual(await run('old'), { parsed: { builder: { a: 1 }, skills: [] } });
  assert.deepEqual(await run('new'), { parsed_text: 'new', parsed: { skills: [] }, storage_path: 'inline:u' });
  console.log('regressions ok');
}
main().catch((e) => { console.error(e); process.exit(1); });
