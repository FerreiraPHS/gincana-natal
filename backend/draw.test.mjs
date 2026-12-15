import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Worker } from 'node:worker_threads';
import { openStore, addParticipant, bindVerifiedSubject, openDraw, resultForSubject } from './draw.mjs';

test('closed, verified identities, immutable assignments and private lookup', () => {
  const db = openStore(':memory:');
  addParticipant(db, 'Paulo'); addParticipant(db, 'Lucas'); addParticipant(db, 'Ana');
  bindVerifiedSubject(db, 1, 'fake-sub-1'); bindVerifiedSubject(db, 2, 'fake-sub-2');
  assert.throws(() => bindVerifiedSubject(db, 3, 'fake-sub-1'));
  assert.throws(() => openDraw(db));
  assert.equal(resultForSubject(db, 'fake-sub-1'), null);
  bindVerifiedSubject(db, 3, 'fake-sub-3');
  assert.equal(openDraw(db), true);
  const results = [1, 2, 3].map(i => resultForSubject(db, `fake-sub-${i}`));
  assert.equal(new Set(results).size, 3);
  assert.ok(results.every((name, i) => name !== ['Paulo', 'Lucas', 'Ana'][i]));
  assert.equal(resultForSubject(db, 'wrong-account'), null);
  assert.equal(resultForSubject(db, 'fake-sub-2'), results[1]);
  assert.equal(openDraw(db), false);
  assert.throws(() => addParticipant(db, 'Outro'));
  assert.throws(() => db.exec('DELETE FROM assignments'));
  db.close();
});

test('concurrent openings persist one draw across connections', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'onca-test-')); const file = join(dir, 'test.sqlite');
  try {
    const db = openStore(file);
    for (let i = 1; i <= 5; i++) { addParticipant(db, `Pessoa ${i}`); bindVerifiedSubject(db, i, `fake-${i}`); }
    db.close();
    const run = () => new Promise((resolve, reject) => {
      const worker = new Worker(new URL('./draw.worker.mjs', import.meta.url), { workerData: file });
      worker.once('message', resolve); worker.once('error', reject);
    });
    const opened = await Promise.all([run(), run(), run(), run()]);
    assert.equal(opened.filter(Boolean).length, 1);
    const a = openStore(file); const first = resultForSubject(a, 'fake-1'); a.close();
    const b = openStore(file); assert.equal(resultForSubject(b, 'fake-1'), first); b.close();
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
