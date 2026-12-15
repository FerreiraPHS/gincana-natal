import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('build permanece fechado sem link de login configurado', async () => {
  const html = await readFile('dist/index.html', 'utf8');
  if (process.env.PUBLIC_SORTEIO_URL) assert.match(html, /Consultar com Google/);
  else { assert.match(html, /<p\b[^>]*id="sorteio-status"[^>]*>[^<]*Sorteio fechado/); assert.doesNotMatch(html, /Consultar com Google/); }
  assert.doesNotMatch(html, /id="sorteio-form"/);
  assert.match(html, /Presente acima de R\$ 50,00/);
});
