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
    let data = await readFile(path.join(process.cwd(), 'dist', file));
    if (file === 'index.html' && req.url.includes('fixture=podium')) {
      const html = data.toString('utf8');
      const button = html.match(/<button class="portrait-button"[^>]*data-portrait-name="João \(neto\)"[\s\S]*?<\/button>/)?.[0];
      if (!button) throw Error('Botao nao encontrado');
      data = html.replace('<p class="podium-wait">', `<div class="podium-person">${button}</div><p class="podium-wait">`);
    }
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
  const state=await val(`({width:document.documentElement.scrollWidth,viewport:innerWidth,cards:document.querySelectorAll('.person').length,slots:document.querySelectorAll('.podium-slot').length,waiting:document.querySelectorAll('.podium-wait').length,closed:!document.querySelector('#sorteio-status').hidden,formHidden:!document.querySelector('#sorteio-form'),buttonHeight:document.querySelector('#snow-toggle').getBoundingClientRect().height,cardSize:getComputedStyle(document.querySelector('.day p')).fontSize})`);
  console.log(JSON.stringify(state));
  const checkPodium=async () => {
    const coords=await val(`(()=>[1,2,3].map(i=>{const r=document.querySelector('.podium-'+i+' .podium-step').getBoundingClientRect();return {left:r.left,top:r.top,bottom:r.bottom}}))()`);
    assert.ok(coords[1].left < coords[0].left && coords[0].left < coords[2].left);
    assert.ok(coords[0].top < coords[1].top && coords[1].top < coords[2].top);
    assert.ok(Math.abs(coords[0].bottom-coords[1].bottom)<1 && Math.abs(coords[1].bottom-coords[2].bottom)<1);
    console.log('Podio coordenadas',JSON.stringify(coords));
  };
  await checkPodium();
  for (const [time, expected, done] of [['2026-12-24T23:59:59Z','01',false], ['2026-12-25T00:00:00Z','00',true], ['2026-12-25T00:00:01Z','00',true]]) {
    await val(`Date.now = () => ${Date.parse(time)}`);
    await new Promise(r=>setTimeout(r,1100));
    const countdown = await val(`({seconds:document.querySelector('[data-unit=seconds]').textContent, finished:!document.querySelector('#countdown-finished').hidden, message:document.querySelector('#countdown-finished').textContent, live:document.querySelector('#countdown-values').getAttribute('aria-live'), width:document.documentElement.scrollWidth})`);
    assert.equal(countdown.seconds,expected); assert.equal(countdown.finished,done); assert.equal(countdown.message,'Feliz Natal!'); assert.equal(countdown.live,'off'); assert.equal(countdown.width,390);
  }
  await val(`document.querySelector('[data-portrait-name=Lucas]').click()`);
  await new Promise(r=>setTimeout(r,400));
  const lucas = await val(`({open:document.querySelector('#portrait-dialog').open,name:document.querySelector('#portrait-name').textContent,width:document.querySelector('#portrait-large').naturalWidth,src:document.querySelector('#portrait-large').getAttribute('src')})`);
  assert.ok(lucas.open && lucas.width > 0 && lucas.src.endsWith('/caricaturas/lucas.jpg')); assert.equal(lucas.name,'Lucas');
  await val(`document.querySelector('#portrait-close').click()`);
  await val(`document.querySelector('[data-portrait-name="João (neto)"]').click()`);
  await new Promise(r=>setTimeout(r,400));
  const neto = await val(`({open:document.querySelector('#portrait-dialog').open,name:document.querySelector('#portrait-name').textContent,width:document.querySelector('#portrait-large').naturalWidth,src:document.querySelector('#portrait-large').getAttribute('src')})`);
  console.log('João (neto)', JSON.stringify(neto));
  assert.ok(neto.open && neto.width===800 && neto.src.endsWith('/caricaturas/joao-neto.jpg')); assert.equal(neto.name,'João (neto)');
  await val(`document.querySelector('#portrait-close').click()`);
  assert.equal(state.width,state.viewport); assert.equal(state.cards,15); assert.equal(state.slots,3); assert.equal(state.waiting,3);
  assert.ok(state.closed && state.formHidden); assert.ok(state.buttonHeight>=44); assert.ok(parseFloat(state.cardSize)>=18);
  await val(`document.querySelector('#snow-toggle').click()`);
  assert.equal(await val(`document.querySelector('#snow-toggle').getAttribute('aria-pressed')`),'false');
  assert.equal(await val(`getComputedStyle(document.querySelector('.snow')).display`),'none');
  await call('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
  await new Promise(r=>setTimeout(r,300));
  assert.equal(await val(`document.querySelector('#snow-toggle').disabled`),true);
  assert.equal(await val(`document.querySelector('#snow-toggle').textContent`),'Neve pausada: movimento reduzido');
  console.log('Controle da neve e movimento reduzido verificados.');
  assert.equal(await val(`document.querySelectorAll('.person .portrait-button').length`),15);
  await call('Emulation.setDeviceMetricsOverride',{width:1280,height:900,deviceScaleFactor:1,mobile:false});
  await checkPodium();
  await call('Page.bringToFront');
  await call('Emulation.setFocusEmulationEnabled',{enabled:true});
  await val(`document.querySelector('[data-portrait-name="Luciana"]').focus()`);
  await call('Input.dispatchKeyEvent',{type:'keyDown',key:'Enter',code:'Enter',windowsVirtualKeyCode:13,text:'\r',unmodifiedText:'\r'});
  await call('Input.dispatchKeyEvent',{type:'keyUp',key:'Enter',code:'Enter',windowsVirtualKeyCode:13});
  await new Promise(r=>setTimeout(r,400));
  let view=await val(`({open:document.querySelector('#portrait-dialog').open,name:document.querySelector('#portrait-name').textContent,src:document.querySelector('#portrait-large').getAttribute('src'),width:document.querySelector('#portrait-large').naturalWidth,focus:document.activeElement.id,modal:document.querySelector('#portrait-dialog').matches(':modal')})`);
  console.log('desktop',JSON.stringify(view));
  assert.ok(view.open && view.modal); assert.equal(view.name,'Luciana'); assert.ok(view.src.endsWith('/caricaturas/luciana.jpg?v=9000468c2204b459')); assert.equal(view.width,800); assert.equal(view.focus,'portrait-close');
  await call('Input.dispatchKeyEvent',{type:'rawKeyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
  await call('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
  await new Promise(r=>setTimeout(r,100));
  assert.equal(await val(`document.querySelector('#portrait-dialog').open`),false);
  assert.equal(await val(`document.activeElement.dataset.portraitName`),'Luciana');
  await call('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
  await call('Emulation.setTouchEmulationEnabled',{enabled:true});
  await call('Page.navigate',{url:`http://127.0.0.1:${server.address().port}/gincana-natal/?fixture=podium`});
  await new Promise(r=>setTimeout(r,1200));
  await val(`document.querySelector('.podium-person .portrait-button').scrollIntoView({block:'center'})`);
  await new Promise(r=>setTimeout(r,1000));
  let xy=await val(`(()=>{const r=document.querySelector('.podium-person .portrait-button').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
  await call('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[xy]}); await call('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  await new Promise(r=>setTimeout(r,400));
  view=await val(`(()=>{let img=document.querySelector('#portrait-large'),r=img.getBoundingClientRect();return {open:document.querySelector('#portrait-dialog').open,name:document.querySelector('#portrait-name').textContent,width:img.naturalWidth,fits:r.width<=innerWidth&&r.height<=innerHeight,focus:document.activeElement.id}})()`);
  console.log('mobile podio',JSON.stringify(view)); assert.ok(view.open && view.fits); assert.equal(view.width,800); assert.equal(view.name,'João (neto)'); assert.equal(view.focus,'portrait-close');
  xy=await val(`(()=>{const r=document.querySelector('#portrait-close').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
  await call('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[xy]}); await call('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  await new Promise(r=>setTimeout(r,100));
  assert.equal(await val(`document.querySelector('#portrait-dialog').open`),false);
  assert.equal(await val(`document.activeElement.closest('.podium-person')!==null`),true);
  console.log('Visualizador verificado por teclado e toque.'); ws.close();
} finally { chrome.kill(); server.close(); await new Promise(r=>setTimeout(r,500)); await rm(temp,{recursive:true,force:true,maxRetries:5,retryDelay:200}); }
