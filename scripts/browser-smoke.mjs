import {spawn} from 'node:child_process';
import {createServer} from 'node:http';
import {readFile, mkdtemp, rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
const temp = await mkdtemp(path.join(os.tmpdir(), 'onca-ui-'));
const server = createServer(async (req, res) => {
  const file = new URL(req.url, 'http://localhost').pathname.replace(/^\/gincana-natal\/?/, '') || 'index.html';
  try {
    const data = await readFile(path.join(process.cwd(), 'dist', file));
    const ext = path.extname(file);
    res.setHeader('Content-Type', {'.js':'text/javascript','.html':'text/html','.css':'text/css','.jpg':'image/jpeg'}[ext] || 'application/octet-stream');
    res.end(data);
  } catch { res.writeHead(404).end(); }
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const chrome = spawn(process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new','--disable-gpu','--remote-debugging-port=19231',`--user-data-dir=${temp}`,'about:blank'], {stdio:'ignore'});
try {
  let tabs;
  for (let i=0; i<100; i++) { try { tabs=await (await fetch('http://127.0.0.1:19231/json')).json(); break; } catch { await new Promise(r=>setTimeout(r,100)); } }
  if (!tabs) throw Error('Chrome indisponivel');
  const ws=new WebSocket(tabs[0].webSocketDebuggerUrl); await new Promise(r=>ws.onopen=r);
  let id=0; const pending=new Map();
  ws.onmessage=e=>{ const d=JSON.parse(e.data); if(d.id){const p=pending.get(d.id);pending.delete(d.id);d.error?p.reject(Error(d.error.message)):p.resolve(d.result);} };
  const call=(method,params={})=>new Promise((resolve,reject)=>{const next=++id;pending.set(next,{resolve,reject});ws.send(JSON.stringify({id:next,method,params}));});
  await call('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
  await call('Page.enable'); await call('Runtime.enable'); await call('Network.enable');
  await call('Network.setBlockedURLs',{urls:['https://fonts.googleapis.com/*','https://fonts.gstatic.com/*']});
  await call('Page.navigate',{url:`http://127.0.0.1:${server.address().port}/gincana-natal/`});
  await new Promise(r=>setTimeout(r,2000));
  const val=async expression=>(await call('Runtime.evaluate',{expression,returnByValue:true})).result.value;
  const state=await val(`({width:document.documentElement.scrollWidth,viewport:innerWidth,cards:document.querySelectorAll('.person').length,slots:document.querySelectorAll('.podium-slot').length,waiting:document.querySelectorAll('.podium-wait').length,closed:!document.querySelector('#sorteio-status').hidden,formHidden:document.querySelector('#sorteio-form').hidden,buttonHeight:document.querySelector('#snow-toggle').getBoundingClientRect().height,cardSize:getComputedStyle(document.querySelector('.day p')).fontSize})`);
  console.log(JSON.stringify(state));
  assert.equal(state.width,state.viewport); assert.equal(state.cards,13); assert.equal(state.slots,3); assert.equal(state.waiting,3);
  assert.ok(state.closed && state.formHidden); assert.ok(state.buttonHeight>=44); assert.ok(parseFloat(state.cardSize)>=18);
  await val(`document.querySelector('#snow-toggle').click()`);
  assert.equal(await val(`document.querySelector('#snow-toggle').getAttribute('aria-pressed')`),'false');
  assert.equal(await val(`getComputedStyle(document.querySelector('.snow')).display`),'none');
  await call('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
  await new Promise(r=>setTimeout(r,300));
  assert.equal(await val(`document.querySelector('#snow-toggle').disabled`),true);
  assert.equal(await val(`document.querySelector('#snow-toggle').textContent`),'Neve pausada: movimento reduzido');
  console.log('Controle da neve e movimento reduzido verificados.'); ws.close();
} finally { chrome.kill(); server.close(); await new Promise(r=>setTimeout(r,500)); await rm(temp,{recursive:true,force:true,maxRetries:5,retryDelay:200}); }
