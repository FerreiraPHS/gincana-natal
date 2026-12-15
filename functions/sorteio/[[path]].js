import * as oidc from 'openid-client';

const random = () => oidc.randomState();
const hash = async value => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))), b => b.toString(16).padStart(2,'0')).join('');
const escape = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const page = body => `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Amigo da onça</title><style>body{margin:0;background:#10201a;color:#f8f1e5;font:18px system-ui;line-height:1.6}main{max-width:36rem;margin:8vh auto;padding:24px}h1{font-family:Georgia;font-size:2.5rem}a,button{display:inline-block;background:#c9ad76;color:#10201a;padding:14px 20px;border:0;font-size:17px;font-weight:bold;border-radius:4px}form{margin:1.5em 0}.result{font-size:1.5rem;color:#f2d7a1}</style><main><h1>Amigo da onça</h1>${body}<p>Presente acima de R$ 50,00</p></main></html>`;
const headers = {'Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'"};
const html = (status, body) => new Response(page(body), {status,headers:{...headers,'Content-Type':'text/html; charset=utf-8'}});
const redirect = (location, cookie) => new Response(null,{status:303,headers:{...headers,Location:location,...(cookie ? {'Set-Cookie':cookie}: {})}});
const cookie = token => `__Host-onca=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=3600`;

export async function onRequest({request, env}) {
  const url = new URL(request.url);
  if (!env.DB || !env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET || !env.PUBLIC_ORIGIN || url.origin !== env.PUBLIC_ORIGIN || url.protocol !== 'https:') return html(503,'<p>Consulta indisponível. Tente mais tarde.</p>');
  const db = env.DB.withSession('first-primary');
  const token = (request.headers.get('cookie') || '').split(';').map(x=>x.trim()).find(x=>x.startsWith('__Host-onca='))?.slice(12);
  const sessionId = token ? await hash(token) : '';
  try {
    const current = sessionId ? await db.prepare('SELECT * FROM sessions WHERE id=? AND expires>?').bind(sessionId,Date.now()).first() : null;
    if (request.method === 'GET' && (url.pathname === '/sorteio' || url.pathname === '/sorteio/')) {
      if (current?.kind !== 'user') return html(200,'<p>Entre com sua conta Google para consultar seu resultado.</p><a href="/sorteio/login">Entrar com Google</a>');
      const user = await db.prepare('SELECT id FROM participants WHERE google_sub=?').bind(current.sub).first();
      if (!user) return html(200,`<p>Esta conta ainda não foi aprovada. Peça ao organizador para verificar sua conta pessoalmente.</p><form method="post" action="/sorteio/request"><input type="hidden" name="csrf" value="${escape(current.csrf)}"><button>Solicitar aprovação</button></form>`);
      const result = await db.prepare('SELECT r.name FROM participants g JOIN assignments a ON a.giver=g.id JOIN participants r ON r.id=a.recipient JOIN settings s ON s.id=1 AND s.opened=1 WHERE g.google_sub=?').bind(current.sub).first();
      return html(200,result ? `<p>Você tirou:</p><p class="result">${escape(result.name)}</p>` : '<p>O sorteio ainda está fechado.</p>');
    }
    if (request.method === 'GET' && url.pathname === '/sorteio/login') {
      const verifier=oidc.randomPKCECodeVerifier(), state=oidc.randomState(), nonce=oidc.randomNonce(), id=random();
      const config=await oidc.discovery(new URL('https://accounts.google.com'),env.GOOGLE_CLIENT_ID,env.GOOGLE_CLIENT_SECRET,undefined,{execute:[oidc.enableNonRepudiationChecks]});
      await db.batch([db.prepare('DELETE FROM sessions WHERE expires<?').bind(Date.now()),db.prepare('INSERT INTO sessions(id,kind,verifier,state,nonce,expires) VALUES (?,\'auth\',?,?,?,?)').bind(await hash(id),verifier,state,nonce,Date.now()+600000)]);
      const location=oidc.buildAuthorizationUrl(config,{redirect_uri:`${env.PUBLIC_ORIGIN}/sorteio/callback`,scope:'openid profile',code_challenge:await oidc.calculatePKCECodeChallenge(verifier),code_challenge_method:'S256',state,nonce});
      return redirect(location.href,cookie(id));
    }
    if (request.method === 'GET' && url.pathname === '/sorteio/callback') {
      const auth = await db.prepare("DELETE FROM sessions WHERE id=? AND kind='auth' AND expires>? RETURNING verifier,state,nonce").bind(sessionId,Date.now()).first();
      if (!auth) return html(400,'<p>Autenticação expirada. Tente novamente.</p>');
      const config=await oidc.discovery(new URL('https://accounts.google.com'),env.GOOGLE_CLIENT_ID,env.GOOGLE_CLIENT_SECRET,undefined,{execute:[oidc.enableNonRepudiationChecks]});
      const tokens=await oidc.authorizationCodeGrant(config,url,{pkceCodeVerifier:auth.verifier,expectedState:auth.state,expectedNonce:auth.nonce});
      const claims=tokens.claims();
      if (!Number.isFinite(claims?.exp) || claims.exp<=Math.floor(Date.now()/1000) || typeof claims.sub!=='string' || !claims.sub || claims.sub.length>255) throw new Error('invalid identity');
      const id=random(), csrf=random();
      await db.prepare("INSERT INTO sessions(id,kind,sub,csrf,expires) VALUES (?,'user',?,?,?)").bind(await hash(id),claims.sub,csrf,Date.now()+3600000).run();
      return redirect('/sorteio/',cookie(id));
    }
    if (request.method === 'POST' && url.pathname === '/sorteio/request') {
      const origin = request.headers.get('origin'), site = request.headers.get('sec-fetch-site');
      if (current?.kind !== 'user' || (origin && origin !== 'null' && origin !== env.PUBLIC_ORIGIN) || (site && site !== 'same-origin' && site !== 'none') || Number(request.headers.get('content-length') || 0)>1024) return html(403,'<p>Solicitação inválida.</p>');
      const body=await request.text(); if (body.length>1024 || new URLSearchParams(body).get('csrf')!==current.csrf) return html(403,'<p>Solicitação inválida.</p>');
      await db.prepare('INSERT OR IGNORE INTO pending_accounts(google_sub,created) SELECT ?,? WHERE (SELECT opened FROM settings WHERE id=1)=0').bind(current.sub,Date.now()).run();
      return html(200,'<p>Solicitação recebida. O organizador precisa verificar sua conta pessoalmente.</p>');
    }
    return html(404,'<p>Página não encontrada.</p>');
  } catch { return html(400,'<p>Não foi possível concluir. Tente novamente.</p>'); }
}
