import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('build integra formulario fechado e modulo com base do Pages', async () => {
  const html = await readFile('dist/index.html', 'utf8');
  assert.match(html, /<p\b[^>]*id="sorteio-status"[^>]*>[^<]*Sorteio fechado/);
  assert.match(html, /<form\b(?=[^>]*id="sorteio-form")(?=[^>]*data-envelopes="\/gincana-natal\/sorteio-envelopes\.json")(?=[^>]*\bhidden\b)[^>]*>/);
  for (const id of ['sorteio-nome', 'sorteio-codigo', 'sorteio-resultado']) assert.match(html, new RegExp(`<[^>]+id="${id}"`));
  assert.match(html, /<script\b(?=[^>]*type="module")(?=[^>]*src="\/gincana-natal\/sorteio\.js")[^>]*>/);
  assert.match(html, /Presente acima de R\$ 50,00/);
});
