import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, writeFile, rm, symlink } from 'node:fs/promises';
import { spawn, spawnSync } from 'node:child_process';
import { createServer } from 'node:http';
import { createHash, randomBytes } from 'node:crypto';
import { generateKeyPair, exportJWK, SignJWT } from 'jose';
import path from 'node:path';
import os from 'node:os';
import { mobileChrome } from './mobile-chrome-test.mjs';

test('Pages Functions and D1 with a local OIDC provider', {timeout:180000}, async () => {
  const root=process.cwd();
  const dir=await mkdtemp(path.join(os.tmpdir(),'onca-pages-test-')); await symlink(path.join(root,'node_modules'),path.join(dir,'node_modules'),'junction'); const port=19080+Math.floor(Math.random()*1000); const origin=`http://127.0.0.1:${port}`;
  const keys=await generateKeyPair('RS256'); const jwk=await exportJWK(keys.publicKey); Object.assign(jwk,{kid:'test',alg:'RS256'});
  let issuer; let subject='fake-paulo'; const codes=new Map();
  const provider=createServer(async(req,res)=>{
    const u=new URL(req.url,issuer); const json=x=>{res.setHeader('Content-Type','application/json');res.end(JSON.stringify(x));};
    if(u.pathname==='/.well-known/openid-configuration') return json({issuer,authorization_endpoint:`${issuer}/authorize`,token_endpoint:`${issuer}/token`,jwks_uri:`${issuer}/keys`,response_types_supported:['code'],subject_types_supported:['public'],id_token_signing_alg_values_supported:['RS256'],token_endpoint_auth_methods_supported:['client_secret_basic']});
    if(u.pathname==='/keys') return json({keys:[jwk]});
    if(u.pathname==='/authorize'){assert.equal(u.searchParams.get('scope'),'openid profile');assert.equal(u.searchParams.get('prompt'),'select_account');const code=randomBytes(16).toString('hex');codes.set(code,{nonce:u.searchParams.get('nonce'),challenge:u.searchParams.get('code_challenge'),sub:subject});const callback=new URL(u.searchParams.get('redirect_uri'));callback.searchParams.set('code',code);callback.searchParams.set('state',u.searchParams.get('state'));res.writeHead(302,{Location:callback.href});return res.end();}
    if(u.pathname==='/token'){let body='';for await(const chunk of req)body+=chunk;const p=new URLSearchParams(body);const record=codes.get(p.get('code'));codes.delete(p.get('code'));if(!record || createHash('sha256').update(p.get('code_verifier')||'').digest('base64url')!==record.challenge){res.writeHead(400);return json({error:'invalid_grant'});}const id=await new SignJWT({nonce:record.nonce,name:record.sub}).setProtectedHeader({alg:'RS256',kid:'test'}).setIssuer(issuer).setAudience('test-client').setSubject(record.sub).setIssuedAt().setExpirationTime('5m').sign(keys.privateKey);return json({access_token:'fake',token_type:'Bearer',id_token:id});}
    res.writeHead(404);res.end();
  });
  await new Promise(resolve=>provider.listen(0,'127.0.0.1',resolve));issuer=`http://127.0.0.1:${provider.address().port}`;
  await mkdir(path.join(dir,'functions','sorteio'),{recursive:true});await mkdir(path.join(dir,'functions','ensaio'),{recursive:true});await mkdir(path.join(dir,'functions','_shared'),{recursive:true});await mkdir(path.join(dir,'migrations-ensaio'));await mkdir(path.join(dir,'dist'));await mkdir(path.join(dir,'migrations'));
  let source=await readFile('functions/sorteio/[[path]].js','utf8');
  // Test-only copy: production source has no fake issuer or insecure mode.
  source=source.replaceAll('https://accounts.google.com',issuer).replace("url.protocol !== 'https:'","url.protocol !== 'http:'").replaceAll('execute:[oidc.enableNonRepudiationChecks]','execute:[oidc.allowInsecureRequests,oidc.enableNonRepudiationChecks]');
  source=source.replace("} catch { return html(400,'<p>Não foi possível concluir. Tente novamente.</p>'); }", "} catch (error) { return html(400,escape(String(error))); }");
  source=source.replace("const db = env.DB.withSession('first-primary');", `const db = env.DB.withSession('first-primary');
    if(url.pathname==='/sorteio/__test-pending') { return Response.json(await db.prepare('SELECT count(*) AS n FROM pending_accounts').first()); }
    if(url.pathname==='/sorteio/__test-open') { const row=await db.prepare('UPDATE settings SET opened=1 WHERE id=1 AND opened=0 RETURNING opened').first(); return Response.json({opened:!!row}); }
    if(url.pathname==='/sorteio/__test-count') { const row=await db.prepare('SELECT count(*) AS n, count(DISTINCT giver) AS g, count(DISTINCT recipient) AS r, sum(giver=recipient) AS self FROM assignments').first(); return Response.json(row); }`);
  source=source.replace("  try {\n    const current", `  if(url.pathname==='/sorteio/__test-expire') { await db.prepare('UPDATE sessions SET expires=0 WHERE id=?').bind(sessionId).run(); return new Response('ok'); }\n  try {\n    const current`);
  await writeFile(path.join(dir,'functions','sorteio','[[path]].js'),source);await writeFile(path.join(dir,'functions','ensaio','[[path]].js'),await readFile('functions/ensaio/[[path]].js'));await writeFile(path.join(dir,'functions','_shared','ensaio.js'),await readFile('functions/_shared/ensaio.js'));for (const f of ['0001_schema.sql','0002_self_service.sql']) await writeFile(path.join(dir,'migrations-ensaio',f),await readFile('migrations-ensaio/'+f));await writeFile(path.join(dir,'dist','index.html'),'local');
  for (const f of ['0001_onca.sql','0002_joao_neto.sql','0003_self_service.sql','0004_allow_organizer_to_sit_out.sql']) await writeFile(path.join(dir,'migrations',f),await readFile('migrations/'+f));
  await writeFile(path.join(dir,'wrangler.jsonc'),JSON.stringify({name:'onca-local-test',pages_build_output_dir:'./dist',compatibility_date:'2026-12-01',d1_databases:[{binding:'DB',database_name:'onca-test',database_id:'00000000-0000-0000-0000-000000000002',migrations_dir:'migrations'},{binding:'ENSAIO_DB',database_name:'ensaio-test',database_id:'00000000-0000-0000-0000-000000000003',migrations_dir:'migrations-ensaio'}]}));
  const cli=path.join(root,'node_modules','wrangler','bin','wrangler.js');
  const wr=(...args)=>spawnSync(process.execPath,[cli,...args],{cwd:dir,encoding:'utf8',env:{...process.env,CI:'1',WRANGLER_SEND_METRICS:'false'}});
  let child, chrome;
  try {
    let migration=wr('d1','migrations','apply','onca-test','--local');assert.equal(migration.status,0,migration.stderr);
    let rehearsalMigration=wr('d1','migrations','apply','ensaio-test','--local');assert.equal(rehearsalMigration.status,0,rehearsalMigration.stderr);
    let rehearsalSetup=wr('d1','execute','ensaio-test','--local','--command',"INSERT INTO participants(name,google_sub) VALUES ('Paulo','fake-paulo')");assert.equal(rehearsalSetup.status,0,rehearsalSetup.stderr);
    let setup=wr('d1','execute','onca-test','--local','--command',"UPDATE participants SET google_sub='fake-paulo' WHERE name='Paulo'; INSERT INTO draw_people(name,google_sub) VALUES ('Paulo','fake-paulo');");assert.equal(setup.status,0,setup.stderr);
    child=spawn(process.execPath,[cli,'pages','dev','dist','--port',String(port),'--ip','127.0.0.1','-b','GOOGLE_CLIENT_ID=test-client','-b','GOOGLE_CLIENT_SECRET=test-secret','-b',`PUBLIC_ORIGIN=${origin}`],{cwd:dir,env:{...process.env,CI:'1',WRANGLER_SEND_METRICS:'false'},stdio:['ignore','pipe','pipe']});
    let output='';child.stdout.on('data',x=>output+=x);child.stderr.on('data',x=>output+=x);
    for(let i=0;i<120;i++){try{await fetch(origin);break;}catch{if(child.exitCode!==null)throw new Error(output);await new Promise(r=>setTimeout(r,250));}}
    async function login(invite, destination = '') {
      const a=await fetch(`${origin}/sorteio/login${destination}`,invite?{method:'POST',body:new URLSearchParams({invite}),redirect:'manual'}:{redirect:'manual'});
      if(a.status!==303)return a;
      const temp=a.headers.get('set-cookie').split(';')[0];const b=await fetch(a.headers.get('location'),{redirect:'manual'});
      return fetch(b.headers.get('location'),{redirect:'manual',headers:{cookie:temp}});
    }
    const page=async cookie=>await (await fetch(`${origin}/sorteio/`,{headers:{cookie}})).text();
    const post=async (route,cookie,csrf,extra={})=>fetch(`${origin}/sorteio/${route}`,{method:'POST',redirect:'manual',headers:{cookie,origin,'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({csrf,...extra})});
    const getcsrf=s=>s.match(/name="csrf" value="([^"]+)"/)[1];
    // Isolated rehearsal: the same Google callback must choose the rehearsal
    // only for its own cookie and state, while production remains closed.
    const fictional=wr('d1','execute','ensaio-test','--local','--json','--command',"SELECT count(*) AS n FROM draw_people WHERE name LIKE 'Convidado ficticio %'");assert.equal(JSON.parse(fictional.stdout)[0].results[0].n,2);
    const rehearsalLogin=async invite=>{
      const a=await fetch(`${origin}/ensaio/login`,invite?{method:'POST',body:new URLSearchParams({invite}),redirect:'manual'}:{redirect:'manual'});
      assert.equal(a.status,303);const temp=a.headers.get('set-cookie').split(';')[0];assert.match(temp,/^__Host-onca-ensaio=/);
      const b=await fetch(a.headers.get('location'),{redirect:'manual'});
      const callback=await fetch(b.headers.get('location'),{redirect:'manual',headers:{cookie:temp}});assert.equal(callback.status,303);assert.equal(callback.headers.get('location'),'/ensaio/');
      return callback.headers.get('set-cookie').split(';')[0];
    };
    const rehearsalPost=(route,cookie,csrf,extra={})=>fetch(`${origin}/ensaio/${route}`,{method:'POST',redirect:'manual',headers:{cookie,origin},body:new URLSearchParams({csrf,...extra})});
    let rp=await rehearsalLogin();let adminRehearsal=await (await fetch(`${origin}/ensaio/admin`,{headers:{cookie:rp}})).text();let rc=getcsrf(adminRehearsal);assert.match(adminRehearsal,/ENSAIO FICTICIO/);
    const ri=await rehearsalPost('admin/invite',rp,rc);const rehearsalSecret=(await ri.text()).match(/ensaio\/convite#([A-Za-z0-9_-]{43})/)[1];
    rp=await rehearsalLogin(rehearsalSecret);const joinPage=await (await fetch(`${origin}/ensaio/`,{headers:{cookie:rp}})).text();rc=getcsrf(joinPage);assert.match(joinPage,/Confirmar/);assert.equal((await rehearsalPost('request',rp,rc)).status,303);
    assert.equal((await rehearsalPost('admin/open',rp,rc)).status,303);
    const revealed=await (await rehearsalPost('reveal',rp,rc)).text();assert.match(revealed,/Você tirou<\/h2><p class="result">[^<]+/);assert.doesNotMatch(revealed,/id="special-result"/);assert.equal(revealed,await (await rehearsalPost('reveal',rp,rc)).text());
    const productionSnapshot=wr('d1','execute','onca-test','--local','--json','--command','SELECT opened,(SELECT count(*) FROM draw_people) AS people,(SELECT count(*) FROM draw_pairs) AS pairs FROM settings WHERE id=1');assert.deepEqual(JSON.parse(productionSnapshot.stdout)[0].results[0],{opened:0,people:2,pairs:0});
    subject='intruder';const intruder=await rehearsalLogin();assert.equal((await fetch(`${origin}/ensaio/admin`,{headers:{cookie:intruder}})).status,403);subject='fake-paulo';
    const adminEntry = await fetch(origin + '/sorteio/admin/');
    assert.equal(adminEntry.status, 200);
    assert.match(await adminEntry.text(), /href="\/sorteio\/login\?destino=painel"/);
    const adminLogin = await login(undefined, '?destino=painel');
    assert.equal(adminLogin.headers.get('location'), '/sorteio/admin');
    const paulo=adminLogin.headers.get('set-cookie').split(';')[0];
    const currentRehearsal=await (await fetch(`${origin}/ensaio/`,{headers:{cookie:rp}})).text();
    assert.match(currentRehearsal,/action="\/ensaio\/logout"/);
    assert.match(currentRehearsal,/Conectado como <strong>fake-paulo<\/strong>/);
    assert.equal((await rehearsalPost('logout',rp,'wrong')).status,403);
    const rehearsalLogout=await rehearsalPost('logout',rp,rc);
    assert.equal(rehearsalLogout.status,303);
    assert.equal(rehearsalLogout.headers.get('location'),'/ensaio/');
    assert.match(rehearsalLogout.headers.get('set-cookie'),/^__Host-onca-ensaio=;.*Max-Age=0/);
    const rehearsalSignedOut = await fetch(`${origin}/ensaio/admin`, {headers:{cookie:rp}});
    assert.equal(rehearsalSignedOut.status, 200);
    const rehearsalSignInPage = await rehearsalSignedOut.text();
    assert.match(rehearsalSignInPage, /href="\/ensaio\/login\?destino=painel"/);
    assert.doesNotMatch(rehearsalSignInPage, /Gerar novo convite/);
    assert.equal((await fetch(`${origin}/sorteio/admin`,{headers:{cookie:paulo}})).status,200);
    const admin=await (await fetch(`${origin}/sorteio/admin`,{headers:{cookie:paulo}})).text();const pc=getcsrf(admin);
    const inviteResponse=await post('admin/invite',paulo,pc);assert.equal(inviteResponse.status,200);const secret=(await inviteResponse.text()).match(/convite#([A-Za-z0-9_-]{43})/)[1];
    const publicInvite = await (await fetch(origin + '/sorteio/convite')).text();
    assert.ok(publicInvite.includes(`property="og:image" content="${origin}/gincana-natal-2026-compartilhar.jpg"`));
    assert.ok(publicInvite.includes(`property="og:url" content="${origin}/sorteio/convite"`));
    assert.ok(!publicInvite.includes(secret));
    const privateAdmin = await (await fetch(origin + '/sorteio/admin', {headers:{cookie:paulo}})).text();
    assert.doesNotMatch(privateAdmin, /property="og:image"/);
    await mobileChrome(async browser=>{
      const {navigate,evaluate,waitFor}=browser;
      await navigate(`${origin}/sorteio/convite`);
      assert.equal(await evaluate("document.querySelector('#join').disabled"),true);
      assert.match(await evaluate("document.querySelector('#invalid').innerText"),/link completo/);
      await navigate(`${origin}/sorteio/convite#short`);
      assert.equal(await evaluate("document.querySelector('#join').disabled"),true);
      assert.match(await evaluate("document.querySelector('#invalid').innerText"),/link completo/);
      await evaluate("document.querySelector('#invite-link').value='https://example.com/sorteio/convite#not-our-invite'; document.querySelector('#paste-invite').requestSubmit()");
      assert.equal(await evaluate("document.querySelector('#join').disabled"),true);
      const ownLink = origin + '/sorteio/convite#' + secret;
      await evaluate("document.querySelector('#invite-link').value=" + JSON.stringify(ownLink) + ";document.querySelector('#paste-invite').requestSubmit()");
      assert.equal(await evaluate("document.querySelector('#join').disabled"),false);
      assert.equal(await evaluate("document.querySelector('#paste-invite').hidden"),true);
      subject='Mobile';
      await navigate(`${origin}/sorteio/convite#${secret}`);
      assert.equal(await evaluate("document.querySelector('#join').disabled"),false);
      const rect=await evaluate("(()=>{const r=document.querySelector('#join').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()");
      await browser.call('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[rect]});
      await browser.call('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
      await waitFor(async()=>/Participe do sorteio/.test(await evaluate('document.body.innerText')));
      await navigate(`${origin}/sorteio/`);
      assert.match(await evaluate('document.body.innerText'),/Participe do sorteio/);
    });
    await mobileChrome(async ({navigate,evaluate,waitFor})=>{subject='Normal';await navigate(`${origin}/sorteio/`);await evaluate("document.querySelector('a[href=\"/sorteio/login\"]').click()");await waitFor(async()=>/convite v.lido/.test(await evaluate('document.body.innerText')));});
    subject='Alice';let noInvite=(await login()).headers.get('set-cookie').split(';')[0];assert.match(await page(noInvite),/convite/);assert.equal((await fetch(`${origin}/sorteio/admin`,{headers:{cookie:noInvite}})).status,403);
    let alice=(await login(secret)).headers.get('set-cookie').split(';')[0];let ac=getcsrf(await page(alice));assert.equal((await post('request',alice,'wrong')).status,403);assert.equal((await post('request',alice,ac)).status,303);assert.equal((await post('request',alice,ac)).status,303);
    subject='Bob';let bob=(await login(secret)).headers.get('set-cookie').split(';')[0];let bc=getcsrf(await page(bob));
    assert.equal((await post('admin/revoke',paulo,pc)).status,303);assert.equal((await post('request',bob,bc)).status,403);assert.equal((await login(secret)).status,403);
    await mobileChrome(async ({navigate,evaluate,waitFor})=>{await navigate(`${origin}/sorteio/convite#${secret}`);assert.equal(await evaluate("document.querySelector('#join').disabled"),false);await evaluate("document.querySelector('#join').click()");await waitFor(async()=>/revogado ou . inv.lido/.test(await evaluate('document.body.innerText')));});
    const second=await post('admin/invite',paulo,pc);const secret2=(await second.text()).match(/convite#([A-Za-z0-9_-]{43})/)[1];bob=(await login(secret2)).headers.get('set-cookie').split(';')[0];bc=getcsrf(await page(bob));assert.equal((await post('request',bob,bc)).status,303);
    subject='Late';let late=(await login(secret2)).headers.get('set-cookie').split(';')[0];let lc=getcsrf(await page(late));
    const [opens, racing]=await Promise.all([Promise.all(Array.from({length:5},()=>post('admin/open',paulo,pc))),post('request',late,lc)]);assert.equal(opens.filter(x=>x.status===303).length,1);assert.ok([303,403,400].includes(racing.status));
    subject='Too late';const last=(await login(secret2)).headers.get('set-cookie').split(';')[0];assert.match(await page(last),/encerradas/);
    const check=wr('d1','execute','onca-test','--local','--json','--command','SELECT count(*) n,count(DISTINCT giver) g,count(DISTINCT recipient) r,sum(giver=recipient) self FROM draw_pairs');assert.equal(check.status,0);const expected=racing.status===303?5:4;assert.deepEqual(JSON.parse(check.stdout)[0].results[0],{n:expected,g:expected,r:expected,self:0});
    const result=await post('reveal',alice,ac);const first=await result.text();const secondResult=await (await post('reveal',alice,ac)).text();assert.equal(first,secondResult);
    const closedInvitePage = await fetch(origin + '/sorteio/convite');
    assert.match(await closedInvitePage.text(), /Inscri.*encerradas/);
    const finalAdmin=await (await fetch(`${origin}/sorteio/admin`,{headers:{cookie:paulo}})).text();assert.match(finalAdmin,/Quem João \(neto\) vai presentear<\/h3><p class="result">[^<]+/);assert.match(finalAdmin,/Ver quem eu tirei/);assert.doesNotMatch(finalAdmin,/id="own-result"/);

    const logout=await post('logout',paulo,pc);
    assert.equal(logout.status,303);
    assert.match(logout.headers.get('set-cookie'),/^__Host-onca=;.*Max-Age=0/);
    const signedOut=await fetch(`${origin}/sorteio/admin`,{headers:{cookie:paulo}});
    assert.equal(signedOut.status,200);
    assert.match(await signedOut.text(),/Entrar com Google/);

  } finally {if(chrome && chrome.exitCode === null){if(process.platform==='win32') spawnSync('taskkill',['/pid',String(chrome.pid),'/t','/f']); else chrome.kill(); if(chrome.exitCode === null) await new Promise(resolve=>chrome.once('exit',resolve));}if(child && child.exitCode === null){if(process.platform==='win32') spawnSync('taskkill',['/pid',String(child.pid),'/t','/f']); else child.kill(); if(child.exitCode === null) await new Promise(resolve=>child.once('exit',resolve));}provider.closeAllConnections();await new Promise(resolve=>provider.close(resolve));await rm(dir,{recursive:true,force:true,maxRetries:8,retryDelay:200});}
});
