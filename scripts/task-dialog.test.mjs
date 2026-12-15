import { mobileChrome } from './mobile-chrome-test.mjs';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';

const server = createServer(async (req,res) => {
  const file = new URL(req.url, 'http://localhost').pathname.replace(/^\/gincana-natal\/?/, '') || 'index.html';
  try { const data = await readFile(path.join(process.cwd(), 'dist', file)); res.setHeader('Content-Type', {'.css':'text/css','.js':'text/javascript','.html':'text/html'}[path.extname(file)] || 'application/octet-stream'); res.end(data); } catch { res.writeHead(404).end(); }
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
try { await mobileChrome(async ({call,evaluate,navigate}) => {
  await navigate(`http://127.0.0.1:${server.address().port}/gincana-natal/`);
  await evaluate("document.querySelector('.task-body').insertAdjacentHTML('beforeend', '<p>' + 'https://example.com/' + 'a'.repeat(1000) + '</p>')");
  for (const [width,height,scale] of [[390,844,1],[195,422,1],[1280,800,1],[640,400,1]]) {
    await call('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<500});
    await call('Emulation.setPageScaleFactor',{pageScaleFactor:scale});
    assert.equal(await evaluate('document.documentElement.scrollWidth <= document.documentElement.clientWidth'),true,`page overflow ${width} at ${scale}x`);
    assert.equal(await evaluate(`(() => {const b=document.querySelector('.task-open');b.focus();b.click();return document.querySelector('.task-dialog').open && document.activeElement.classList.contains('task-close')})()`),true);
    assert.equal(await evaluate(`(() => {const d=document.querySelector('.task-dialog');return d.scrollWidth<=d.clientWidth && !!d.querySelector('a[rel="noopener noreferrer"]')})()`),true,`dialog content ${width} at ${scale}x`);
    await call('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
    await call('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
    assert.equal(await evaluate("!document.querySelector('.task-dialog').open && document.activeElement.classList.contains('task-open')"),true);
  }
}); } finally { server.close(); }
