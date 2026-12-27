/**
 * Automatic draft -> storefront sync + change log, enforced in the DATABASE.
 *
 * Why in the database: books are changed from many places (Cover Review buttons, rename, finalize cover,
 * regenerate, scripts, repair jobs). A rule that lives in each button gets forgotten; a trigger cannot be.
 *
 * What it does (every UPDATE on draft_ebooks touching title / cover_url / background_url / status / content):
 *   1. Writes a row to book_change_log (what changed, old -> new, when).
 *   2. If the draft is published and its title or cover changed, updates the linked storefront book
 *      (books.title, books.cover_url) and links books.source_draft_id to the draft.
 *
 * It never touches the LIVE site — the live site gets the same behaviour only when this code is deployed
 * there (it installs itself at startup, idempotently). Pushing content to live stays an explicit action.
 */
import pg from "pg";

const FUNCTION_SQL = `
CREATE OR REPLACE FUNCTION ebg_sync_draft_to_catalog() RETURNS trigger AS $$
DECLARE
  n integer;
  title_changed boolean := NEW.title IS DISTINCT FROM OLD.title;
  cover_changed boolean := NEW.cover_url IS DISTINCT FROM OLD.cover_url;
BEGIN
  IF title_changed THEN
    INSERT INTO book_change_log(draft_id, field, old_value, new_value) VALUES (NEW.id, 'title', OLD.title, NEW.title);
  END IF;
  IF cover_changed THEN
    INSERT INTO book_change_log(draft_id, field, old_value, new_value) VALUES (NEW.id, 'cover_url', OLD.cover_url, NEW.cover_url);
  END IF;
  IF NEW.background_url IS DISTINCT FROM OLD.background_url THEN
    INSERT INTO book_change_log(draft_id, field, old_value, new_value) VALUES (NEW.id, 'background_url', OLD.background_url, NEW.background_url);
  END IF;
  IF NEW.status IS DISTINCT FROM OLD.status THEN
    INSERT INTO book_change_log(draft_id, field, old_value, new_value) VALUES (NEW.id, 'status', OLD.status, NEW.status);
  END IF;
  IF NEW.content IS DISTINCT FROM OLD.content THEN
    INSERT INTO book_change_log(draft_id, field, old_value, new_value)
    VALUES (NEW.id, 'content',
            'len=' || COALESCE(length(OLD.content), 0) || ' md5=' || COALESCE(md5(OLD.content), '-'),
            'len=' || COALESCE(length(NEW.content), 0) || ' md5=' || COALESCE(md5(NEW.content), '-'));
  END IF;

  IF NEW.status = 'published' AND (title_changed OR cover_changed) THEN
    UPDATE books b SET
      title = CASE WHEN title_changed THEN NEW.title ELSE b.title END,
      cover_url = CASE WHEN NEW.cover_url IS NOT NULL AND btrim(NEW.cover_url) <> '' THEN NEW.cover_url ELSE b.cover_url END,
      source_draft_id = NEW.id
    WHERE b.source_draft_id = NEW.id
      AND (
        lower(btrim(b.title)) = lower(btrim(OLD.title))
        OR lower(btrim(b.title)) = lower(btrim(NEW.title))
      );
    GET DIAGNOSTICS n = ROW_COUNT;
    IF n = 0 THEN
      UPDATE books b SET
        title = CASE WHEN title_changed THEN NEW.title ELSE b.title END,
        cover_url = CASE WHEN NEW.cover_url IS NOT NULL AND btrim(NEW.cover_url) <> '' THEN NEW.cover_url ELSE b.cover_url END,
        source_draft_id = NEW.id
      WHERE b.source_draft_id IS NULL
        AND lower(btrim(b.title)) = lower(btrim(OLD.title))
        AND (
          SELECT COUNT(*) FROM books other
          WHERE other.source_draft_id IS NULL
            AND lower(btrim(other.title)) = lower(btrim(OLD.title))
        ) = 1;
      GET DIAGNOSTICS n = ROW_COUNT;
    END IF;
    IF n > 0 THEN
      INSERT INTO book_change_log(draft_id, field, old_value, new_value)
      VALUES (NEW.id, 'storefront_synced',
              NULL,
              CASE WHEN title_changed AND cover_changed THEN 'title+cover' WHEN title_changed THEN 'title' ELSE 'cover' END || ' -> ' || n || ' catalog book(s)');
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
`;

export async function ensureBookSyncTrigger(): Promise<void> {
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS book_change_log (
        id serial PRIMARY KEY,
        draft_id integer NOT NULL,
        field text NOT NULL,
        old_value text,
        new_value text,
        changed_at timestamp NOT NULL DEFAULT now()
      )`);
    await client.query(`CREATE INDEX IF NOT EXISTS book_change_log_draft_idx ON book_change_log (draft_id, changed_at DESC)`);
    await client.query(FUNCTION_SQL);
    await client.query(`DROP TRIGGER IF EXISTS ebg_sync_draft_to_catalog_trg ON draft_ebooks`);
    await client.query(`
      CREATE TRIGGER ebg_sync_draft_to_catalog_trg
      AFTER UPDATE OF title, cover_url, background_url, status, content ON draft_ebooks
      FOR EACH ROW EXECUTE FUNCTION ebg_sync_draft_to_catalog()`);
    console.log("[Startup] Book sync trigger + change log installed");
  } finally {
    await client.end();
  }
}
