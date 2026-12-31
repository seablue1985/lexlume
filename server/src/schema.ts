import { integer, real, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const profile = sqliteTable("profile", {
  id: integer("id").primaryKey(),
  level: text("level").notNull(),
  interests: text("interests").notNull(), // JSON string[]
  dailyGoalMin: integer("daily_goal_min").notNull(),
  fontSize: integer("font_size").notNull(),
  lineHeightPct: integer("line_height_pct").notNull(),
  theme: text("theme").notNull(),
});

export const documents = sqliteTable("documents", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  title: text("title").notNull(),
  author: text("author").notNull().default(""),
  sourceUrl: text("source_url").notNull().default(""),
  sourceName: text("source_name").notNull().default(""),
  kind: text("kind", { enum: ["article", "book"] }).notNull().default("article"),
  sections: text("sections").notNull(), // JSON {heading, paragraphs[]}[]
  wordCount: integer("word_count").notNull().default(0),
  progressSection: integer("progress_section").notNull().default(0),
  progressFraction: real("progress_fraction").notNull().default(0),
  finished: integer("finished").notNull().default(0),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
  lastReadAt: integer("last_read_at", { mode: "timestamp_ms" }),
});

export const vocab = sqliteTable("vocab", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  word: text("word").notNull(),
  lemma: text("lemma").notNull(),
  phonetic: text("phonetic").notNull().default(""),
  pos: text("pos").notNull().default(""),
  meaningZh: text("meaning_zh").notNull().default(""),
  explanationEn: text("explanation_en").notNull().default(""),
  exampleEn: text("example_en").notNull().default(""),
  exampleZh: text("example_zh").notNull().default(""),
  contextSentence: text("context_sentence").notNull().default(""),
  sourceTitle: text("source_title").notNull().default(""),
  documentId: integer("document_id"),
  intervalDays: integer("interval_days").notNull().default(1),
  reps: integer("reps").notNull().default(0),
  lapses: integer("lapses").notNull().default(0),
  dueDate: text("due_date").notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

export const recommendations = sqliteTable("recommendations", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  title: text("title").notNull(),
  url: text("url").notNull(),
  source: text("source").notNull().default(""),
  topic: text("topic").notNull().default(""),
  introZh: text("intro_zh").notNull().default(""),
  whyZh: text("why_zh").notNull().default(""),
  difficulty: text("difficulty").notNull().default(""),
  readMinutes: integer("read_minutes").notNull().default(10),
  snippet: text("snippet").notNull().default(""),
  batchDate: text("batch_date").notNull(),
  status: text("status", { enum: ["active", "saved", "dismissed", "opened", "fetching", "failed"] })
    .notNull()
    .default("active"),
  documentId: integer("document_id"),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

export const lookupCache = sqliteTable("lookup_cache", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  cacheKey: text("cache_key").notNull(),
  kind: text("kind").notNull(),
  payload: text("payload").notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

export const readingLog = sqliteTable("reading_log", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  date: text("date").notNull(),
  seconds: integer("seconds").notNull().default(0),
});
