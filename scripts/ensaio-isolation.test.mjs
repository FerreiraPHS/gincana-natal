import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runRehearsal, isRehearsalCallback } from '../functions/_shared/ensaio.js';

test('rehearsal never uses production if binding is missing or not guarded', async () => {
  let calls=0;
  const handler=()=>{ calls++; throw Error('production handler must not run'); };
  const production={};
  const request=new Request('https://example.test/ensaio/');
  assert.equal((await runRehearsal({request,env:{DB:production}},handler)).status,503);
  assert.equal((await runRehearsal({request,env:{DB:production,ENSAIO_DB:production}},handler)).status,503);
  const unguarded={prepare(){return {first:async()=>{throw Error('no marker')}}}};
  assert.equal((await runRehearsal({request,env:{DB:production,ENSAIO_DB:unguarded}},handler)).status,503);
  assert.equal(calls,0);
});

test('callback cannot select rehearsal without its cookie and matching state', async () => {
  let queries=0;
  const db={withSession(){return {prepare(){queries++;return {bind(){return {first:async()=>null}}}}}}};
  assert.equal(await isRehearsalCallback({request:new Request('https://example.test/sorteio/callback?state=bad'),env:{ENSAIO_DB:db}}),false);
  assert.equal(queries,0);
  assert.equal(await isRehearsalCallback({request:new Request('https://example.test/sorteio/callback?state=bad',{headers:{cookie:'__Host-onca-ensaio=fake'}}),env:{ENSAIO_DB:db}}),false);
  assert.equal(queries,1);
});
