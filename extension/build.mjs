/** Bundle the extension and zip it into public/. Run with `npm run build:ext`. */
import { build } from 'esbuild';
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, readFileSync, rmSync, utimesSync, readdirSync } from 'node:fs';
import path from 'node:path';

const here = import.meta.dirname, out = path.join(here, 'dist'), dir = path.join(out, 'shortliz-extension'), zip = path.join(here, '..', 'public', 'shortliz-extension.zip');
const version = JSON.parse(readFileSync(path.join(here, 'manifest.json'), 'utf8')).version;
if (!readFileSync(path.join(here, '..', 'src', 'lib', 'extension.ts'), 'utf8').includes(`EXTENSION_VERSION = '${version}'`)) throw new Error('manifest.json and src/lib/extension.ts name different versions');
rmSync(out, { recursive: true, force: true });
mkdirSync(dir, { recursive: true });
await build({
  entryPoints: ['background', 'site', 'form'].map((n) => path.join(here, 'src', `${n}.ts`)),
  outdir: dir, bundle: true, format: 'iife', target: 'chrome111', minify: false, treeShaking: true, legalComments: 'none',
});
cpSync(path.join(here, 'manifest.json'), path.join(dir, 'manifest.json'));
cpSync(path.join(here, 'icons'), path.join(dir, 'icons'), { recursive: true });
// Fixed times, so the same source always makes the same file.
const t = new Date('2027-01-01T00:00:00Z');
for (const f of readdirSync(dir, { recursive: true })) utimesSync(path.join(dir, String(f)), t, t);
rmSync(zip, { force: true });
execFileSync('zip', ['-rqX', zip, 'shortliz-extension'], { cwd: out });
console.log(`built ${version}`);
