// Local operator tool: run only on the private backend host, never as an HTTP endpoint.
import { readFileSync } from 'node:fs';
import { openStore, addParticipant, openDraw } from './draw.mjs';

const [command, ...args] = process.argv.slice(2);
if (!process.env.DATABASE_PATH) throw new Error('Set DATABASE_PATH to a private persistent database');
const db = openStore(process.env.DATABASE_PATH);
const isOpen = () => !!db.prepare('SELECT opened FROM settings WHERE id=1').get().opened;
function locked(fn) { db.exec('BEGIN IMMEDIATE'); try { if (isOpen()) throw new Error('draw is open'); fn(); db.exec('COMMIT'); } catch (error) { db.exec('ROLLBACK'); throw error; } }
try {
  if (command === 'init') locked(() => {
    if (db.prepare('SELECT COUNT(*) AS n FROM participants').get().n) throw new Error('list already exists');
    const people = JSON.parse(readFileSync(new URL('../src/data/public.json', import.meta.url))).participantes;
    for (const name of [...people, 'Paulo']) addParticipant(db, name);
    console.log('Lista inicial criada.');
  });
  else if (command === 'list') {
    for (const person of db.prepare('SELECT id,name,google_sub IS NOT NULL AS approved FROM participants ORDER BY id').all()) console.log(`${person.id}: ${person.name} — ${person.approved ? 'aprovado' : 'pendente'}`);
    console.log(`Solicitações pendentes: ${db.prepare('SELECT COUNT(*) AS n FROM pending_accounts').get().n}`);
  }
  else if (command === 'add') locked(() => { addParticipant(db, args.join(' ')); console.log('Participante adicionado.'); });
  else if (command === 'remove') locked(() => { const result = db.prepare('DELETE FROM participants WHERE id=?').run(Number(args[0])); if (result.changes !== 1) throw new Error('participant not found'); console.log('Participante removido.'); });
  else if (command === 'clear-requests') locked(() => { db.exec('DELETE FROM pending_accounts'); console.log('Solicitações descartadas.'); });
  else if (command === 'approve') locked(() => {
    // Approve only after clearing the queue and watching this participant sign
    // in and request approval in person. A name supplied by a visitor proves nothing.
    const requests = db.prepare('SELECT id,google_sub FROM pending_accounts').all();
    if (requests.length !== 1) throw new Error('expected exactly one pending request');
    const updated = db.prepare('UPDATE participants SET google_sub=? WHERE id=? AND google_sub IS NULL').run(requests[0].google_sub, Number(args[0]));
    if (updated.changes !== 1) throw new Error('participant unavailable');
    db.prepare('DELETE FROM pending_accounts WHERE id=?').run(requests[0].id);
    console.log('Conta aprovada.');
  });
  else if (command === 'open') console.log(openDraw(db) ? 'Sorteio aberto.' : 'Sorteio já estava aberto.');
  else throw new Error('Commands: init, list, add NAME, remove ID, clear-requests, approve ID, open');
} finally { db.close(); }
