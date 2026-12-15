import { isRehearsalCallback, runRehearsal } from '../_shared/ensaio.js';
import * as oidc from 'openid-client';

const random = () => oidc.randomState();
const hash = async value => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))), b => b.toString(16).padStart(2,'0')).join('');
const escape = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const page = (body, metadata = '') => `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Amigo da Onça | Gincana de Natal</title><link rel="icon" type="image/png" href="/gincana-natal-icon.png">${metadata}<style>
*{box-sizing:border-box}body{margin:0;background:#0b201a;color:#fbf3e2;font:18px/1.55 system-ui,sans-serif;background-image:radial-gradient(circle at 12% 10%,#c8aa6c44 1px,transparent 2px),radial-gradient(circle at 85% 20%,#fff8 1px,transparent 2px);background-size:90px 90px,120px 120px}main{max-width:680px;margin:4vh auto;padding:clamp(24px,6vw,56px);background:#17362a;border:1px solid #c9a765;outline:1px solid #7d2433;outline-offset:-10px;box-shadow:0 20px 60px #0006}h1{font:500 clamp(2.6rem,8vw,4rem)/1.05 Georgia,serif;margin:.3em 0;color:#f7e4ba}h2{font:1.6rem Georgia,serif;color:#f2d7a1}.eyebrow{font-size:.8rem;letter-spacing:.18em;color:#dfc085;font-weight:700}.gift{font-size:2rem}a,button{display:inline-block;background:#d4b579;color:#14271c;padding:14px 22px;border:0;font:700 1rem system-ui;border-radius:4px;cursor:pointer;text-decoration:none;min-height:50px}a.back,a.secondary,button.secondary{background:transparent;color:#f1d9a6;border:1px solid #b89a64}a.back{margin-top:2rem}button:hover,a:hover{filter:brightness(1.15)}:focus-visible{outline:3px solid #fff;outline-offset:4px}form{margin:1.5em 0}.session{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:.65rem;margin:1.15em 0;padding-bottom:1em;border-bottom:1px solid #a98d5b}.session span{overflow-wrap:anywhere}textarea{width:100%;min-height:240px;padding:12px;font:16px/1.5 system-ui;border:2px solid #c9a765;border-radius:4px}#invite-link{display:block;width:100%;padding:12px;margin-bottom:12px;border:1px solid #c9a765;border-radius:4px;font:inherit}label{display:block;font-weight:700;margin-bottom:8px}.result{font:2rem Georgia,serif;color:#f4d99c;overflow-wrap:anywhere}.result-card{margin:1.35rem 0;padding:clamp(18px,5vw,32px);background:#f7e4ba;color:#14271c;border:2px solid #c9a765;border-radius:8px}.result-card h2,.result-card h3{margin:0;color:inherit;font:700 1.125rem/1.4 system-ui,sans-serif}.result-card .result{margin:.4em 0;font:700 clamp(1.9rem,7vw,3rem)/1.12 Georgia,serif;color:inherit}.result-card p:last-child{margin-bottom:0}.note{color:#d4d9c9}small{color:#d4d9c9}hr{border:0;border-top:1px solid #a98d5b;margin:2em 0}</style><main><span class="gift" aria-hidden="true">&#10022;</span><p class="eyebrow">GINCANA DE NATAL</p><h1>Amigo da Onça</h1>${body}<hr><small>Presente acima de R$ 50,00</small><br><a class="back" href="/">&#8592; Voltar para a gincana</a></main></html>`;
const headers = {'Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Content-Security-Policy':"default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'"};
const renderPage = (status, body, invitePage = false, metadata = '') => new Response(page(body, metadata), {status,headers:{...headers,...(invitePage ? {'Content-Security-Policy':headers['Content-Security-Policy'].replace("form-action 'self'","form-action 'self' https://accounts.google.com")} : {}),'Content-Type':'text/html; charset=utf-8'}});
const redirect = (location, cookie) => new Response(null,{status:303,headers:{...headers,Location:location,...(cookie ? {'Set-Cookie':cookie}: {})}});
const cookie = (token, maxAge = 3600) => `__Host-onca=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;

export async function onRequest({request, env}) {
  const url = new URL(request.url);
  if (!env.__ENSAIO_INTERNAL && request.method === 'GET' && url.pathname === '/sorteio/callback' && await isRehearsalCallback({request, env})) return runRehearsal({request, env}, onRequest, true);
  if (!env.DB || !env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET || !env.PUBLIC_ORIGIN || url.origin !== env.PUBLIC_ORIGIN || url.protocol !== 'https:') return renderPage(503,'<p>Consulta indisponível. Tente mais tarde.</p>');
  const db = env.DB.withSession('first-primary');
  const token = (request.headers.get('cookie') || '').split(';').map(x=>x.trim()).find(x=>x.startsWith('__Host-onca='))?.slice(12);
  const sessionId = token ? await hash(token) : '';
  const invitationMetadata = request.method === 'GET' && url.pathname === '/sorteio/convite' && !env.__ENSAIO_INTERNAL
    ? `<meta name="robots" content="noindex,nofollow">
      <meta property="og:type" content="website">
      <meta property="og:locale" content="pt_BR">
      <meta property="og:title" content="Convite para o Amigo da Onça">
      <meta property="og:description" content="Participe do Amigo da Onça da Gincana de Natal 2026.">
      <meta property="og:url" content="${escape(url.origin)}/sorteio/convite">
      <meta property="og:image" content="${escape(url.origin)}/gincana-natal-2026-compartilhar.jpg">
      <meta property="og:image:type" content="image/jpeg">
      <meta property="og:image:width" content="1200">
      <meta property="og:image:height" content="630">
      <meta property="og:image:alt" content="Gincana de Natal 2026, com estrela dourada e presentes de Natal">
      <meta name="twitter:card" content="summary_large_image">`
    : '';
  let accountBar = '';
  const html = (status, body, invitePage = false) => renderPage(status, accountBar + body, invitePage, invitationMetadata);
  try {
    const current = sessionId ? await db.prepare('SELECT * FROM sessions WHERE id=? AND expires>?').bind(sessionId,Date.now()).first() : null;
    const person = current?.kind === 'user' ? await db.prepare('SELECT id,name FROM draw_people WHERE google_sub=?').bind(current.sub).first() : null;
    const organizer = current?.kind === 'user' && !!(await db.prepare("SELECT id FROM participants WHERE name='Paulo' AND google_sub=?").bind(current.sub).first());
    const csrfInput = `<input type="hidden" name="csrf" value="${escape(current?.csrf || '')}">`;
    if (current?.kind === 'user') {
      const accountName = escape(current.display_name || person?.name || 'Conta Google');
      accountBar = `<form class="session" method="post" action="/sorteio/logout">${csrfInput}<span>Conectado como <strong>${accountName}</strong></span><button class="secondary" type="submit">Sair</button></form>`;
    }
    const revealButton = label => `<form method="post" action="/sorteio/reveal">${csrfInput}<button>${label}</button></form>`;
    const settings = await db.prepare('SELECT opened FROM settings WHERE id=1').first();
    if (request.method === 'GET' && url.pathname === '/sorteio/convite') {
      if (settings.opened) {
        return html(200,'<h2>Inscrições encerradas</h2><p>Quem já se inscreveu pode entrar para ver o resultado.</p><a href="/sorteio/">Ir para o sorteio</a>');
      }
      return html(200,`
        <h2>Inscrição no Amigo da Onça</h2>
        <form method="post" action="/sorteio/login">
          <input type="hidden" name="invite" id="invite">
          <button id="join" disabled>Entrar com Google</button>
        </form>
        <form id="paste-invite">
          <p id="invalid" role="status">Abra ou cole o link completo do convite enviado no grupo da família.</p>
          <label for="invite-link">Link do convite</label>
          <input type="url" id="invite-link" required autocomplete="off" autocapitalize="off" spellcheck="false">
          <button type="submit" class="secondary">Usar convite</button>
        </form>
        <p><a class="secondary" href="/sorteio/">Já me inscrevi</a></p>
        <script>
          const join = document.getElementById('join');
          const invite = document.getElementById('invite');
          const paste = document.getElementById('paste-invite');
          const message = document.getElementById('invalid');
          const codeFrom = link => /^[A-Za-z0-9_-]{43}$/.test(link.hash.slice(1)) ? link.hash.slice(1) : '';
          function useInvite(code) {
            invite.value = code;
            join.disabled = false;
            paste.hidden = true;
          }

          const initial = codeFrom(location);
          history.replaceState(null, '', location.pathname);
          if (initial) useInvite(initial);

          paste.addEventListener('submit', event => {
            event.preventDefault();
            try {
              const link = new URL(document.getElementById('invite-link').value.trim());
              const code = codeFrom(link);
              if (link.origin === location.origin && link.pathname === location.pathname && !link.username && !link.password && code) {
                useInvite(code);
                join.focus();
                return;
              }
            } catch {}
            message.textContent = 'Confira se você copiou o link completo do convite do grupo.';
          });
        </script>`,true);
    }
    if (request.method === 'GET' && (url.pathname === '/sorteio' || url.pathname === '/sorteio/')) {
      if (current?.kind !== 'user') return html(200,'<p>Entre para acompanhar seu sorteio.</p><a href="/sorteio/login">Entrar com Google</a><p class="note">Para se inscrever, use o convite compartilhado por Paulo.</p>');
      const adminLink=organizer ? '<p><a class="secondary" href="/sorteio/admin">Painel do organizador</a></p>' : '';
      if (!person) {
        if (settings.opened) return html(200,'<h2>Inscrições encerradas</h2><p>O sorteio já foi aberto e não aceita novas inscrições.</p>');
        if (!current.invite_digest || !(await db.prepare('SELECT id FROM draw_invite WHERE id=1 AND digest=?').bind(current.invite_digest).first())) return html(200,`<p>Para se inscrever, abra um convite válido de Paulo e entre novamente com Google.</p>${adminLink}`);
        return html(200,`<h2>Participe do sorteio</h2><p>Seu nome no Google: <strong>${escape(current.display_name || '')}</strong></p><form method="post" action="/sorteio/request">${csrfInput}<button>Confirmar participação</button></form>${adminLink}`);
      }
      if (!settings.opened) return html(200,`<h2>Olá, ${escape(person.name)}!</h2><p>Você está participando. O sorteio ainda está fechado; volte depois que Paulo abrir.</p>${adminLink}`);
      return html(200,`<h2>Olá, ${escape(person.name)}!</h2><p>O sorteio está aberto.</p>${revealButton("Revelar quem eu tirei")}${adminLink}`);
    }
    if (request.method === 'GET' && url.pathname === '/sorteio/admin/') return redirect('/sorteio/admin');
    if (request.method === 'GET' && url.pathname === '/sorteio/admin') {
      if (!organizer) {
        const loginLink = '<p><a href="/sorteio/login?destino=painel">Entrar com Google</a></p>';
        if (current?.kind !== 'user') {
          return html(200, '<h2>Painel do organizador</h2><p>Entre com a conta Google de organizador.</p>' + loginLink);
        }
        return html(403, '<h2>Acesso restrito ao organizador</h2><p>Para continuar, escolha a conta Google de organizador.</p>' + loginLink);
      }
      const people=(await db.prepare('SELECT id,name,special,google_sub FROM draw_people ORDER BY name').all()).results;
      let body='<h2>Painel do organizador</h2>';
      if (!settings.opened) {
        const active=await db.prepare('SELECT id FROM draw_invite WHERE id=1').first();
        body+=`<p>Compartilhe o link privado com a família. Quem tiver o link pode se inscrever; ele não comprova participação no grupo.</p><form method="post" action="/sorteio/admin/invite">${csrfInput}<button>Gerar novo convite</button></form><p>${active?'Há um convite ativo. Gerar outro revoga o anterior.':'Nenhum convite ativo.'}</p>${active?`<form method="post" action="/sorteio/admin/revoke">${csrfInput}<button>Revogar convite</button></form>`:''}<h2>Inscritos</h2>`;
        for (const p of people) body+=`<p>${escape(p.name)}${!p.special && p.google_sub!==current.sub ? ` <form method="post" action="/sorteio/admin/remove">${csrfInput}<input type="hidden" name="id" value="${p.id}"><button>Remover inscrição</button></form>` : ''}</p>`;
        body+=`<p>Ao abrir, a lista é congelada e os pares são gerados uma única vez. João recebe o único nome restante para presentear; o resultado dele aparece apenas aqui.</p><form method="post" action="/sorteio/admin/open">${csrfInput}<button>Abrir sorteio</button></form>`;
      } else {
        const joao=await db.prepare("SELECT j.name AS giver_name,r.name FROM draw_people j JOIN draw_pairs a ON a.giver=j.id JOIN draw_people r ON r.id=a.recipient WHERE j.special=1").first();
        body+='<p>O sorteio está aberto.</p>';
        if (person) body+=revealButton('Ver quem eu tirei');
        if (joao) body+=`<section class="result-card" aria-labelledby="special-result"><h3 id="special-result">Quem ${escape(joao.giver_name)} vai presentear</h3><p class="result">${escape(joao.name)}</p><p>Conte esse resultado apenas a ${escape(joao.giver_name)}.</p></section>`;
      }
      return html(200,body+'<p><a class="secondary" href="/sorteio/">Voltar ao sorteio</a></p>');
    }
    if ((request.method === 'GET' || request.method === 'POST') && url.pathname === '/sorteio/login') {
      let inviteDigest=null;
      if (request.method === 'POST') { const raw=await request.text(); const secret=new URLSearchParams(raw).get('invite') || ''; if (raw.length>1024 || !/^[A-Za-z0-9_-]{43}$/.test(secret)) return html(400,'<p>Convite inválido.</p>'); inviteDigest=await hash(secret); if (!(await db.prepare('SELECT id FROM draw_invite WHERE id=1 AND digest=?').bind(inviteDigest).first())) return html(403,'<p>Este convite foi revogado ou é inválido.</p>'); }
      const adminLogin = request.method === 'GET' && url.searchParams.get('destino') === 'painel';
      const state = oidc.randomState() + (adminLogin ? '.admin' : '');
      const verifier=oidc.randomPKCECodeVerifier(), nonce=oidc.randomNonce(), id=random();
      const config=await oidc.discovery(new URL('https://accounts.google.com'),env.GOOGLE_CLIENT_ID,env.GOOGLE_CLIENT_SECRET,undefined,{execute:[oidc.enableNonRepudiationChecks]});
      await db.batch([db.prepare('DELETE FROM sessions WHERE expires<?').bind(Date.now()),db.prepare('INSERT INTO sessions(id,kind,verifier,state,nonce,expires,invite_digest) VALUES (?,\'auth\',?,?,?,?,?)').bind(await hash(id),verifier,state,nonce,Date.now()+600000,inviteDigest)]);
      const location=oidc.buildAuthorizationUrl(config,{redirect_uri:`${env.PUBLIC_ORIGIN}/sorteio/callback`,scope:'openid profile',prompt:'select_account',code_challenge:await oidc.calculatePKCECodeChallenge(verifier),code_challenge_method:'S256',state,nonce});
      return redirect(location.href,cookie(id));
    }
    if (request.method === 'GET' && url.pathname === '/sorteio/callback') {
      const auth = await db.prepare("DELETE FROM sessions WHERE id=? AND kind='auth' AND expires>? RETURNING verifier,state,nonce,invite_digest").bind(sessionId,Date.now()).first();
      if (!auth) return html(400,'<p>Autenticação expirada. Tente novamente.</p>');
      const config=await oidc.discovery(new URL('https://accounts.google.com'),env.GOOGLE_CLIENT_ID,env.GOOGLE_CLIENT_SECRET,undefined,{execute:[oidc.enableNonRepudiationChecks]});
      const tokens=await oidc.authorizationCodeGrant(config,url,{pkceCodeVerifier:auth.verifier,expectedState:auth.state,expectedNonce:auth.nonce});
      const claims=tokens.claims();
      if (!Number.isFinite(claims?.exp) || claims.exp<=Math.floor(Date.now()/1000) || typeof claims.sub!=='string' || !claims.sub || claims.sub.length>255) throw new Error('invalid identity');
      const id=random(), csrf=random();
      const displayName=typeof claims.name==='string' ? claims.name.trim().replace(/\s+/g,' ') : '';
      await db.prepare("INSERT INTO sessions(id,kind,sub,csrf,expires,display_name,invite_digest) VALUES (?,'user',?,?,?,?,?)").bind(await hash(id),claims.sub,csrf,Date.now()+3600000,displayName,auth.invite_digest).run();
      const destination = auth.state.endsWith('.admin') ? '/sorteio/admin' : '/sorteio/';
      return redirect(destination,cookie(id));
    }
    if (request.method === 'POST') {
      const origin=request.headers.get('origin'), site=request.headers.get('sec-fetch-site');
      if (current?.kind !== 'user' || (origin && origin !== 'null' && origin !== env.PUBLIC_ORIGIN) || (site && site !== 'same-origin' && site !== 'none') || Number(request.headers.get('content-length') || 0)>16384) return html(403,'<p>Solicitação inválida.</p>');
      const raw=await request.text(); if (raw.length>16384) return html(403,'<p>Solicitação inválida.</p>');
      const body=new URLSearchParams(raw); if (body.get('csrf')!==current.csrf) return html(403,'<p>Solicitação inválida.</p>');
      if (url.pathname === '/sorteio/logout') {
        await db.prepare("DELETE FROM sessions WHERE id=? AND kind='user'").bind(sessionId).run();
        return redirect('/sorteio/',cookie('',0));
      }
      if (url.pathname === '/sorteio/request') {
        if (person) return redirect('/sorteio/');
        if (settings.opened) return html(403,'<p>Inscrições encerradas. O sorteio já foi aberto.</p>');
        if (!current.invite_digest || !current.display_name || current.display_name.length>80 || /[<>\x00-\x1f]/.test(current.display_name)) return html(400,'<p>Nome Google inválido ou convite ausente.</p>');
        const added=await db.prepare("INSERT INTO draw_people(name,google_sub) SELECT ?,? WHERE (SELECT opened FROM settings WHERE id=1)=0 AND EXISTS(SELECT 1 FROM draw_invite WHERE id=1 AND digest=?) ON CONFLICT DO NOTHING RETURNING id").bind(current.display_name,current.sub,current.invite_digest).first();
        if (!added) return html(403,'<p>Inscrição indisponível: convite revogado, nome já utilizado ou inscrições encerradas. Procure Paulo.</p>');
        return redirect('/sorteio/');
      }
      if (url.pathname === '/sorteio/reveal') {
        if (!person || !settings.opened) return html(403,'<p>O sorteio ainda não está disponível.</p>');
        const result=await db.prepare('SELECT r.name FROM draw_pairs a JOIN draw_people r ON r.id=a.recipient WHERE a.giver=?').bind(person.id).first();
        return html(200,`<section class="result-card" aria-labelledby="own-result"><h2 id="own-result">Você tirou</h2><p class="result">${escape(result.name)}</p><p>É para essa pessoa que você vai comprar o presente. Guarde o segredo!</p></section><a class="secondary" href="/sorteio/">Voltar</a>`);
      }
      if (url.pathname.startsWith('/sorteio/admin/')) {
        if (!organizer) return html(403,'<p>Acesso restrito ao organizador.</p>');
        if (url.pathname === '/sorteio/admin/open') {
          const opened=await db.prepare('UPDATE settings SET opened=1 WHERE id=1 AND opened=0 RETURNING opened').first();
          return opened ? redirect('/sorteio/admin') : html(400,'<p>O sorteio já foi aberto.</p>');
        }
        if (url.pathname === '/sorteio/admin/invite') {
          if (settings.opened) return html(403,'<p>Inscrições encerradas.</p>');
          const secret=random(), digest=await hash(secret);
          await db.prepare('INSERT INTO draw_invite(id,digest) SELECT 1,? WHERE (SELECT opened FROM settings WHERE id=1)=0 ON CONFLICT(id) DO UPDATE SET digest=excluded.digest').bind(digest).run();
          return html(200,`<h2>Convite privado</h2><p>Copie e compartilhe o link apenas com quem deve participar. Ele não será mostrado novamente.</p><p class="result">${escape(env.PUBLIC_ORIGIN)}/sorteio/convite#${escape(secret)}</p><p>Qualquer pessoa com o link pode se inscrever. Você pode revogá-lo no painel.</p><a class="secondary" href="/sorteio/admin">Voltar ao painel</a>`);
        }
        if (url.pathname === '/sorteio/admin/revoke') { if (settings.opened) return html(403,'<p>Inscrições encerradas.</p>'); await db.prepare('DELETE FROM draw_invite WHERE id=1').run(); return redirect('/sorteio/admin'); }
        if (url.pathname === '/sorteio/admin/remove') { if (settings.opened) return html(403,'<p>Inscrições encerradas.</p>'); await db.prepare('DELETE FROM draw_people WHERE id=? AND special=0 AND google_sub<>?').bind(Number(body.get('id')),current.sub).run(); return redirect('/sorteio/admin'); }

      }
    }
    return html(404,'<p>Página não encontrada.</p>');
  } catch { return html(400,'<p>Não foi possível concluir. Tente novamente.</p>'); }
}
