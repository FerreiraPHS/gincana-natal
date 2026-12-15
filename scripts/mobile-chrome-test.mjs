import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { access } from 'node:fs/promises';

export async function mobileChrome(run) {
  const dir=await mkdtemp(path.join(os.tmpdir(),'onca-chrome-'));
  const executable=process.env.CHROME_PATH || (process.platform==='win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/usr/bin/google-chrome');
  await access(executable).catch(async error=>{await rm(dir,{recursive:true,force:true});throw new Error(`Chrome not found at ${executable}; set CHROME_PATH`,{cause:error});});
  const chrome=spawn(executable,['--headless=new','--no-first-run',...(process.platform==='linux'?['--no-sandbox']:[]),'--remote-debugging-port=0',`--user-data-dir=${dir}`,'about:blank'],{stdio:['ignore','ignore','pipe']});
  const exited=new Promise(resolve=>{chrome.once('exit',resolve);chrome.once('error',resolve)});
  let output=''; chrome.stderr.on('data',x=>output+=x);
  try {
    for(let i=0;i<100&&!output.includes('DevTools listening on')&&chrome.exitCode===null;i++) await new Promise(r=>setTimeout(r,100));
    const ws=output.match(/DevTools listening on (ws:\/\/\S+)/)?.[1]; if(!ws) throw new Error('Chrome did not start: '+output);
    const base=ws.replace('ws://','http://').split('/devtools/')[0];
    const target=await (await fetch(base+'/json/new?about:blank',{method:'PUT'})).json();
    const socket=new WebSocket(target.webSocketDebuggerUrl); await new Promise((resolve,reject)=>{socket.onopen=resolve;socket.onerror=reject});
    let id=0;const pending=new Map(); socket.onmessage=event=>{const msg=JSON.parse(event.data);if(msg.id&&pending.has(msg.id)){const p=pending.get(msg.id);pending.delete(msg.id);msg.error?p.reject(new Error(msg.error.message)):p.resolve(msg.result)}};
    const call=(method,params={})=>new Promise((resolve,reject)=>{const n=++id;pending.set(n,{resolve,reject});socket.send(JSON.stringify({id:n,method,params}))});
    const evaluate=async expression=>(await call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true})).result.value;
    await call('Page.enable');await call('Runtime.enable');await call('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:3,mobile:true});await call('Emulation.setTouchEmulationEnabled',{enabled:true});
    const navigate=async url=>{await call('Page.navigate',{url:'about:blank'});await waitFor(()=>evaluate('location.href === "about:blank"'));await call('Page.navigate',{url});await waitFor(()=>evaluate('document.readyState === "complete" && location.href !== "about:blank"'))};
    const waitFor=async predicate=>{for(let i=0;i<100;i++){if(await predicate())return;await new Promise(r=>setTimeout(r,100))}throw new Error('Timed out waiting for browser state: '+await evaluate('location.href+" "+document.body.innerText'))};
    await run({call,evaluate,navigate,waitFor});socket.close();
  } finally {chrome.kill();await exited;await rm(dir,{recursive:true,force:true,maxRetries:10,retryDelay:200});}
}

