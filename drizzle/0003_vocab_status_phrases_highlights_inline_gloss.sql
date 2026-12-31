ALTER TABLE profile ADD COLUMN inline_gloss INTEGER NOT NULL DEFAULT 1;
--> statement-breakpoint
ALTER TABLE vocab ADD COLUMN kind TEXT NOT NULL DEFAULT 'word';
--> statement-breakpoint
ALTER TABLE vocab ADD COLUMN status TEXT NOT NULL DEFAULT 'new';
--> statement-breakpoint
UPDATE vocab SET kind = 'phrase' WHERE lemma LIKE '% %';
--> statement-breakpoint
UPDATE vocab SET status = 'learning' WHERE reps > 0;
--> statement-breakpoint
UPDATE vocab SET status = 'mastered' WHERE interval_days >= 30 AND reps > 0;
--> statement-breakpoint
CREATE TABLE highlights (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  document_id INTEGER,
  document_title TEXT NOT NULL DEFAULT '',
  source_url TEXT NOT NULL DEFAULT '',
  text TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  section_index INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
