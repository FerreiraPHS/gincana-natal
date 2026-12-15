// Private persistence primitives. This module deliberately exposes no HTTP API.
import { DatabaseSync } from 'node:sqlite';
import { randomInt } from 'node:crypto';

export function openStore(filename) {
  const db = new DatabaseSync(filename);
  db.exec(`PRAGMA foreign_keys=ON; PRAGMA busy_timeout=10000;
    CREATE TABLE IF NOT EXISTS settings (id INTEGER PRIMARY KEY CHECK(id=1), opened INTEGER NOT NULL CHECK(opened IN (0,1)));
    INSERT OR IGNORE INTO settings VALUES (1,0);
    CREATE TABLE IF NOT EXISTS participants (id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE, google_sub TEXT UNIQUE);
    CREATE TABLE IF NOT EXISTS pending_accounts (id INTEGER PRIMARY KEY, google_sub TEXT NOT NULL UNIQUE, created INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS assignments (
      giver INTEGER PRIMARY KEY REFERENCES participants(id),
      recipient INTEGER NOT NULL UNIQUE REFERENCES participants(id),
      CHECK(giver <> recipient)
    );
    CREATE TRIGGER IF NOT EXISTS no_participant_insert AFTER INSERT ON participants
      WHEN (SELECT opened FROM settings WHERE id=1)=1 BEGIN SELECT RAISE(ABORT,'draw is open'); END;
    CREATE TRIGGER IF NOT EXISTS no_pending_insert AFTER INSERT ON pending_accounts
      WHEN (SELECT opened FROM settings WHERE id=1)=1 BEGIN SELECT RAISE(ABORT,'draw is open'); END;
    CREATE TRIGGER IF NOT EXISTS no_participant_update AFTER UPDATE ON participants
      WHEN (SELECT opened FROM settings WHERE id=1)=1 BEGIN SELECT RAISE(ABORT,'draw is open'); END;
    CREATE TRIGGER IF NOT EXISTS no_participant_delete AFTER DELETE ON participants
      WHEN (SELECT opened FROM settings WHERE id=1)=1 BEGIN SELECT RAISE(ABORT,'draw is open'); END;
    CREATE TRIGGER IF NOT EXISTS no_assignment_update BEFORE UPDATE ON assignments
      BEGIN SELECT RAISE(ABORT,'immutable assignment'); END;
    CREATE TRIGGER IF NOT EXISTS no_assignment_delete BEFORE DELETE ON assignments
      BEGIN SELECT RAISE(ABORT,'immutable assignment'); END;
    CREATE TRIGGER IF NOT EXISTS no_assignment_insert AFTER INSERT ON assignments
      WHEN (SELECT opened FROM settings WHERE id=1)=1 BEGIN SELECT RAISE(ABORT,'draw is open'); END;
    CREATE TRIGGER IF NOT EXISTS no_reopen BEFORE UPDATE ON settings
      WHEN OLD.opened=1 BEGIN SELECT RAISE(ABORT,'draw is open'); END;`);
  return db;
}

function transaction(db, operation) {
  db.exec('BEGIN IMMEDIATE');
  try { const result = operation(); db.exec('COMMIT'); return result; }
  catch (error) { db.exec('ROLLBACK'); throw error; }
}

// The operator must first verify the Google account out of band. A submitted
// name is never an authentication credential.
export function addParticipant(db, name) {
  if (typeof name !== 'string' || !name.trim() || name.length > 100 || /[\p{Cc}\p{Cf}]/u.test(name)) throw new Error('invalid name');
  db.prepare('INSERT INTO participants(name) VALUES (?)').run(name.trim().normalize('NFC'));
}

export function bindVerifiedSubject(db, participantId, sub) {
  if (typeof sub !== 'string' || !sub || sub.length > 255) throw new Error('invalid subject');
  const result = db.prepare('UPDATE participants SET google_sub=? WHERE id=? AND google_sub IS NULL').run(sub, participantId);
  if (result.changes !== 1) throw new Error('participant unavailable');
}

export function openDraw(db) {
  return transaction(db, () => {
    if (db.prepare('SELECT opened FROM settings WHERE id=1').get().opened) return false;
    const people = db.prepare('SELECT id, google_sub FROM participants ORDER BY id').all();
    if (people.length < 2 || people.some(person => !person.google_sub)) throw new Error('participants must have verified accounts');
    let recipients;
    do {
      recipients = people.map(person => person.id);
      for (let i = recipients.length - 1; i > 0; i--) {
        const j = randomInt(i + 1); [recipients[i], recipients[j]] = [recipients[j], recipients[i]];
      }
    } while (recipients.some((id, index) => id === people[index].id));
    const insert = db.prepare('INSERT INTO assignments(giver,recipient) VALUES (?,?)');
    people.forEach((person, index) => insert.run(person.id, recipients[index]));
    db.exec('DELETE FROM pending_accounts');
    db.prepare('UPDATE settings SET opened=1 WHERE id=1').run();
    return true;
  });
}

// Caller must supply only the subject from a successfully validated ID token.
export function resultForSubject(db, sub) {
  if (typeof sub !== 'string' || !sub) return null;
  return db.prepare(`SELECT recipient.name AS name FROM participants AS giver
    JOIN assignments ON assignments.giver=giver.id
    JOIN participants AS recipient ON recipient.id=assignments.recipient
    JOIN settings ON settings.id=1 AND settings.opened=1
    WHERE giver.google_sub=?`).get(sub)?.name ?? null;
}
