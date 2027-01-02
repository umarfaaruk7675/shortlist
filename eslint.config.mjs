import nextVitals from 'eslint-config-next/core-web-vitals';
import nextTs from 'eslint-config-next/typescript';

const config = [
  ...nextVitals,
  ...nextTs,
  { ignores: ['.next/**', 'node_modules/**', 'worker-output/**', 'extension/dist/**', 'next-env.d.ts', 'public/pdf.worker.min.mjs'] },
];

export default config;
