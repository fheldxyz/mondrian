import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const html = readFileSync('dist/index.html', 'utf8');
const scripts = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)];
if (scripts.length !== 1 || !scripts[0][1].trim()) {
  throw new Error('Expected one inline script in dist/index.html');
}

// Preserve line numbers so diagnostics point back to the HTML source.
const padding = html.slice(0, scripts[0].index).replace(/[^\n]/g, '');
mkdirSync('.checks', { recursive: true });
writeFileSync('.checks/app.js', padding + scripts[0][1]);
