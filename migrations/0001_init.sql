-- The second brain: everything captured is a note. Tasks are notes with
-- kind = 'task'. Soft-deleted with deleted_at, never removed.
CREATE TABLE notes (
  id INTEGER PRIMARY KEY,
  kind TEXT NOT NULL DEFAULT 'note',      -- note | task | journal | idea | link
  body TEXT NOT NULL,
  tags TEXT NOT NULL DEFAULT '',          -- space-separated, lowercase, no '#'
  due TEXT,                               -- YYYY-MM-DD in TIMEZONE, tasks only
  done_at TEXT,
  source TEXT NOT NULL DEFAULT 'web',     -- web | whatsapp | email | agent
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  deleted_at TEXT
);
CREATE INDEX notes_kind_due ON notes (kind, done_at, due);
CREATE INDEX notes_created ON notes (created_at);

-- Full-text search: free retrieval, no embeddings, no model call.
CREATE VIRTUAL TABLE notes_fts USING fts5(
  body, tags, content = 'notes', content_rowid = 'id', tokenize = 'porter unicode61'
);
CREATE TRIGGER notes_ai AFTER INSERT ON notes BEGIN
  INSERT INTO notes_fts (rowid, body, tags) VALUES (new.id, new.body, new.tags);
END;
CREATE TRIGGER notes_ad AFTER DELETE ON notes BEGIN
  INSERT INTO notes_fts (notes_fts, rowid, body, tags) VALUES ('delete', old.id, old.body, old.tags);
END;
CREATE TRIGGER notes_au AFTER UPDATE OF body, tags ON notes BEGIN
  INSERT INTO notes_fts (notes_fts, rowid, body, tags) VALUES ('delete', old.id, old.body, old.tags);
  INSERT INTO notes_fts (rowid, body, tags) VALUES (new.id, new.body, new.tags);
END;

-- Every message in and out, on every channel. external_id makes webhook
-- retries free: a message already seen is not handled twice.
CREATE TABLE messages (
  id INTEGER PRIMARY KEY,
  channel TEXT NOT NULL,                  -- whatsapp | email | web | cron
  direction TEXT NOT NULL,                -- in | out
  peer TEXT NOT NULL,
  external_id TEXT,
  body TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE UNIQUE INDEX messages_external ON messages (channel, external_id)
  WHERE external_id IS NOT NULL;
CREATE INDEX messages_peer ON messages (channel, direction, peer, created_at);

-- One row per handled message: which rung of the ladder answered it.
CREATE TABLE runs (
  id INTEGER PRIMARY KEY,
  trigger TEXT NOT NULL,                  -- whatsapp | email | web | cron
  route TEXT NOT NULL,                    -- rule:<name> | cheap | smart | heavy
  question TEXT NOT NULL,
  answer TEXT,
  status TEXT NOT NULL DEFAULT 'ok',      -- ok | budget | paused | rate | refused | steps | deadline | error
  steps INTEGER NOT NULL DEFAULT 0,
  cost_micros INTEGER NOT NULL DEFAULT 0, -- millionths of a US dollar
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX runs_created ON runs (created_at);

-- The spend ledger: one row per model call, priced when it returns.
CREATE TABLE llm_calls (
  id INTEGER PRIMARY KEY,
  run_id INTEGER,
  day TEXT NOT NULL,                      -- YYYY-MM-DD in TIMEZONE
  tier TEXT NOT NULL,
  model TEXT NOT NULL,
  input_tokens INTEGER NOT NULL,
  output_tokens INTEGER NOT NULL,
  cache_read_tokens INTEGER NOT NULL DEFAULT 0,
  cache_write_tokens INTEGER NOT NULL DEFAULT 0,
  cost_micros INTEGER NOT NULL,
  stop_reason TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX llm_calls_day ON llm_calls (day);

-- External actions the agent proposed. Nothing leaves until the owner says yes.
CREATE TABLE actions (
  id INTEGER PRIMARY KEY,
  kind TEXT NOT NULL,                     -- email
  payload TEXT NOT NULL,                  -- JSON
  status TEXT NOT NULL DEFAULT 'pending', -- pending | done | cancelled | failed
  run_id INTEGER,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  decided_at TEXT
);

CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);

CREATE TABLE login_failures (
  id INTEGER PRIMARY KEY,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
