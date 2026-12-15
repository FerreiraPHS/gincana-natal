import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('build permanece fechado sem link de login configurado', async () => {
  const html = await readFile('dist/index.html', 'utf8');
  const cloudflare = process.env.BUILD_TARGET === 'cloudflare';
  if (cloudflare || process.env.PUBLIC_SORTEIO_URL) assert.match(html, /Fazer minha inscri/);
  else { assert.match(html, /<p\b[^>]*id="sorteio-status"[^>]*>[^<]*Sorteio fechado/); assert.doesNotMatch(html, /Fazer minha inscri/); }
  if (cloudflare) assert.match(html, /href="\/sorteio\/convite">Fazer minha inscri/);
  assert.match(html, /<img[^>]*src="[^"]*amigo-da-onca\.webp\?v=2"/);
  assert.doesNotMatch(html, /id="sorteio-form"/);
  assert.match(html, /Presente acima de R\$ 50,00/);
});
