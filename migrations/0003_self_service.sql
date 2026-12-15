ALTER TABLE sessions ADD COLUMN display_name TEXT;
ALTER TABLE sessions ADD COLUMN invite_digest TEXT;
CREATE TABLE draw_people (id INTEGER PRIMARY KEY, name TEXT NOT NULL COLLATE NOCASE UNIQUE, google_sub TEXT UNIQUE, special INTEGER NOT NULL DEFAULT 0 CHECK(special IN (0,1)));
INSERT INTO draw_people(name,google_sub) SELECT name,google_sub FROM participants WHERE name='Paulo' AND google_sub IS NOT NULL;
INSERT INTO draw_people(name,special) VALUES ('João (neto)',1);
CREATE TABLE draw_invite (id INTEGER PRIMARY KEY CHECK(id=1), digest TEXT NOT NULL);
CREATE TABLE draw_pairs (giver INTEGER PRIMARY KEY REFERENCES draw_people(id), recipient INTEGER NOT NULL UNIQUE REFERENCES draw_people(id), CHECK(giver<>recipient));
CREATE TRIGGER draw_people_insert BEFORE INSERT ON draw_people WHEN (SELECT opened FROM settings WHERE id=1)=1 BEGIN SELECT RAISE(ABORT,'registration closed'); END;
CREATE TRIGGER draw_people_update BEFORE UPDATE ON draw_people BEGIN SELECT RAISE(ABORT,'immutable'); END;
CREATE TRIGGER draw_people_delete BEFORE DELETE ON draw_people WHEN (SELECT opened FROM settings WHERE id=1)=1 OR OLD.special=1 OR OLD.google_sub=(SELECT google_sub FROM participants WHERE name='Paulo') BEGIN SELECT RAISE(ABORT,'immutable'); END;
CREATE TRIGGER draw_pairs_update BEFORE UPDATE ON draw_pairs BEGIN SELECT RAISE(ABORT,'immutable'); END;
CREATE TRIGGER draw_pairs_delete BEFORE DELETE ON draw_pairs BEGIN SELECT RAISE(ABORT,'immutable'); END;
CREATE TRIGGER draw_pairs_insert BEFORE INSERT ON draw_pairs WHEN (SELECT opened FROM settings WHERE id=1)=1 BEGIN SELECT RAISE(ABORT,'immutable'); END;
DROP TRIGGER open_draw;
CREATE TRIGGER open_draw BEFORE UPDATE OF opened ON settings WHEN OLD.opened=0 AND NEW.opened=1 BEGIN
 SELECT CASE WHEN (SELECT count(*) FROM draw_people)<2 OR (SELECT count(*) FROM draw_people WHERE special=1)<>1 OR NOT EXISTS(SELECT 1 FROM draw_people WHERE google_sub=(SELECT google_sub FROM participants WHERE name='Paulo')) THEN RAISE(ABORT,'participants missing') END;
 INSERT INTO draw_pairs(giver,recipient) SELECT id, coalesce(lead(id) OVER (ORDER BY ord),first_value(id) OVER (ORDER BY ord)) FROM (SELECT id, random() AS ord FROM draw_people ORDER BY ord LIMIT -1);
 DELETE FROM pending_accounts;
END;
