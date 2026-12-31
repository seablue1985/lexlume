DROP TABLE entries;
--> statement-breakpoint
DROP TABLE entry_details;
--> statement-breakpoint
CREATE TABLE profile (
  id INTEGER PRIMARY KEY,
  level TEXT NOT NULL,
  interests TEXT NOT NULL,
  daily_goal_min INTEGER NOT NULL,
  font_size INTEGER NOT NULL,
  line_height_pct INTEGER NOT NULL,
  theme TEXT NOT NULL
);
--> statement-breakpoint
CREATE TABLE documents (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  author TEXT NOT NULL DEFAULT '',
  source_url TEXT NOT NULL DEFAULT '',
  source_name TEXT NOT NULL DEFAULT '',
  kind TEXT NOT NULL DEFAULT 'article',
  sections TEXT NOT NULL,
  word_count INTEGER NOT NULL DEFAULT 0,
  progress_section INTEGER NOT NULL DEFAULT 0,
  progress_fraction REAL NOT NULL DEFAULT 0,
  finished INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  last_read_at INTEGER
);
--> statement-breakpoint
CREATE TABLE vocab (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  word TEXT NOT NULL,
  lemma TEXT NOT NULL,
  phonetic TEXT NOT NULL DEFAULT '',
  pos TEXT NOT NULL DEFAULT '',
  meaning_zh TEXT NOT NULL DEFAULT '',
  explanation_en TEXT NOT NULL DEFAULT '',
  example_en TEXT NOT NULL DEFAULT '',
  example_zh TEXT NOT NULL DEFAULT '',
  context_sentence TEXT NOT NULL DEFAULT '',
  source_title TEXT NOT NULL DEFAULT '',
  document_id INTEGER,
  interval_days INTEGER NOT NULL DEFAULT 1,
  reps INTEGER NOT NULL DEFAULT 0,
  lapses INTEGER NOT NULL DEFAULT 0,
  due_date TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX vocab_lemma_idx ON vocab (lemma);
--> statement-breakpoint
CREATE TABLE recommendations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  url TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT '',
  topic TEXT NOT NULL DEFAULT '',
  intro_zh TEXT NOT NULL DEFAULT '',
  why_zh TEXT NOT NULL DEFAULT '',
  difficulty TEXT NOT NULL DEFAULT '',
  read_minutes INTEGER NOT NULL DEFAULT 10,
  snippet TEXT NOT NULL DEFAULT '',
  batch_date TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active',
  document_id INTEGER,
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX recommendations_url_idx ON recommendations (url);
--> statement-breakpoint
CREATE TABLE lookup_cache (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  cache_key TEXT NOT NULL,
  kind TEXT NOT NULL,
  payload TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX lookup_cache_key_idx ON lookup_cache (cache_key);
--> statement-breakpoint
CREATE TABLE reading_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  date TEXT NOT NULL,
  seconds INTEGER NOT NULL DEFAULT 0
);
--> statement-breakpoint
CREATE UNIQUE INDEX reading_log_date_idx ON reading_log (date);
