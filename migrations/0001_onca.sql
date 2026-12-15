CREATE TABLE settings (id INTEGER PRIMARY KEY CHECK(id=1), opened INTEGER NOT NULL CHECK(opened IN (0,1)));
INSERT INTO settings VALUES (1,0);
CREATE TABLE participants (id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE, google_sub TEXT UNIQUE);
INSERT INTO participants(name) VALUES ('Fabiana'),('João'),('Júlia'),('Luciana'),('Vó Nelcinda'),('Arthur'),('Amanda'),('André'),('Pedro Henrique'),('Cris'),('Tiago Rosa'),('Fernando'),('Pablo'),('Lucas'),('Paulo');
CREATE TABLE pending_accounts (id INTEGER PRIMARY KEY, google_sub TEXT NOT NULL UNIQUE, created INTEGER NOT NULL);
CREATE TABLE assignments (giver INTEGER PRIMARY KEY REFERENCES participants(id), recipient INTEGER NOT NULL UNIQUE REFERENCES participants(id), CHECK(giver<>recipient));
CREATE TABLE sessions (id TEXT PRIMARY KEY, kind TEXT NOT NULL, sub TEXT, csrf TEXT, verifier TEXT, state TEXT, nonce TEXT, expires INTEGER NOT NULL);
CREATE TRIGGER participants_no_insert AFTER INSERT ON participants WHEN (SELECT opened FROM settings WHERE id=1)=1 BEGIN SELECT RAISE(ABORT,'closed for editing'); END;
CREATE TRIGGER participants_no_update AFTER UPDATE ON participants WHEN (SELECT opened FROM settings WHERE id=1)=1 BEGIN SELECT RAISE(ABORT,'closed for editing'); END;
CREATE TRIGGER participants_no_delete AFTER DELETE ON participants WHEN (SELECT opened FROM settings WHERE id=1)=1 BEGIN SELECT RAISE(ABORT,'closed for editing'); END;
CREATE TRIGGER pending_no_insert AFTER INSERT ON pending_accounts WHEN (SELECT opened FROM settings WHERE id=1)=1 BEGIN SELECT RAISE(ABORT,'closed for editing'); END;
CREATE TRIGGER assignments_no_update BEFORE UPDATE ON assignments BEGIN SELECT RAISE(ABORT,'immutable'); END;
CREATE TRIGGER assignments_no_delete BEFORE DELETE ON assignments BEGIN SELECT RAISE(ABORT,'immutable'); END;
CREATE TRIGGER assignments_no_insert AFTER INSERT ON assignments WHEN (SELECT opened FROM settings WHERE id=1)=1 BEGIN SELECT RAISE(ABORT,'immutable'); END;
CREATE TRIGGER settings_no_reopen BEFORE UPDATE ON settings WHEN OLD.opened=1 BEGIN SELECT RAISE(ABORT,'immutable'); END;
CREATE TRIGGER open_draw BEFORE UPDATE OF opened ON settings WHEN OLD.opened=0 AND NEW.opened=1 BEGIN
  SELECT CASE WHEN (SELECT count(*) FROM participants)<2 OR EXISTS(SELECT 1 FROM participants WHERE google_sub IS NULL) THEN RAISE(ABORT,'accounts not approved') END;
  INSERT INTO assignments(giver,recipient)
  SELECT id, coalesce(lead(id) OVER (ORDER BY ord),first_value(id) OVER (ORDER BY ord))
  FROM (SELECT id, random() AS ord FROM participants ORDER BY ord LIMIT -1);
  DELETE FROM pending_accounts;
END;
