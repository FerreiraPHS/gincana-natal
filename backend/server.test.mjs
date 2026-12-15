import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createHash, randomBytes } from 'node:crypto';
import { generateKeyPair, exportJWK, SignJWT } from 'jose';
import * as oidc from 'openid-client';
import { openStore, addParticipant, bindVerifiedSubject, openDraw } from './draw.mjs';
import { createApp } from './server.mjs';

const listen = server => new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(`http://127.0.0.1:${server.address().port}`)));
const close = server => new Promise(resolve => server.close(resolve));
const cookie = response => response.headers.get('set-cookie').split(';')[0];

test('OIDC with local fake provider: PKCE, state, nonce, sessions and private results', async () => {
  const keys = await generateKeyPair('RS256'); const jwk = await exportJWK(keys.publicKey); jwk.kid = 'test'; jwk.alg = 'RS256';
  const codes = new Map(); let issuer; let subject = 'fake-alice'; let fault = '';
  const provider = http.createServer(async (req, res) => {
    const url = new URL(req.url, issuer); const json = value => { res.setHeader('Content-Type','application/json'); res.end(JSON.stringify(value)); };
    if (url.pathname === '/.well-known/openid-configuration') return json({ issuer, authorization_endpoint:`${issuer}/authorize`, token_endpoint:`${issuer}/token`, jwks_uri:`${issuer}/keys`, response_types_supported:['code'], subject_types_supported:['public'], id_token_signing_alg_values_supported:['RS256'], token_endpoint_auth_methods_supported:['client_secret_basic'] });
    if (url.pathname === '/keys') return json({ keys:[jwk] });
    if (url.pathname === '/authorize') {
      assert.equal(url.searchParams.get('scope'), 'openid'); assert.equal(url.searchParams.get('code_challenge_method'), 'S256');
      const code = randomBytes(16).toString('hex'); codes.set(code, { nonce:url.searchParams.get('nonce'), challenge:url.searchParams.get('code_challenge'), sub:subject, fault });
      const redirect = new URL(url.searchParams.get('redirect_uri')); redirect.searchParams.set('code',code); redirect.searchParams.set('state',url.searchParams.get('state'));
      res.writeHead(302, { Location:redirect.href }); return res.end();
    }
    if (url.pathname === '/token') {
      let body=''; for await (const part of req) body+=part; const form=new URLSearchParams(body); const record=codes.get(form.get('code')); codes.delete(form.get('code'));
      if (!record || createHash('sha256').update(form.get('code_verifier') || '').digest('base64url') !== record.challenge) { res.writeHead(400); return json({error:'invalid_grant'}); }
      const signingKey = record.fault === 'signature' ? (await generateKeyPair('RS256')).privateKey : keys.privateKey;
      const token = await new SignJWT({ nonce:record.fault === 'nonce' ? 'wrong' : record.nonce }).setProtectedHeader({alg:'RS256',kid:'test'}).setIssuer(record.fault === 'issuer' ? 'https://wrong.invalid' : issuer).setAudience(record.fault === 'audience' ? 'wrong-client' : 'test-client').setSubject(record.sub).setIssuedAt().setExpirationTime(record.fault === 'expired' ? '1 second ago' : '5m').sign(signingKey);
      return json({ access_token:'fake-token', token_type:'Bearer', id_token:token });
    }
    res.writeHead(404); res.end();
  });
  issuer = await listen(provider);
  const config = await oidc.discovery(new URL(issuer), 'test-client', 'test-secret', undefined, { execute:[oidc.allowInsecureRequests, oidc.enableNonRepudiationChecks] });
  const db = openStore(':memory:'); addParticipant(db,'Alice'); addParticipant(db,'Bob'); bindVerifiedSubject(db,1,'fake-alice'); bindVerifiedSubject(db,2,'fake-bob');
  const app = createApp({db,config,baseUrl:'http://127.0.0.1',secure:false}); const base = await listen(app);
  // createApp's callback must match the server origin.
  await close(app);
  const service = createApp({db,config,baseUrl:base,secure:false}); await new Promise(resolve => service.listen(Number(new URL(base).port),'127.0.0.1',resolve));
  async function flow(tamperState = false) {
    const start = await fetch(`${base}/login`, {redirect:'manual'}); const temporary = cookie(start);
    const auth = await fetch(start.headers.get('location'), {redirect:'manual'}); const callback = new URL(auth.headers.get('location'));
    if (tamperState) callback.searchParams.set('state','wrong');
    return fetch(callback, {redirect:'manual',headers:{cookie:temporary}});
  }
  try {
    assert.equal((await flow(true)).status,400);
    for (fault of ['nonce','issuer','audience','expired','signature']) assert.equal((await flow()).status,400, fault);
    fault='';
    const closed = await flow(); let closedPage = await (await fetch(base,{headers:{cookie:cookie(closed)}})).text(); assert.match(closedPage,/sorteio ainda está fechado/i);
    subject='fake-intruder'; const waiting=await flow(); const waitingCookie=cookie(waiting);
    const waitingPage=await (await fetch(base,{headers:{cookie:waitingCookie}})).text(); const csrf=waitingPage.match(/name="csrf" value="([^"]+)"/)[1];
    for (let i=0;i<2;i++) assert.equal((await fetch(`${base}/request`,{method:'POST',headers:{cookie:waitingCookie,origin:base,'content-type':'application/x-www-form-urlencoded'},body:`csrf=${csrf}`})).status,200);
    assert.equal(db.prepare('SELECT count(*) AS n FROM pending_accounts').get().n,1);
    openDraw(db); assert.equal(db.prepare('SELECT count(*) AS n FROM pending_accounts').get().n,0); subject='fake-alice';
    const alice = await flow(); assert.equal(alice.status,303);
    const aliceCookie = cookie(alice); let response=await fetch(base,{headers:{cookie:aliceCookie}}); let html=await response.text();
    assert.match(html,/Bob/); assert.doesNotMatch(html,/fake-alice|fake-token/); assert.equal(response.headers.get('cache-control'),'no-store');
    subject='fake-bob'; const bob=await flow(); response=await fetch(base,{headers:{cookie:cookie(bob)}}); html=await response.text(); assert.match(html,/Alice/); assert.doesNotMatch(html,/Bob<\/p>/);
    subject='fake-intruder'; const intruder=await flow(); response=await fetch(base,{headers:{cookie:cookie(intruder)}}); html=await response.text(); assert.match(html,/ainda não foi aprovada/); assert.doesNotMatch(html,/Você tirou/);
    assert.equal((await fetch(`${base}/request`,{method:'POST',headers:{cookie:cookie(intruder),origin:'http://attacker.invalid'},body:'csrf=x'})).status,403);
  } finally { await close(service); await close(provider); db.close(); }
});
