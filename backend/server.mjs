import http from 'node:http';
import { randomBytes, createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import * as oidc from 'openid-client';
import { openStore, resultForSubject } from './draw.mjs';

const random = () => randomBytes(32).toString('base64url');
const hash = value => createHash('sha256').update(value).digest('hex');
const escape = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const page = body => `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Amigo da onça</title><style>body{margin:0;background:#10201a;color:#f8f1e5;font:18px system-ui;line-height:1.6}main{max-width:36rem;margin:8vh auto;padding:24px}h1{font-family:Georgia;font-size:2.5rem}a,button{display:inline-block;background:#c9ad76;color:#10201a;padding:14px 20px;border:0;font-size:17px;font-weight:bold;border-radius:4px}form{margin:1.5em 0}.result{font-size:1.5rem;color:#f2d7a1}</style><main><h1>Amigo da onça</h1>${body}<p>Presente acima de R$ 50,00</p></main></html>`;

// Configuration injection is for tests; the production entry point below always
// discovers Google and never enables insecure requests.
export function createApp({ db, config, baseUrl, secure = true }) {
  const sessions = new Map();
  const origin = new URL(baseUrl).origin;
  const cookieName = secure ? '__Host-onca' : 'onca-test';
  const callback = new URL('/callback', origin).href;
  function setCookie(res, value, maxAge = 3600) {
    res.setHeader('Set-Cookie', `${cookieName}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure ? '; Secure' : ''}`);
  }
  function session(req) {
    const value = (req.headers.cookie || '').split(';').map(x => x.trim()).find(x => x.startsWith(`${cookieName}=`))?.slice(cookieName.length + 1);
    const entry = value && sessions.get(hash(value));
    if (!entry || entry.expires < Date.now()) { if (entry) sessions.delete(hash(value)); return null; }
    return entry;
  }
  function issue(res, entry) {
    for (const [key, value] of sessions) if (value.expires < Date.now()) sessions.delete(key);
    const id = random(); entry.expires = Date.now() + 3600000; sessions.set(hash(id), entry); setCookie(res, id);
  }
  function send(res, status, body) { res.writeHead(status, { 'Content-Type':'text/html; charset=utf-8' }); res.end(page(body)); }
  function redirect(res, path) { res.writeHead(303, { Location: path }); res.end(); }
  return http.createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store'); res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Content-Type-Options', 'nosniff'); res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'");
    const url = new URL(req.url, origin); const current = session(req);
    try {
      if (req.method === 'GET' && url.pathname === '/') {
        if (!current?.sub) return send(res, 200, '<p>Entre com sua conta Google para consultar seu resultado.</p><a href="/login">Entrar com Google</a>');
        const person = db.prepare('SELECT id FROM participants WHERE google_sub=?').get(current.sub);
        if (!person) return send(res, 200, `<p>Esta conta ainda não foi aprovada. Peça ao organizador para verificar sua conta pessoalmente.</p><form method="post" action="/request"><input type="hidden" name="csrf" value="${escape(current.csrf)}"><button>Solicitar aprovação</button></form>`);
        const result = resultForSubject(db, current.sub);
        return send(res, 200, result ? `<p>Você tirou:</p><p class="result">${escape(result)}</p>` : '<p>O sorteio ainda está fechado.</p>');
      }
      if (req.method === 'GET' && url.pathname === '/login') {
        const verifier = oidc.randomPKCECodeVerifier(), state = oidc.randomState(), nonce = oidc.randomNonce();
        issue(res, { verifier, state, nonce });
        const location = oidc.buildAuthorizationUrl(config, { redirect_uri: callback, scope:'openid', code_challenge: await oidc.calculatePKCECodeChallenge(verifier), code_challenge_method:'S256', state, nonce });
        return redirect(res, location.href);
      }
      if (req.method === 'GET' && url.pathname === '/callback') {
        if (!current?.verifier) return send(res, 400, '<p>Autenticação expirada. Tente novamente.</p>');
        // Consume before exchange to prevent replay, even on failure.
        const { verifier, state, nonce } = current; delete current.verifier; delete current.state; delete current.nonce;
        const tokens = await oidc.authorizationCodeGrant(config, url, { pkceCodeVerifier:verifier, expectedState:state, expectedNonce:nonce });
        const claims = tokens.claims();
        if (!Number.isFinite(claims?.exp) || claims.exp <= Math.floor(Date.now() / 1000)) throw new Error('expired token');
        const sub = claims.sub;
        if (typeof sub !== 'string' || !sub || sub.length > 255) throw new Error('invalid subject');
        current.expires = 0; issue(res, { sub, csrf:random() });
        return redirect(res, '/');
      }
      if (req.method === 'POST' && url.pathname === '/request') {
        if (!current?.sub || req.headers.origin !== origin) return send(res, 403, '<p>Solicitação inválida.</p>');
        let data = ''; for await (const chunk of req) { data += chunk; if (data.length > 1024) throw new Error('too large'); }
        if (new URLSearchParams(data).get('csrf') !== current.csrf) return send(res, 403, '<p>Solicitação inválida.</p>');
        if (db.prepare('SELECT opened FROM settings WHERE id=1').get().opened) return send(res, 403, '<p>O cadastro foi encerrado.</p>');
        db.prepare('INSERT OR IGNORE INTO pending_accounts(google_sub,created) VALUES (?,?)').run(current.sub, Date.now());
        return send(res, 200, '<p>Solicitação recebida. O organizador precisa verificar sua conta pessoalmente.</p>');
      }
      return send(res, 404, '<p>Página não encontrada.</p>');
    } catch { return send(res, 400, '<p>Não foi possível concluir. Tente novamente.</p>'); }
  });
}

async function main() {
  const { GOOGLE_CLIENT_ID, PUBLIC_ORIGIN, DATABASE_PATH, PORT = '3000', BIND_HOST = '127.0.0.1' } = process.env;
  const GOOGLE_CLIENT_SECRET = process.env.GOOGLE_CLIENT_SECRET_FILE ? readFileSync(process.env.GOOGLE_CLIENT_SECRET_FILE, 'utf8').trim() : process.env.GOOGLE_CLIENT_SECRET;
  if (!GOOGLE_CLIENT_ID || !GOOGLE_CLIENT_SECRET || !PUBLIC_ORIGIN || !DATABASE_PATH) throw new Error('Missing required configuration');
  if (!['127.0.0.1', '0.0.0.0'].includes(BIND_HOST)) throw new Error('Invalid bind host');
  const origin = new URL(PUBLIC_ORIGIN);
  if (origin.protocol !== 'https:' || origin.pathname !== '/' || origin.search || origin.hash || origin.username || origin.password) throw new Error('PUBLIC_ORIGIN must be an HTTPS origin');
  const config = await oidc.discovery(new URL('https://accounts.google.com'), GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, undefined, { execute:[oidc.enableNonRepudiationChecks] });
  const db = openStore(DATABASE_PATH);
  createApp({ db, config, baseUrl:origin.href }).listen(Number(PORT), BIND_HOST);
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main().catch(() => { console.error('Unable to start: check service configuration and connectivity.'); process.exitCode = 1; });
