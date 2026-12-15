const testCookie = '__Host-onca-ensaio=';
const realCookie = '__Host-onca=';
const tokenFor = (request, prefix) => (request.headers.get('cookie') || '').split(';').map(v => v.trim()).find(v => v.startsWith(prefix))?.slice(prefix.length);
const digest = async value => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))), x => x.toString(16).padStart(2, '0')).join('');

// A callback is routed to the rehearsal only when BOTH its separate cookie and
// its unexpired, single-use OAuth state match an auth session in the rehearsal DB.
export async function isRehearsalCallback({request, env}) {
  const token = tokenFor(request, testCookie);
  const state = new URL(request.url).searchParams.get('state');
  if (!env.ENSAIO_DB || !token || !state) return false;
  const row = await env.ENSAIO_DB.withSession('first-primary').prepare("SELECT id FROM sessions WHERE id=? AND kind='auth' AND state=? AND expires>?").bind(await digest(token), state, Date.now()).first();
  return !!row;
}

export async function runRehearsal(context, handler, callback = false) {
  const {request, env} = context;
  if (!env.ENSAIO_DB || !env.DB || env.ENSAIO_DB === env.DB) return new Response('Ensaio indisponivel.', {status:503, headers:{'Cache-Control':'no-store'}});
  try { if (!(await env.ENSAIO_DB.prepare("SELECT id FROM ensaio_guard WHERE id=1").first())) throw new Error(); } catch { return new Response('Ensaio indisponivel.', {status:503, headers:{'Cache-Control':'no-store'}}); }
  const url = new URL(request.url);
  if (!callback) url.pathname = url.pathname.replace(/^\/ensaio(?=\/|$)/, '/sorteio');
  const headers = new Headers(request.headers);
  const isolated = tokenFor(request, testCookie);
  headers.delete('cookie');
  if (isolated) headers.set('cookie', realCookie + isolated);
  const rewritten = new Request(url, {method:request.method, headers, body:['GET','HEAD'].includes(request.method) ? undefined : request.body, redirect:'manual'});
  const response = await handler({...context, request:rewritten, env:{...env, DB:env.ENSAIO_DB, __ENSAIO_INTERNAL:true}});
  const outHeaders = new Headers(response.headers);
  const setCookie = outHeaders.get('set-cookie');
  if (setCookie) outHeaders.set('set-cookie', setCookie.replace(realCookie, testCookie));
  const location = outHeaders.get('location');
  if (location?.startsWith('/sorteio')) outHeaders.set('location', location.replace(/^\/sorteio/, '/ensaio'));
  if (!(outHeaders.get('content-type') || '').startsWith('text/html')) return new Response(response.body, {status:response.status, headers:outHeaders});
  let body = await response.text();
  body = body.replaceAll('/sorteio/', '/ensaio/').replaceAll('/sorteio"', '/ensaio"');
  body = body.replace('GINCANA DE NATAL</p>', 'ENSAIO FICTICIO - GINCANA DE NATAL</p>').replace('<h1>Amigo da Onça</h1>', '<h1>Ensaio do Amigo da Onça</h1><p>Este ambiente e ficticio e nao altera o sorteio da familia.</p>');
  body = body.replaceAll('Jo\u00e3o (neto)', 'convidado fict\u00edcio A').replaceAll('Jo\u00e3o recebe', 'O convidado fict\u00edcio A recebe');
  return new Response(body, {status:response.status, headers:outHeaders});
}
