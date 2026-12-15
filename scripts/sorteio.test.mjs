import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { abrirEnvelope } from '../public/sorteio.js';

test('sorteio fictício completo e validações', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'onca-teste-'));
  try {
    const names = ['Pessoa Alfa', 'Pessoa Beta', 'Pessoa Gama', 'Pessoa Delta'];
    const input = path.join(dir, 'nomes.json');
    await writeFile(input, JSON.stringify(names));
    const out = path.join(dir, 'saida');
    execFileSync(process.execPath, ['scripts/sorteio.mjs', out, input]);
    const raw = await readFile(path.join(out, 'envelopes-publicos.json'), 'utf8');
    const envelopes = JSON.parse(raw).envelopes;
    const codes = JSON.parse(await readFile(path.join(out, 'distribuicao-PRIVADA.json'), 'utf8'));
    assert.equal(new Set(codes.map(c => c.codigo)).size, names.length);
    const results = await Promise.all(codes.map((c, i) => abrirEnvelope(c.nome, c.codigo, envelopes[i])));
    assert.equal(new Set(results).size, names.length);
    assert.deepEqual([...results].sort(), [...names].sort());
    results.forEach((r, i) => assert.notEqual(r, names[i]));
    await assert.rejects(abrirEnvelope(names[0], 'inválido', envelopes[0]));
    await assert.rejects(abrirEnvelope(names[0], codes[1].codigo, envelopes[0]));
    await assert.rejects(abrirEnvelope(names[0], codes[0].codigo, envelopes[1]));
    codes.forEach(c => assert.ok(!raw.includes(c.codigo)));
    results.forEach((r, i) => assert.ok(!raw.includes(JSON.stringify({ de: names[i], para: r }))));
    assert.throws(() => execFileSync(process.execPath, ['scripts/sorteio.mjs', out, input], { stdio: 'ignore' }));
    await writeFile(input, JSON.stringify(['Nome', ' nome ']));
    assert.throws(() => execFileSync(process.execPath, ['scripts/sorteio.mjs', path.join(dir, 'duplicado'), input], { stdio: 'ignore' }));
  } finally { await rm(dir, { recursive: true, force: true }); }
});
