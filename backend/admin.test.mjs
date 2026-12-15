import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { openStore } from './draw.mjs';

test('private administration requires exactly one request and rejects duplicate accounts', () => {
  const dir = mkdtempSync(join(tmpdir(), 'onca-admin-test-')); const path = join(dir,'private.sqlite');
  const run = (...args) => spawnSync(process.execPath, ['backend/admin.mjs', ...args], { env:{...process.env,DATABASE_PATH:path}, encoding:'utf8' });
  try {
    assert.equal(run('init').status,0);
    let listing = run('list'); assert.match(listing.stdout,/Paulo/); assert.match(listing.stdout,/Lucas/);
    assert.equal(run('approve','1').status,1);
    const db = openStore(path);
    db.prepare('INSERT INTO pending_accounts(google_sub,created) VALUES (?,?)').run('fake-sub',Date.now());
    assert.equal(run('approve','1').status,0);
    listing = run('list'); assert.doesNotMatch(listing.stdout,/fake-sub/);
    db.prepare('INSERT INTO pending_accounts(google_sub,created) VALUES (?,?)').run('fake-sub',Date.now());
    assert.equal(run('approve','2').status,1);
    db.prepare('INSERT INTO pending_accounts(google_sub,created) VALUES (?,?)').run('other-sub',Date.now());
    assert.equal(run('approve','2').status,1);
    assert.equal(run('clear-requests').status,0);
    assert.equal(db.prepare('SELECT count(*) AS n FROM pending_accounts').get().n,0);
    db.close();
  } finally { rmSync(dir,{recursive:true,force:true}); }
});
