DROP TRIGGER open_draw;

CREATE TRIGGER open_draw BEFORE UPDATE OF opened ON settings
WHEN OLD.opened=0 AND NEW.opened=1
BEGIN
  SELECT CASE WHEN
    (SELECT count(*) FROM draw_people)<2
    OR (SELECT count(*) FROM draw_people WHERE special=1)<>1
  THEN RAISE(ABORT,'participants missing') END;

  INSERT INTO draw_pairs(giver,recipient)
  SELECT id, coalesce(lead(id) OVER (ORDER BY ord),first_value(id) OVER (ORDER BY ord))
  FROM (SELECT id, random() AS ord FROM draw_people ORDER BY ord LIMIT -1);

  DELETE FROM pending_accounts;
END;
