// 外语阅读 App — server actions.
// Reading documents, vocabulary book with spaced review, contextual word /
// sentence explanation via inference, and daily personalized recommendations
// discovered with web search and curated by inference from real results only.

import {
  defineAction,
  refreshData,
  refreshStatus,
  refreshStatusSchema,
  z,
  type ActionsModule,
  type Ctx,
} from "@hatch/space-sdk";
import { and, asc, desc, eq, lte, ne } from "drizzle-orm";
import * as schema from "./schema";

const RECO_KEY = "recommendations";

const DEFAULT_PROFILE = {
  id: 1,
  level: "六级以上 · 冲刺 GRE 词汇",
  interests: JSON.stringify([
    "经济与金融",
    "税务与政策",
    "投资与商业",
    "科学",
    "历史与人类学",
    "心理与认知",
  ]),
  dailyGoalMin: 15,
  fontSize: 20,
  lineHeightPct: 175,
  theme: "auto",
};

// Interest tag -> English search phrasing for free long-form reading.
const TOPIC_QUERIES: Record<string, string> = {
  "经济与金融": "economics essay long read free Aeon OR Works in Progress OR Knowable Magazine",
  "税务与政策": "tax policy public finance essay long read free magazine",
  "投资与商业": "business strategy investing long-form essay free to read magazine",
  "科学": "science essay long read free Knowable Magazine OR Nautilus OR Quanta",
  "历史与人类学": "history anthropology essay long read free SAPIENS OR Aeon",
  "心理与认知": "psychology cognition essay long read free Aeon OR Psyche magazine",
  "文学与小说": "classic literature essay OR short story long read free magazine",
  "科技与AI": "technology artificial intelligence essay long read free magazine",
  "教育与育儿": "education children learning essay long read free magazine",
  "移民与海外生活": "immigration living abroad essay long read free magazine",
  "健康与生活": "health wellbeing essay long read free magazine",
  "艺术与文化": "art culture essay long read free Hakai OR Aeon magazine",
};
const STRETCH_TOPICS = ["科学", "历史与人类学", "心理与认知", "艺术与文化", "文学与小说"];

const sectionSchema = z.object({
  heading: z.string().max(300).default(""),
  paragraphs: z.array(z.string().max(20000)).max(2000),
});

const profileSchema = z.object({
  level: z.string(),
  interests: z.array(z.string()),
  dailyGoalMin: z.number(),
  fontSize: z.number(),
  lineHeightPct: z.number(),
  theme: z.string(),
});

const docSummarySchema = z.object({
  id: z.number(),
  title: z.string(),
  author: z.string(),
  sourceUrl: z.string(),
  sourceName: z.string(),
  kind: z.string(),
  wordCount: z.number(),
  sectionCount: z.number(),
  progressSection: z.number(),
  progressFraction: z.number(),
  finished: z.boolean(),
  lastReadAt: z.string().nullable(),
  createdAt: z.string(),
});

const recoSchema = z.object({
  id: z.number(),
  title: z.string(),
  url: z.string(),
  source: z.string(),
  topic: z.string(),
  introZh: z.string(),
  whyZh: z.string(),
  difficulty: z.string(),
  readMinutes: z.number(),
  status: z.string(),
  documentId: z.number().nullable(),
  batchDate: z.string(),
});

const vocabSchema = z.object({
  id: z.number(),
  word: z.string(),
  lemma: z.string(),
  phonetic: z.string(),
  pos: z.string(),
  meaningZh: z.string(),
  explanationEn: z.string(),
  exampleEn: z.string(),
  exampleZh: z.string(),
  contextSentence: z.string(),
  sourceTitle: z.string(),
  documentId: z.number().nullable(),
  intervalDays: z.number(),
  reps: z.number(),
  lapses: z.number(),
  dueDate: z.string(),
  createdAt: z.string(),
});

type Db = ReturnType<Ctx["db"]>;

async function ensureProfile(db: Db) {
  const rows = await db.select().from(schema.profile).where(eq(schema.profile.id, 1));
  if (rows[0]) return rows[0];
  const [inserted] = await db.insert(schema.profile).values(DEFAULT_PROFILE).returning();
  return inserted ?? { ...DEFAULT_PROFILE };
}

function profileOut(row: typeof schema.profile.$inferSelect) {
  let interests: string[] = [];
  try {
    const parsed: unknown = JSON.parse(row.interests);
    if (Array.isArray(parsed)) interests = parsed.filter((x): x is string => typeof x === "string");
  } catch {
    interests = [];
  }
  return {
    level: row.level,
    interests,
    dailyGoalMin: row.dailyGoalMin,
    fontSize: row.fontSize,
    lineHeightPct: row.lineHeightPct,
    theme: row.theme,
  };
}

function parseSections(raw: string): { heading: string; paragraphs: string[] }[] {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((s): s is { heading?: unknown; paragraphs?: unknown } => typeof s === "object" && s !== null)
      .map((s) => ({
        heading: typeof s.heading === "string" ? s.heading : "",
        paragraphs: Array.isArray(s.paragraphs)
          ? s.paragraphs.filter((p): p is string => typeof p === "string")
          : [],
      }));
  } catch {
    return [];
  }
}

function docSummary(row: typeof schema.documents.$inferSelect) {
  return {
    id: row.id,
    title: row.title,
    author: row.author,
    sourceUrl: row.sourceUrl,
    sourceName: row.sourceName,
    kind: row.kind,
    wordCount: row.wordCount,
    sectionCount: parseSections(row.sections).length,
    progressSection: row.progressSection,
    progressFraction: row.progressFraction,
    finished: row.finished === 1,
    lastReadAt: row.lastReadAt ? row.lastReadAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
  };
}

function recoOut(row: typeof schema.recommendations.$inferSelect) {
  return {
    id: row.id,
    title: row.title,
    url: row.url,
    source: row.source,
    topic: row.topic,
    introZh: row.introZh,
    whyZh: row.whyZh,
    difficulty: row.difficulty,
    readMinutes: row.readMinutes,
    status: row.status,
    documentId: row.documentId,
    batchDate: row.batchDate,
  };
}

function vocabOut(row: typeof schema.vocab.$inferSelect) {
  return {
    id: row.id,
    word: row.word,
    lemma: row.lemma,
    phonetic: row.phonetic,
    pos: row.pos,
    meaningZh: row.meaningZh,
    explanationEn: row.explanationEn,
    exampleEn: row.exampleEn,
    exampleZh: row.exampleZh,
    contextSentence: row.contextSentence,
    sourceTitle: row.sourceTitle,
    documentId: row.documentId,
    intervalDays: row.intervalDays,
    reps: row.reps,
    lapses: row.lapses,
    dueDate: row.dueDate,
    createdAt: row.createdAt.toISOString(),
  };
}

// Only page-image markers pointing at our own uploaded blobs may be stored;
// any other `[[img...` text from an imported file is escaped so a crafted
// book cannot make the reader load an external URL.
const PAGE_IMAGE_KEY = /^pages\/[0-9a-f-]{36}\.(jpg|png|webp|gif)$/;
function sanitizeSections(
  sections: { heading: string; paragraphs: string[] }[],
): { heading: string; paragraphs: string[] }[] {
  return sections.map((section) => ({
    heading: section.heading,
    paragraphs: section.paragraphs.map((p) => {
      const key = p.match(/^\[\[img:key:(.+)\]\]$/)?.[1];
      if (key && PAGE_IMAGE_KEY.test(key)) return p;
      return p.replace(/\[\[img/g, "[[ img");
    }),
  }));
}

function countWords(sections: { paragraphs: string[] }[]): number {
  let n = 0;
  for (const s of sections)
    for (const p of s.paragraphs) {
      if (p.startsWith("[[img")) continue; // page-image marker, not text
      n += p.split(/\s+/).filter(Boolean).length;
    }
  return n;
}

function addDays(dateStr: string, days: number): string {
  const [y = 2026, m = 1, d = 1] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

function hashKey(s: string): string {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
  return h.toString(36);
}

async function cacheGet(db: Db, key: string): Promise<unknown | null> {
  const rows = await db.select().from(schema.lookupCache).where(eq(schema.lookupCache.cacheKey, key));
  if (!rows[0]) return null;
  try {
    return JSON.parse(rows[0].payload) as unknown;
  } catch {
    return null;
  }
}

async function cachePut(db: Db, key: string, kind: string, payload: unknown) {
  await db
    .insert(schema.lookupCache)
    .values({ cacheKey: key, kind, payload: JSON.stringify(payload) })
    .onConflictDoNothing();
}

// ---------------------------------------------------------------------------
// Recommendations: discover with web search, curate with inference.
// Inference picks by index from real results; it never supplies titles/URLs.
// ---------------------------------------------------------------------------

interface Candidate {
  title: string;
  url: string;
  source: string;
  snippet: string;
  topic: string;
}

async function fetchCandidates(ctx: Ctx, topics: string[]): Promise<Candidate[]> {
  const out: Candidate[] = [];
  const seen = new Set<string>();
  for (const topic of topics) {
    const query = TOPIC_QUERIES[topic] ?? `${topic} essay long read free magazine`;
    try {
      const res = (await ctx.tool.web_search(query)) as unknown as {
        content: {
          results: {
            title: string;
            url: string | null;
            source: string | null;
            snippet: string | null;
            is_index_page: boolean;
          }[];
        };
      };
      for (const r of res.content.results) {
        if (!r.url || r.is_index_page) continue;
        if (/\.pdf($|\?)/i.test(r.url)) continue;
        if (/amazonaws\.com|archive\.|webcache|\.s3\./i.test(r.url)) continue;
        if (seen.has(r.url)) continue;
        seen.add(r.url);
        out.push({
          title: r.title,
          url: r.url,
          source: r.source ?? "",
          snippet: (r.snippet ?? "").slice(0, 600),
          topic,
        });
      }
    } catch {
      // One failed topic query should not sink the whole batch.
    }
  }
  return out;
}

const curationSchema = z.object({
  picks: z
    .array(
      z.object({
        index: z.number().int().describe("Index of the chosen candidate from the list"),
        introZh: z.string().describe("2-3 sentence Chinese introduction of the article"),
        whyZh: z.string().describe("One Chinese sentence: why this suits this reader"),
        difficulty: z.string().describe("Estimated difficulty label, e.g. 六级可读 / 偏难·GRE词汇多"),
        readMinutes: z.number().int().min(3).max(60).describe("Estimated reading minutes"),
      }),
    )
    .min(1)
    .max(6),
});

async function refreshRecommendationsImpl(ctx: Ctx, today: string) {
  const db = ctx.db<typeof schema>();
  const profile = profileOut(await ensureProfile(db));
  const interests = profile.interests.length ? profile.interests : ["经济与金融", "科学"];
  // Rotate which interests lead each day; always include one stretch topic.
  const daySeed = Number(today.replaceAll("-", "")) % interests.length;
  const rotated = [...interests.slice(daySeed), ...interests.slice(0, daySeed)];
  const stretch = STRETCH_TOPICS[Number(today.replaceAll("-", "")) % STRETCH_TOPICS.length] ?? "科学";
  const topics = [...new Set([...rotated.slice(0, 3), stretch])];

  const existing = await db.select({ url: schema.recommendations.url }).from(schema.recommendations);
  const knownUrls = new Set(existing.map((r) => r.url));

  return refreshData(ctx, RECO_KEY, {
    fetch: async () => {
      const candidates = (await fetchCandidates(ctx, topics)).filter((c) => !knownUrls.has(c.url));
      if (candidates.length === 0) throw new Error("这次没有找到新的可读文章，稍后再试。");
      const list = candidates
        .slice(0, 24)
        .map((c, i) => `[${i}] (${c.topic}) ${c.title} — ${c.source}\n${c.snippet}`)
        .join("\n\n");
      const curated = await ctx.inference.complete(
        `You curate English long-form reading for a Chinese reader. Her level: ${profile.level}. ` +
          `Her interests: ${interests.join("、")}. She wants reading that stretches her vocabulary beyond IELTS lists toward GRE level, ` +
          `mostly in her interest areas plus one piece outside her usual core to break her information cocoon. ` +
          `From the candidate articles below, choose 5 that look like genuine free-to-read long-form essays or articles ` +
          `(skip index pages, product pages, paywall teasers, and anything that looks like SEO filler). ` +
          `Prefer variety across topics and well-known publishers (Aeon, Psyche, Knowable Magazine, Nautilus, Quanta, SAPIENS, Hakai, Works in Progress, reputable blogs by named economists); avoid mirrors, file hosts and obscure aggregators. For each pick write the Chinese introduction and why-for-her line; ` +
          `base them only on the title and snippet given, do not invent details.\n\nCandidates:\n${list}`,
        { schema: curationSchema },
      );
      const picks = curated.picks
        .filter((p) => candidates[p.index] !== undefined)
        .map((p) => ({ candidate: candidates[p.index] as Candidate, ...p }));
      if (picks.length === 0) throw new Error("这次没有挑到合适的文章，稍后再试。");
      return picks;
    },
    save: async (picks) => {
      // Retire yesterday's unopened picks; keep saved/opened ones.
      await db
        .update(schema.recommendations)
        .set({ status: "dismissed" })
        .where(eq(schema.recommendations.status, "active"));
      for (const p of picks) {
        await db
          .insert(schema.recommendations)
          .values({
            title: p.candidate.title,
            url: p.candidate.url,
            source: p.candidate.source,
            topic: p.candidate.topic,
            introZh: p.introZh,
            whyZh: p.whyZh,
            difficulty: p.difficulty,
            readMinutes: p.readMinutes,
            snippet: p.candidate.snippet,
            batchDate: today,
            status: "active",
          })
          .onConflictDoNothing();
      }
    },
  });
}

// ---------------------------------------------------------------------------

export const Actions = {
  getHome: defineAction({
    description: "Loads profile, today's recommendations, bookshelf, vocab stats and reading goal progress.",
    request: z.object({ today: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }),
    response: z.object({
      profile: profileSchema,
      recommendations: z.array(recoSchema),
      documents: z.array(docSummarySchema),
      vocabTotal: z.number(),
      vocabDue: z.number(),
      todaySeconds: z.number(),
      weekSeconds: z.array(z.object({ date: z.string(), seconds: z.number() })),
      status: refreshStatusSchema,
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const profile = profileOut(await ensureProfile(db));
      const recos = await db
        .select()
        .from(schema.recommendations)
        .where(ne(schema.recommendations.status, "dismissed"))
        .orderBy(asc(schema.recommendations.id))
        .limit(30);
      const docs = await db.select().from(schema.documents).orderBy(desc(schema.documents.id));
      const vocabRows = await db.select({ id: schema.vocab.id, dueDate: schema.vocab.dueDate }).from(schema.vocab);
      const logs = await db.select().from(schema.readingLog).orderBy(desc(schema.readingLog.date)).limit(14);
      const week: { date: string; seconds: number }[] = [];
      for (let i = 6; i >= 0; i--) {
        const date = addDays(args.today, -i);
        week.push({ date, seconds: logs.find((l) => l.date === date)?.seconds ?? 0 });
      }
      docs.sort((a, b) => (b.lastReadAt?.getTime() ?? 0) - (a.lastReadAt?.getTime() ?? 0));
      return {
        profile,
        recommendations: recos.map(recoOut),
        documents: docs.map(docSummary),
        vocabTotal: vocabRows.length,
        vocabDue: vocabRows.filter((v) => v.dueDate <= args.today).length,
        todaySeconds: logs.find((l) => l.date === args.today)?.seconds ?? 0,
        weekSeconds: week,
        status: await refreshStatus(ctx, RECO_KEY),
      };
    },
  }),

  updateProfile: defineAction({
    description: "Updates reading level, interests, daily goal and reader appearance settings.",
    request: z.object({
      level: z.string().trim().min(1).max(60),
      interests: z.array(z.string().trim().min(1).max(30)).max(12),
      dailyGoalMin: z.number().int().min(5).max(180),
      fontSize: z.number().int().min(16).max(28),
      lineHeightPct: z.number().int().min(140).max(220),
      theme: z.enum(["auto", "light", "dark", "sepia"]),
    }),
    response: z.object({ profile: profileSchema }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      await ensureProfile(db);
      const [row] = await db
        .update(schema.profile)
        .set({
          level: args.level,
          interests: JSON.stringify(args.interests),
          dailyGoalMin: args.dailyGoalMin,
          fontSize: args.fontSize,
          lineHeightPct: args.lineHeightPct,
          theme: args.theme,
        })
        .where(eq(schema.profile.id, 1))
        .returning();
      ctx.invalidateQueries();
      return { profile: profileOut(row ?? (await ensureProfile(db))) };
    },
  }),

  refreshRecommendations: defineAction({
    description:
      "Fetches a fresh batch of personalized English reading recommendations based on the reader's level and interests. Runs daily on schedule and on demand.",
    request: z.object({
      today: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      force: z.boolean().default(false),
    }),
    response: z.object({ status: refreshStatusSchema, count: z.number() }),
    async handler(ctx, args) {
      const today =
        args.today ??
        new Intl.DateTimeFormat("en-CA", {
          timeZone: "Asia/Shanghai",
          year: "numeric",
          month: "2-digit",
          day: "2-digit",
        }).format(new Date());
      const db = ctx.db<typeof schema>();
      if (!args.force) {
        const todays = await db
          .select({ id: schema.recommendations.id })
          .from(schema.recommendations)
          .where(and(eq(schema.recommendations.batchDate, today), eq(schema.recommendations.status, "active")));
        if (todays.length > 0) {
          return { status: await refreshStatus(ctx, RECO_KEY), count: todays.length };
        }
      }
      const status = await refreshRecommendationsImpl(ctx, today);
      const active = await db
        .select({ id: schema.recommendations.id })
        .from(schema.recommendations)
        .where(eq(schema.recommendations.status, "active"));
      ctx.invalidateQueries();
      return { status, count: active.length };
    },
  }),

  setRecommendationStatus: defineAction({
    description: "Saves or dismisses a recommended article.",
    request: z.object({ id: z.number().int(), status: z.enum(["saved", "dismissed", "active"]) }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      await db
        .update(schema.recommendations)
        .set({ status: args.status })
        .where(eq(schema.recommendations.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  openRecommendation: defineAction({
    description:
      "Starts fetching the full text of a recommended article so it can be read inside the app; returns the document id if already fetched.",
    request: z.object({ id: z.number().int() }),
    response: z.object({
      documentId: z.number().nullable(),
      fetching: z.boolean(),
      error: z.string().nullable(),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [reco] = await db
        .select()
        .from(schema.recommendations)
        .where(eq(schema.recommendations.id, args.id));
      if (!reco) return { documentId: null, fetching: false, error: "这篇推荐不存在了。" };
      if (reco.documentId) return { documentId: reco.documentId, fetching: false, error: null };
      await db
        .update(schema.recommendations)
        .set({ status: "fetching" })
        .where(eq(schema.recommendations.id, args.id));
      const result = await ctx.agent.spawnTask(
        `Fetch the full text of this free-to-read English article for the reader app (slug: wai-yu-yue-du-app).\n` +
          `Title: ${reco.title}\nURL: ${reco.url}\nSource: ${reco.source}\n\n` +
          `Open the URL and extract the complete article body as clean paragraphs (skip navigation, ads, related-links, footers). ` +
          `Then call the saveFetchedArticle action with: recommendationId=${reco.id}, title (the article's real title), ` +
          `author (if shown, else empty), sourceUrl="${reco.url}", sourceName="${reco.source}", ` +
          `and sections=[{heading:"", paragraphs:[...every body paragraph in order...]}]. ` +
          `If the page is paywalled or the full text cannot be retrieved, call saveFetchedArticle with ` +
          `recommendationId=${reco.id}, title="${reco.title}", sourceUrl="${reco.url}", sourceName="${reco.source}", sections=[] and error explaining why. ` +
          `Do not invent or paraphrase article text; only save text actually on the page.`,
        { expectsAction: "saveFetchedArticle" },
      );
      ctx.invalidateQueries();
      if (!result.ok) {
        await db
          .update(schema.recommendations)
          .set({ status: "failed" })
          .where(eq(schema.recommendations.id, args.id));
        return { documentId: null, fetching: false, error: "抓取任务没能启动，可以点原文链接去原站读。" };
      }
      return { documentId: null, fetching: true, error: null };
    },
  }),

  saveFetchedArticle: defineAction({
    description:
      "Callback for the fetch task: saves a fetched article's full text as a readable document, or records why it failed.",
    request: z.object({
      recommendationId: z.number().int().nullable().default(null),
      title: z.string().trim().min(1).max(500),
      author: z.string().max(200).default(""),
      sourceUrl: z.string().max(2000).default(""),
      sourceName: z.string().max(200).default(""),
      sections: z.array(sectionSchema).max(500).default([]),
      error: z.string().max(500).default(""),
    }),
    response: z.object({ documentId: z.number().nullable(), ok: z.boolean() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const paragraphs = args.sections.reduce((n, s) => n + s.paragraphs.length, 0);
      if (paragraphs === 0 || args.error) {
        if (args.recommendationId) {
          await db
            .update(schema.recommendations)
            .set({ status: "failed" })
            .where(eq(schema.recommendations.id, args.recommendationId));
        }
        ctx.invalidateQueries();
        return { documentId: null, ok: false };
      }
      // Dedupe by source URL.
      if (args.sourceUrl) {
        const [existing] = await db
          .select()
          .from(schema.documents)
          .where(eq(schema.documents.sourceUrl, args.sourceUrl));
        if (existing) {
          if (args.recommendationId) {
            await db
              .update(schema.recommendations)
              .set({ status: "opened", documentId: existing.id })
              .where(eq(schema.recommendations.id, args.recommendationId));
          }
          ctx.invalidateQueries();
          return { documentId: existing.id, ok: true };
        }
      }
      const [doc] = await db
        .insert(schema.documents)
        .values({
          title: args.title,
          author: args.author,
          sourceUrl: args.sourceUrl,
          sourceName: args.sourceName,
          kind: "article",
          sections: JSON.stringify(sanitizeSections(args.sections)),
          wordCount: countWords(args.sections),
        })
        .returning();
      if (args.recommendationId && doc) {
        await db
          .update(schema.recommendations)
          .set({ status: "opened", documentId: doc.id })
          .where(eq(schema.recommendations.id, args.recommendationId));
      }
      ctx.invalidateQueries();
      return { documentId: doc?.id ?? null, ok: Boolean(doc) };
    },
  }),

  importUrl: defineAction({
    description: "Imports an article from a URL the reader pastes, fetching its full text in the background.",
    request: z.object({ url: z.string().trim().url().max(2000) }),
    response: z.object({ fetching: z.boolean(), error: z.string().nullable() }),
    async handler(ctx, args) {
      const result = await ctx.agent.spawnTask(
        `Fetch the full text of this English article for the reader app (slug: wai-yu-yue-du-app).\nURL: ${args.url}\n\n` +
          `Open the URL and extract the complete article body as clean paragraphs (skip navigation, ads, related-links, footers). ` +
          `Then call the saveFetchedArticle action with recommendationId=null, title (the article's real title), ` +
          `author (if shown, else empty), sourceUrl="${args.url}", sourceName (the site/publication name), ` +
          `and sections=[{heading:"", paragraphs:[...every body paragraph in order...]}]. ` +
          `If it is a book chapter or long text with headings, split into multiple sections with headings. ` +
          `If the page is paywalled or cannot be retrieved, call saveFetchedArticle with recommendationId=null, ` +
          `title="(导入失败)", sourceUrl="${args.url}", sections=[] and error explaining why. ` +
          `Do not invent or paraphrase text; only save text actually on the page.`,
        { expectsAction: "saveFetchedArticle" },
      );
      if (!result.ok) return { fetching: false, error: "导入任务没能启动，检查一下链接再试。" };
      return { fetching: true, error: null };
    },
  }),

  uploadPageImage: defineAction({
    description:
      "Stores one page image (comic CBZ page or scanned-PDF page) parsed in the browser; returns the blob key to reference from a document section.",
    request: z.object({
      dataBase64: z.string().min(1).max(12_000_000),
      mimeType: z.enum(["image/jpeg", "image/png", "image/webp", "image/gif"]),
    }),
    response: z.object({ key: z.string() }),
    async handler(ctx, args) {
      const ext = args.mimeType.split("/")[1] ?? "jpg";
      const key = `pages/${crypto.randomUUID()}.${ext === "jpeg" ? "jpg" : ext}`;
      const binary = atob(args.dataBase64);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
      await ctx.blobs.put(key, bytes, { contentType: args.mimeType });
      return { key };
    },
  }),

  importDocument: defineAction({
    description:
      "Imports a book or article from pasted text or an uploaded ebook file (EPUB/PDF/MOBI/AZW3/FB2/DOCX/ODT/RTF/HTML/TXT/Markdown/CBZ) parsed in the browser.",
    request: z.object({
      title: z.string().trim().min(1).max(500),
      author: z.string().max(200).default(""),
      kind: z.enum(["article", "book"]).default("article"),
      sections: z.array(sectionSchema).min(1).max(2000),
    }),
    response: z.object({ documentId: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const sections = sanitizeSections(
        args.sections.filter((s) => s.paragraphs.some((p) => p.trim().length > 0)),
      );
      if (sections.length === 0) throw new Error("没有读到正文内容，检查一下文件或粘贴的文字。");
      const [doc] = await db
        .insert(schema.documents)
        .values({
          title: args.title,
          author: args.author,
          kind: args.kind,
          sections: JSON.stringify(sections),
          wordCount: countWords(sections),
        })
        .returning();
      if (!doc) throw new Error("导入失败，请再试一次。");
      ctx.invalidateQueries();
      return { documentId: doc.id };
    },
  }),

  getDocument: defineAction({
    description: "Loads one document's full text plus the saved-word gloss map for in-text highlighting.",
    request: z.object({ id: z.number().int() }),
    response: z.object({
      document: docSummarySchema.extend({
        sections: z.array(z.object({ heading: z.string(), paragraphs: z.array(z.string()) })),
      }),
      savedWords: z.array(z.object({ lemma: z.string(), meaningZh: z.string() })),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [doc] = await db.select().from(schema.documents).where(eq(schema.documents.id, args.id));
      if (!doc) throw new Error("这本书/文章不存在了。");
      const words = await db
        .select({ lemma: schema.vocab.lemma, meaningZh: schema.vocab.meaningZh })
        .from(schema.vocab);
      // Resolve page-image markers `[[img:key:<blobKey>]]` to readable URLs.
      const sections = parseSections(doc.sections);
      for (const section of sections) {
        section.paragraphs = await Promise.all(
          section.paragraphs.map(async (p) => {
            const key = p.match(/^\[\[img:key:(.+)\]\]$/)?.[1];
            if (!key || !PAGE_IMAGE_KEY.test(key)) return p.replace(/\[\[img/g, "[[ img");
            try {
              return `[[imgurl:${await ctx.blobs.getUrl(key)}]]`;
            } catch {
              return "（这一页图片已丢失）";
            }
          }),
        );
      }
      return {
        document: { ...docSummary(doc), sections },
        savedWords: words,
      };
    },
  }),

  saveProgress: defineAction({
    description: "Saves reading position and adds elapsed reading seconds to today's log.",
    request: z.object({
      id: z.number().int(),
      section: z.number().int().min(0),
      fraction: z.number().min(0).max(1),
      finished: z.boolean().default(false),
      today: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      addSeconds: z.number().int().min(0).max(3600).default(0),
    }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      await db
        .update(schema.documents)
        .set({
          progressSection: args.section,
          progressFraction: args.fraction,
          finished: args.finished ? 1 : 0,
          lastReadAt: new Date(),
        })
        .where(eq(schema.documents.id, args.id));
      if (args.addSeconds > 0) {
        const [log] = await db.select().from(schema.readingLog).where(eq(schema.readingLog.date, args.today));
        if (log) {
          await db
            .update(schema.readingLog)
            .set({ seconds: log.seconds + args.addSeconds })
            .where(eq(schema.readingLog.id, log.id));
        } else {
          await db.insert(schema.readingLog).values({ date: args.today, seconds: args.addSeconds });
        }
      }
      return { ok: true };
    },
  }),

  deleteDocument: defineAction({
    description: "Removes a book or article from the shelf (vocabulary saved from it is kept).",
    request: z.object({ id: z.number().int() }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [doc] = await db
        .select()
        .from(schema.documents)
        .where(eq(schema.documents.id, args.id));
      if (doc) {
        for (const section of parseSections(doc.sections)) {
          for (const p of section.paragraphs) {
            const key = p.match(/^\[\[img:key:(.+)\]\]$/)?.[1];
            if (key) {
              try {
                await ctx.blobs.delete(key);
              } catch {
                // already gone; deleting the document still proceeds
              }
            }
          }
        }
      }
      await db.delete(schema.documents).where(eq(schema.documents.id, args.id));
      await db
        .update(schema.recommendations)
        .set({ documentId: null, status: "active" })
        .where(eq(schema.recommendations.documentId, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  lookupWord: defineAction({
    description:
      "Explains a tapped word or phrase in its sentence context: phonetic, the fitting Chinese meaning, simple-English explanation, and an example sentence.",
    request: z.object({
      word: z.string().trim().min(1).max(80),
      sentence: z.string().max(2000).default(""),
    }),
    response: z.object({
      word: z.string(),
      lemma: z.string(),
      phonetic: z.string(),
      pos: z.string(),
      meaningZh: z.string(),
      explanationEn: z.string(),
      exampleEn: z.string(),
      exampleZh: z.string(),
      collocation: z.string(),
      alreadySaved: z.boolean(),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const profile = profileOut(await ensureProfile(db));
      const key = `word:${hashKey(`${args.word.toLowerCase()}|${args.sentence}`)}`;
      const cached = (await cacheGet(db, key)) as Record<string, string> | null;
      let data: Record<string, string>;
      if (cached) {
        data = cached;
      } else {
        const result = await ctx.inference.complete(
          `A Chinese reader (level: ${profile.level}) is reading English and tapped the word/phrase "${args.word}"` +
            (args.sentence ? ` in this sentence: "${args.sentence}"` : "") +
            `. Explain the meaning that fits THIS context (not a list of all dictionary senses). ` +
            `Give: the dictionary lemma, IPA phonetic, part of speech, a concise Chinese meaning for this context, ` +
            `a simple-English explanation using words easier than the target word, one natural example sentence using the word ` +
            `(different from the source sentence) with its Chinese translation, and a common collocation or usage note in Chinese (short).`,
          {
            schema: z.object({
              lemma: z.string(),
              phonetic: z.string(),
              pos: z.string(),
              meaningZh: z.string(),
              explanationEn: z.string(),
              exampleEn: z.string(),
              exampleZh: z.string(),
              collocation: z.string(),
            }),
          },
        );
        data = { ...result };
        await cachePut(db, key, "word", data);
      }
      const lemma = (data.lemma ?? args.word).toLowerCase();
      const [saved] = await db.select({ id: schema.vocab.id }).from(schema.vocab).where(eq(schema.vocab.lemma, lemma));
      return {
        word: args.word,
        lemma,
        phonetic: data.phonetic ?? "",
        pos: data.pos ?? "",
        meaningZh: data.meaningZh ?? "",
        explanationEn: data.explanationEn ?? "",
        exampleEn: data.exampleEn ?? "",
        exampleZh: data.exampleZh ?? "",
        collocation: data.collocation ?? "",
        alreadySaved: Boolean(saved),
      };
    },
  }),

  explainSentence: defineAction({
    description:
      "Breaks down a difficult sentence: Chinese translation, simplified-English rewrite, structure analysis, and key words worth saving.",
    request: z.object({ sentence: z.string().trim().min(1).max(3000) }),
    response: z.object({
      translationZh: z.string(),
      simplifiedEn: z.string(),
      structureZh: z.string(),
      keyWords: z.array(z.object({ word: z.string(), meaningZh: z.string() })),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const profile = profileOut(await ensureProfile(db));
      const key = `sent:${hashKey(args.sentence)}`;
      const cached = (await cacheGet(db, key)) as {
        translationZh: string;
        simplifiedEn: string;
        structureZh: string;
        keyWords: { word: string; meaningZh: string }[];
      } | null;
      if (cached) return cached;
      const result = await ctx.inference.complete(
        `A Chinese reader (level: ${profile.level}) finds this English sentence hard:\n"${args.sentence}"\n\n` +
          `Provide: a natural, accurate Chinese translation; a simplified-English rewrite that keeps the full meaning ` +
          `but uses clearer structure (split into shorter sentences if needed); a brief Chinese structure breakdown ` +
          `(main clause, modifiers, what refers to what — keep it practical, not grammar jargon for its own sake); ` +
          `and 2-4 key words or phrases from the sentence worth learning, each with its Chinese meaning in this context.`,
        {
          schema: z.object({
            translationZh: z.string(),
            simplifiedEn: z.string(),
            structureZh: z.string(),
            keyWords: z.array(z.object({ word: z.string(), meaningZh: z.string() })).max(4),
          }),
        },
      );
      await cachePut(db, key, "sentence", result);
      return result;
    },
  }),

  translateParagraph: defineAction({
    description: "Translates one paragraph into natural Chinese for side-by-side checking.",
    request: z.object({ paragraph: z.string().trim().min(1).max(6000) }),
    response: z.object({ translationZh: z.string() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const key = `para:${hashKey(args.paragraph)}`;
      const cached = (await cacheGet(db, key)) as { translationZh: string } | null;
      if (cached) return cached;
      const result = await ctx.inference.complete(
        `Translate this English paragraph into natural, fluent Chinese. Keep names and terms accurate; ` +
          `do not add commentary.\n\n"${args.paragraph}"`,
        { schema: z.object({ translationZh: z.string() }) },
      );
      await cachePut(db, key, "paragraph", result);
      return result;
    },
  }),

  saveVocab: defineAction({
    description: "Saves a word (with its context sentence and example) into the vocabulary book for spaced review.",
    request: z.object({
      word: z.string().trim().min(1).max(80),
      lemma: z.string().trim().min(1).max(80),
      phonetic: z.string().max(80).default(""),
      pos: z.string().max(40).default(""),
      meaningZh: z.string().max(500).default(""),
      explanationEn: z.string().max(1000).default(""),
      exampleEn: z.string().max(1000).default(""),
      exampleZh: z.string().max(1000).default(""),
      contextSentence: z.string().max(2000).default(""),
      sourceTitle: z.string().max(500).default(""),
      documentId: z.number().int().nullable().default(null),
      today: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    }),
    response: z.object({ id: z.number(), alreadySaved: z.boolean() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const lemma = args.lemma.toLowerCase();
      const [existing] = await db.select().from(schema.vocab).where(eq(schema.vocab.lemma, lemma));
      if (existing) return { id: existing.id, alreadySaved: true };
      const [row] = await db
        .insert(schema.vocab)
        .values({
          word: args.word,
          lemma,
          phonetic: args.phonetic,
          pos: args.pos,
          meaningZh: args.meaningZh,
          explanationEn: args.explanationEn,
          exampleEn: args.exampleEn,
          exampleZh: args.exampleZh,
          contextSentence: args.contextSentence,
          sourceTitle: args.sourceTitle,
          documentId: args.documentId,
          intervalDays: 1,
          dueDate: addDays(args.today, 1),
        })
        .returning();
      ctx.invalidateQueries();
      return { id: row?.id ?? 0, alreadySaved: false };
    },
  }),

  listVocab: defineAction({
    description: "Lists the vocabulary book, optionally only words due for review today.",
    request: z.object({
      today: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      dueOnly: z.boolean().default(false),
      search: z.string().max(80).default(""),
    }),
    response: z.object({ words: z.array(vocabSchema), dueCount: z.number(), total: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const all = await db.select().from(schema.vocab).orderBy(asc(schema.vocab.dueDate), desc(schema.vocab.id));
      const q = args.search.trim().toLowerCase();
      const filtered = all.filter((w) => {
        if (args.dueOnly && w.dueDate > args.today) return false;
        if (q && !w.lemma.includes(q) && !w.meaningZh.includes(q)) return false;
        return true;
      });
      return {
        words: filtered.map(vocabOut),
        dueCount: all.filter((w) => w.dueDate <= args.today).length,
        total: all.length,
      };
    },
  }),

  reviewVocab: defineAction({
    description: "Records a review grade （忘了/模糊/记得） and schedules the next review with spaced repetition.",
    request: z.object({
      id: z.number().int(),
      grade: z.enum(["forgot", "fuzzy", "remembered"]),
      today: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    }),
    response: z.object({ nextDueDate: z.string(), intervalDays: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [row] = await db.select().from(schema.vocab).where(eq(schema.vocab.id, args.id));
      if (!row) throw new Error("这个词不存在了。");
      let interval: number;
      let lapses = row.lapses;
      if (args.grade === "forgot") {
        interval = 1;
        lapses += 1;
      } else if (args.grade === "fuzzy") {
        interval = Math.max(1, Math.round(row.intervalDays * 1.2));
      } else {
        interval = Math.min(180, Math.max(2, Math.round(row.intervalDays * 2.2)));
      }
      const due = addDays(args.today, interval);
      await db
        .update(schema.vocab)
        .set({ intervalDays: interval, reps: row.reps + 1, lapses, dueDate: due, updatedAt: new Date() })
        .where(eq(schema.vocab.id, args.id));
      ctx.invalidateQueries();
      return { nextDueDate: due, intervalDays: interval };
    },
  }),

  deleteVocab: defineAction({
    description: "Removes a word from the vocabulary book.",
    request: z.object({ id: z.number().int() }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      await db.delete(schema.vocab).where(eq(schema.vocab.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  exportVocab: defineAction({
    description: "Exports the vocabulary book as Anki-ready TSV (word, meaning, example, context).",
    request: z.object({}),
    response: z.object({ tsv: z.string(), count: z.number() }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      const rows = await db.select().from(schema.vocab).orderBy(asc(schema.vocab.id));
      const clean = (s: string) => s.replaceAll("\t", " ").replaceAll("\n", " ");
      const tsv = rows
        .map((w) =>
          [
            clean(w.lemma),
            clean(`${w.phonetic} ${w.pos} ${w.meaningZh}`.trim()),
            clean(w.exampleEn),
            clean(w.exampleZh),
            clean(w.contextSentence),
          ].join("\t"),
        )
        .join("\n");
      return { tsv, count: rows.length };
    },
  }),

  // Kept for due-count checks from other surfaces; lte import guard.
  dueSummary: defineAction({
    description: "Counts vocabulary words due on or before a date.",
    request: z.object({ today: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }),
    response: z.object({ due: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select({ id: schema.vocab.id })
        .from(schema.vocab)
        .where(lte(schema.vocab.dueDate, args.today));
      return { due: rows.length };
    },
  }),
} satisfies ActionsModule;
