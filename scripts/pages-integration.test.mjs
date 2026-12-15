import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, writeFile, rm, symlink } from 'node:fs/promises';
import { spawn, spawnSync } from 'node:child_process';
import { createServer } from 'node:http';
import { createHash, randomBytes } from 'node:crypto';
import { generateKeyPair, exportJWK, SignJWT } from 'jose';
import path from 'node:path';
import os from 'node:os';

test('Pages Functions and D1 with a local OIDC provider', {timeout:90000}, async () => {
  const root=process.cwd();
  const dir=await mkdtemp(path.join(os.tmpdir(),'onca-pages-test-')); await symlink(path.join(root,'node_modules'),path.join(dir,'node_modules'),'junction'); const port=19080+Math.floor(Math.random()*1000); const origin=`http://127.0.0.1:${port}`;
  const keys=await generateKeyPair('RS256'); const jwk=await exportJWK(keys.publicKey); Object.assign(jwk,{kid:'test',alg:'RS256'});
  let issuer; let subject='fake-alice'; const codes=new Map();
  const provider=createServer(async(req,res)=>{
    const u=new URL(req.url,issuer); const json=x=>{res.setHeader('Content-Type','application/json');res.end(JSON.stringify(x));};
    if(u.pathname==='/.well-known/openid-configuration') return json({issuer,authorization_endpoint:`${issuer}/authorize`,token_endpoint:`${issuer}/token`,jwks_uri:`${issuer}/keys`,response_types_supported:['code'],subject_types_supported:['public'],id_token_signing_alg_values_supported:['RS256'],token_endpoint_auth_methods_supported:['client_secret_basic']});
    if(u.pathname==='/keys') return json({keys:[jwk]});
    if(u.pathname==='/authorize'){assert.equal(u.searchParams.get('scope'),'openid profile');const code=randomBytes(16).toString('hex');codes.set(code,{nonce:u.searchParams.get('nonce'),challenge:u.searchParams.get('code_challenge'),sub:subject});const callback=new URL(u.searchParams.get('redirect_uri'));callback.searchParams.set('code',code);callback.searchParams.set('state',u.searchParams.get('state'));res.writeHead(302,{Location:callback.href});return res.end();}
    if(u.pathname==='/token'){let body='';for await(const chunk of req)body+=chunk;const p=new URLSearchParams(body);const record=codes.get(p.get('code'));codes.delete(p.get('code'));if(!record || createHash('sha256').update(p.get('code_verifier')||'').digest('base64url')!==record.challenge){res.writeHead(400);return json({error:'invalid_grant'});}const id=await new SignJWT({nonce:record.nonce}).setProtectedHeader({alg:'RS256',kid:'test'}).setIssuer(issuer).setAudience('test-client').setSubject(record.sub).setIssuedAt().setExpirationTime('5m').sign(keys.privateKey);return json({access_token:'fake',token_type:'Bearer',id_token:id});}
    res.writeHead(404);res.end();
  });
  await new Promise(resolve=>provider.listen(0,'127.0.0.1',resolve));issuer=`http://127.0.0.1:${provider.address().port}`;
  await mkdir(path.join(dir,'functions','sorteio'),{recursive:true});await mkdir(path.join(dir,'dist'));await mkdir(path.join(dir,'migrations'));
  let source=await readFile('functions/sorteio/[[path]].js','utf8');
  // Test-only copy: production source has no fake issuer or insecure mode.
  source=source.replaceAll('https://accounts.google.com',issuer).replace("url.protocol !== 'https:'","url.protocol !== 'http:'").replaceAll('execute:[oidc.enableNonRepudiationChecks]','execute:[oidc.allowInsecureRequests,oidc.enableNonRepudiationChecks]');
  source=source.replace("} catch { return html(400,'<p>Não foi possível concluir. Tente novamente.</p>'); }", "} catch (error) { return html(400,escape(String(error))); }");
  source=source.replace("const db = env.DB.withSession('first-primary');", `const db = env.DB.withSession('first-primary');
    if(url.pathname==='/sorteio/__test-open') { const row=await db.prepare('UPDATE settings SET opened=1 WHERE id=1 AND opened=0 RETURNING opened').first(); return Response.json({opened:!!row}); }
    if(url.pathname==='/sorteio/__test-count') { const row=await db.prepare('SELECT count(*) AS n, count(DISTINCT giver) AS g, count(DISTINCT recipient) AS r, sum(giver=recipient) AS self FROM assignments').first(); return Response.json(row); }`);
  await writeFile(path.join(dir,'functions','sorteio','[[path]].js'),source);await writeFile(path.join(dir,'dist','index.html'),'local');
  await writeFile(path.join(dir,'migrations','0001_onca.sql'),await readFile('migrations/0001_onca.sql'));
  await writeFile(path.join(dir,'wrangler.jsonc'),JSON.stringify({name:'onca-local-test',pages_build_output_dir:'./dist',compatibility_date:'2026-12-01',d1_databases:[{binding:'DB',database_name:'onca-test',database_id:'00000000-0000-0000-0000-000000000002',migrations_dir:'migrations'}]}));
  const cli=path.join(root,'node_modules','wrangler','bin','wrangler.js');
  const wr=(...args)=>spawnSync(process.execPath,[cli,...args],{cwd:dir,encoding:'utf8',env:{...process.env,CI:'1',WRANGLER_SEND_METRICS:'false'}});
  let child;
  try {
    let migration=wr('d1','migrations','apply','onca-test','--local');assert.equal(migration.status,0,migration.stderr);
    const sql="DELETE FROM participants; INSERT INTO participants(name,google_sub) VALUES ('Alice','fake-alice'),('Bob','fake-bob');";
    let setup=wr('d1','execute','onca-test','--local','--command',sql);assert.equal(setup.status,0,setup.stderr);
    child=spawn(process.execPath,[cli,'pages','dev','dist','--port',String(port),'--ip','127.0.0.1','-b','GOOGLE_CLIENT_ID=test-client','-b','GOOGLE_CLIENT_SECRET=test-secret','-b',`PUBLIC_ORIGIN=${origin}`],{cwd:dir,env:{...process.env,CI:'1',WRANGLER_SEND_METRICS:'false'},stdio:['ignore','pipe','pipe']});
    let output='';child.stdout.on('data',x=>output+=x);child.stderr.on('data',x=>output+=x);
    for(let i=0;i<120;i++){try{await fetch(origin);break;}catch{if(child.exitCode!==null)throw new Error(output);await new Promise(r=>setTimeout(r,250));}}
    async function login(tamper=false){const a=await fetch(`${origin}/sorteio/login`,{redirect:'manual'});assert.equal(a.status,303,await a.text());const temp=a.headers.get('set-cookie').split(';')[0];const b=await fetch(a.headers.get('location'),{redirect:'manual'});const callback=new URL(b.headers.get('location'));if(tamper)callback.searchParams.set('state','bad');return fetch(callback,{redirect:'manual',headers:{cookie:temp}});}
    assert.equal((await login(true)).status,400);
    const openings=await Promise.all(Array.from({length:6},()=>fetch(`${origin}/sorteio/__test-open`).then(r=>r.json())));assert.equal(openings.filter(x=>x.opened).length,1);
    const count=await (await fetch(`${origin}/sorteio/__test-count`)).json();assert.deepEqual(count,{n:2,g:2,r:2,self:0});
    const alice=await login();assert.equal(alice.status,303,await alice.text());const aliceCookie=alice.headers.get('set-cookie').split(';')[0];const alicePage=await (await fetch(`${origin}/sorteio/`,{headers:{cookie:aliceCookie}})).text();assert.match(alicePage,/Bob/);assert.doesNotMatch(alicePage,/fake-alice|fake-token/);
    subject='fake-bob';const bob=await login();const bobPage=await (await fetch(`${origin}/sorteio/`,{headers:{cookie:bob.headers.get('set-cookie').split(';')[0]}})).text();assert.match(bobPage,/Alice/);
    subject='wrong';const wrong=await login();const wrongPage=await (await fetch(`${origin}/sorteio/`,{headers:{cookie:wrong.headers.get('set-cookie').split(';')[0]}})).text();assert.match(wrongPage,/ainda não foi aprovada/);
  } finally {if(child && child.exitCode === null){if(process.platform==='win32') spawnSync('taskkill',['/pid',String(child.pid),'/t','/f']); else child.kill(); if(child.exitCode === null) await new Promise(resolve=>child.once('exit',resolve));}provider.closeAllConnections();await new Promise(resolve=>provider.close(resolve));await rm(dir,{recursive:true,force:true,maxRetries:8,retryDelay:200});}
});
