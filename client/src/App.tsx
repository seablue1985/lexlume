import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  BookOpen,
  Bookmark,
  BookmarkCheck,
  BookMarked,
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  GraduationCap,
  Home,
  Library,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Sparkles,
  Trash2,
  Volume2,
  X,
} from "lucide-react";
import { SafeAreaTopScrim, setFailureNoticeText } from "@hatch/space-sdk/client";
import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import type { Actions } from "../../server/src/actions";
import { api, type ApiResponse } from "./api";

setFailureNoticeText(() => "操作没成功，请检查网络后再试一次。");

const FIELDS = actionFields<typeof Actions>();

type Home = ApiResponse<typeof api, "getHome">;
type Reco = Home["recommendations"][number];
type DocSummary = Home["documents"][number];
type VocabWord = ApiResponse<typeof api, "listVocab">["words"][number];
type WordLookup = ApiResponse<typeof api, "lookupWord">;
type SentenceHelp = ApiResponse<typeof api, "explainSentence">;

type Tab = "today" | "shelf" | "vocab" | "review" | "settings";

const ALL_INTERESTS = [
  "经济与金融",
  "税务与政策",
  "投资与商业",
  "科学",
  "历史与人类学",
  "心理与认知",
  "文学与小说",
  "科技与AI",
  "教育与育儿",
  "移民与海外生活",
  "健康与生活",
  "艺术与文化",
];

const LEVELS = [
  "四级水平 · 打基础",
  "六级水平 · 稳步提升",
  "六级以上 · 冲刺 GRE 词汇",
  "雅思 7 分上下 · 读原版长文",
  "接近母语 · 只查生僻词",
];

function todayStr(): string {
  return new Intl.DateTimeFormat("en-CA", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

function speak(text: string) {
  try {
    const u = new SpeechSynthesisUtterance(text);
    u.lang = "en-US";
    u.rate = 0.92;
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(u);
  } catch {
    // Speech is a nicety; ignore unsupported environments.
  }
}

function splitSentences(paragraph: string): string[] {
  const parts = paragraph.match(/[^.!?…]+[.!?…]+["'”’)]*\s*|[^.!?…]+$/g);
  return (parts ?? [paragraph]).map((s) => s.trim()).filter(Boolean);
}

function sentenceOf(paragraph: string, word: string): string {
  const sentences = splitSentences(paragraph);
  const found = sentences.find((s) => s.toLowerCase().includes(word.toLowerCase()));
  return found ?? paragraph.slice(0, 400);
}

function normalizeToken(token: string): string {
  return token.toLowerCase().replace(/^[^a-z']+|[^a-z']+$/g, "");
}

function wordVariants(lemma: string): string[] {
  const base = lemma.toLowerCase();
  return [
    base,
    `${base}s`,
    `${base}es`,
    `${base}ed`,
    `${base}d`,
    `${base}ing`,
    base.endsWith("e") ? `${base.slice(0, -1)}ing` : `${base}ing`,
    base.endsWith("y") ? `${base.slice(0, -1)}ies` : `${base}s`,
  ];
}

export function App() {
  const queryClient = useQueryClient();
  const today = todayStr();
  const [tab, setTab] = useState<Tab>("today");
  const [openDocId, setOpenDocId] = useState<number | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [pendingRecoId, setPendingRecoId] = useState<number | null>(null);
  const [notice, setNotice] = useState("");

  const home = useQuery({
    queryKey: ["home", today],
    queryFn: () => api.getHome({ today }),
    refetchInterval: pendingRecoId ? 4000 : false,
  });

  const invalidateHome = () => queryClient.invalidateQueries({ queryKey: ["home"] });

  const refresh = useMutation({
    mutationFn: (force: boolean) => api.refreshRecommendations({ today, force }),
    onSuccess: () => {
      setNotice("今日推荐已更新。");
      void invalidateHome();
    },
    onError: () => setNotice("推荐更新失败，先看已有的这些，稍后再试。"),
  });

  const openReco = useMutation({
    mutationFn: (id: number) => api.openRecommendation({ id }),
    onSuccess: (res, id) => {
      if (res.documentId) {
        setOpenDocId(res.documentId);
      } else if (res.fetching) {
        setPendingRecoId(id);
        setNotice("正在抓取全文，好了会自动打开…");
      } else if (res.error) {
        setNotice(res.error);
      }
      void invalidateHome();
    },
    onError: () => setNotice("打开失败，可以点原文链接去原站读。"),
  });

  // When a fetched recommendation lands, open it.
  useEffect(() => {
    if (!pendingRecoId || !home.data) return;
    const reco = home.data.recommendations.find((r) => r.id === pendingRecoId);
    if (reco?.documentId) {
      setPendingRecoId(null);
      setOpenDocId(reco.documentId);
      setNotice("");
    } else if (reco?.status === "failed") {
      setPendingRecoId(null);
      setNotice("这篇没抓到全文（可能有付费墙），可以点原文链接去原站读。");
    }
  }, [home.data, pendingRecoId]);

  // First open with no recommendations: fetch today's batch automatically.
  const autoRefreshed = useRef(false);
  useEffect(() => {
    if (autoRefreshed.current || !home.data) return;
    const active = home.data.recommendations.filter((r) => r.status === "active");
    if (active.length === 0 && !home.data.status.running) {
      autoRefreshed.current = true;
      refresh.mutate(false);
    }
  }, [home.data, refresh]);

  const profile = home.data?.profile;
  const themeClass =
    profile && profile.theme !== "auto" ? `reader-${profile.theme}` : "";

  if (openDocId !== null && profile) {
    return (
      <div className={`font-ui min-h-screen bg-[var(--bg)] text-[var(--text)] ${themeClass}`}>
        <Reader
          docId={openDocId}
          profile={profile}
          today={today}
          onBack={() => {
            setOpenDocId(null);
            void invalidateHome();
          }}
        />
      </div>
    );
  }

  const due = home.data?.vocabDue ?? 0;
  const navItems: { key: Tab; label: string; icon: typeof Home; badge?: number }[] = [
    { key: "today", label: "今日推荐", icon: Home },
    { key: "shelf", label: "书架", icon: Library },
    { key: "vocab", label: "生词本", icon: BookMarked },
    { key: "review", label: "复习", icon: GraduationCap, badge: due },
    { key: "settings", label: "设置", icon: Settings },
  ];

  return (
    <div className={`font-ui min-h-screen bg-[var(--bg)] text-[var(--text)] ${themeClass}`}>
      <SafeAreaTopScrim backgroundColor="var(--bg)" />
      <div className="mx-auto flex max-w-6xl">
        {/* iPad / desktop rail */}
        <aside className="sticky top-0 hidden h-screen w-56 shrink-0 flex-col gap-1 px-4 pb-6 pt-safe md:flex">
          <p className="font-reading px-2 pb-1 pt-6 text-lg font-bold">Folio 阅界</p>
          <p className="px-2 pb-5 text-xs text-[var(--dim)]">
            {profile ? `${profile.level} · 每日 ${profile.dailyGoalMin} 分钟` : " "}
          </p>
          {navItems.map((item) => (
            <button
              key={item.key}
              type="button"
              aria-label={item.label}
              onClick={() => setTab(item.key)}
              className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-left text-[15px] ${
                tab === item.key
                  ? "bg-[var(--surface-alt)] font-semibold text-[var(--accent)]"
                  : "text-[var(--text)]"
              }`}
            >
              <item.icon size={20} />
              <span className="flex-1">{item.label}</span>
              {item.badge ? (
                <span className="rounded-full bg-[var(--amber)] px-2 py-0.5 text-xs font-bold text-white">
                  {item.badge}
                </span>
              ) : null}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setImportOpen(true)}
            className="mt-4 flex items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-3 py-3 font-semibold text-[var(--on-accent)]"
          >
            <Plus size={18} /> 导入文章或书
          </button>
          {home.data && (
            <div className="mt-auto px-2 text-xs leading-5 text-[var(--dim)]">
              <p>
                今日已读 {Math.round(home.data.todaySeconds / 60)} / {profile?.dailyGoalMin ?? 15} 分钟
              </p>
              <p>
                生词 {home.data.vocabTotal} 个 · 待复习 {due} 个
              </p>
            </div>
          )}
        </aside>

        <main className="min-w-0 flex-1 px-4 pb-28 pt-4 md:px-8 md:pb-10 md:pt-8">
          {notice && (
            <div
              role="status"
              className="mb-4 flex items-center justify-between gap-3 rounded-xl bg-[var(--surface-alt)] px-4 py-3 text-sm"
            >
              <span>{notice}</span>
              <button type="button" aria-label="关闭提示" onClick={() => setNotice("")}>
                <X size={16} />
              </button>
            </div>
          )}

          {home.isPending && (
            <p className="flex items-center gap-2 py-16 text-[var(--dim)]">
              <Loader2 className="animate-spin" size={18} /> 正在打开阅读室…
            </p>
          )}
          {home.error && (
            <div className="py-16">
              <p className="mb-3">没能加载数据。</p>
              <button
                type="button"
                onClick={() => home.refetch()}
                className="rounded-xl bg-[var(--accent)] px-4 py-2 font-semibold text-[var(--on-accent)]"
              >
                重新加载
              </button>
            </div>
          )}

          {home.data && tab === "today" && (
            <TodayView
              data={home.data}
              refreshing={refresh.isPending}
              pendingRecoId={pendingRecoId}
              onRefresh={() => refresh.mutate(true)}
              onOpenReco={(id) => openReco.mutate(id)}
              onOpenDoc={setOpenDocId}
              onImport={() => setImportOpen(true)}
              onGoReview={() => setTab("review")}
            />
          )}
          {home.data && tab === "shelf" && (
            <ShelfView
              documents={home.data.documents}
              onOpenDoc={setOpenDocId}
              onImport={() => setImportOpen(true)}
            />
          )}
          {home.data && tab === "vocab" && (
            <VocabView today={today} onGoReview={() => setTab("review")} onOpenDoc={setOpenDocId} />
          )}
          {home.data && tab === "review" && <ReviewView today={today} />}
          {home.data && profile && tab === "settings" && (
            <SettingsView profile={profile} onSaved={() => void invalidateHome()} />
          )}
        </main>
      </div>

      {/* Phone bottom tab bar */}
      <nav className="fixed inset-x-0 bottom-0 z-20 border-t border-[var(--border)] bg-[var(--surface)] pb-safe md:hidden">
        <div className="grid grid-cols-5">
          {navItems.map((item) => (
            <button
              key={item.key}
              type="button"
              aria-label={item.label}
              onClick={() => setTab(item.key)}
              className={`relative flex flex-col items-center gap-0.5 py-2 text-[11px] ${
                tab === item.key ? "font-semibold text-[var(--accent)]" : "text-[var(--dim)]"
              }`}
            >
              <item.icon size={21} />
              {item.label}
              {item.badge ? (
                <span className="absolute right-1/2 top-1 translate-x-5 rounded-full bg-[var(--amber)] px-1.5 text-[10px] font-bold text-white">
                  {item.badge}
                </span>
              ) : null}
            </button>
          ))}
        </div>
      </nav>

      {importOpen && (
        <ImportSheet
          onClose={() => setImportOpen(false)}
          onImported={(docId) => {
            setImportOpen(false);
            void invalidateHome();
            if (docId) setOpenDocId(docId);
            else setNotice("正在后台抓取，好了会出现在书架里。");
          }}
        />
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Today
// ---------------------------------------------------------------------------

function TodayView(props: {
  data: Home;
  refreshing: boolean;
  pendingRecoId: number | null;
  onRefresh: () => void;
  onOpenReco: (id: number) => void;
  onOpenDoc: (id: number) => void;
  onImport: () => void;
  onGoReview: () => void;
}) {
  const { data } = props;
  const queryClient = useQueryClient();
  const active = data.recommendations.filter((r) => ["active", "fetching", "failed"].includes(r.status));
  const saved = data.recommendations.filter((r) => r.status === "saved");
  const hero = active[0];
  const rest = active.slice(1);
  const goalMin = data.profile.dailyGoalMin;
  const todayMin = Math.round(data.todaySeconds / 60);
  const goalPct = Math.min(100, Math.round((todayMin / Math.max(1, goalMin)) * 100));
  const continueDoc = data.documents.find((d) => d.lastReadAt && !d.finished);

  const setStatus = useMutation({
    mutationFn: (args: { id: number; status: "saved" | "dismissed" | "active" }) =>
      api.setRecommendationStatus(args),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["home"] }),
    onError: () => {},
  });

  const dateLabel = new Intl.DateTimeFormat("zh-CN", {
    month: "long",
    day: "numeric",
    weekday: "long",
  }).format(new Date());

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-sm text-[var(--dim)]">{dateLabel}</p>
          <h1 className="font-reading text-3xl font-bold">今天读点什么？</h1>
        </div>
        <button
          type="button"
          onClick={props.onRefresh}
          disabled={props.refreshing}
          className="flex items-center gap-2 rounded-full border border-[var(--border)] bg-[var(--surface)] px-4 py-2 text-sm font-medium"
        >
          <RefreshCw size={15} className={props.refreshing ? "animate-spin" : ""} />
          {props.refreshing ? "正在为你挑…" : "换一批"}
        </button>
      </div>

      {/* Goal + week */}
      <section aria-label="今日阅读进度" className="mt-5 rounded-2xl bg-[var(--surface)] p-4">
        <div className="flex items-center justify-between gap-4">
          <p className="text-sm">
            今日已读 <strong className="text-lg">{todayMin}</strong> / {goalMin} 分钟
            {todayMin >= goalMin && <span className="ml-2 font-semibold text-[var(--accent)]">达标了</span>}
          </p>
          {data.vocabDue > 0 && (
            <button
              type="button"
              onClick={props.onGoReview}
              className="shrink-0 rounded-full bg-[var(--amber-bg)] px-3 py-1.5 text-sm font-semibold text-[var(--amber)]"
            >
              {data.vocabDue} 个生词待复习
            </button>
          )}
        </div>
        <div className="mt-2 h-2 overflow-hidden rounded-full bg-[var(--surface-alt)]">
          <div className="h-full rounded-full bg-[var(--accent)]" style={{ width: `${goalPct}%` }} />
        </div>
        <div className="mt-3 flex items-end gap-2" aria-hidden="true">
          {data.weekSeconds.map((d) => {
            const mins = d.seconds / 60;
            const h = Math.max(3, Math.min(36, (mins / Math.max(goalMin, 1)) * 36));
            return (
              <div key={d.date} className="flex flex-1 flex-col items-center gap-1">
                <div
                  className="w-full max-w-8 rounded-t bg-[var(--accent)] opacity-70"
                  style={{ height: `${h}px` }}
                />
                <span className="text-[10px] text-[var(--dim)]">{d.date.slice(8)}日</span>
              </div>
            );
          })}
        </div>
      </section>

      {continueDoc && (
        <button
          type="button"
          onClick={() => props.onOpenDoc(continueDoc.id)}
          className="mt-4 flex w-full items-center gap-3 rounded-2xl bg-[var(--surface)] p-4 text-left"
        >
          <BookOpen className="shrink-0 text-[var(--accent)]" size={22} />
          <span className="min-w-0 flex-1">
            <span className="block text-xs text-[var(--dim)]">继续阅读</span>
            <span className="font-reading block truncate font-semibold">{continueDoc.title}</span>
          </span>
          <span className="text-sm text-[var(--dim)]">
            {Math.round(docProgress(continueDoc) * 100)}%
          </span>
          <ChevronRight size={18} className="text-[var(--dim)]" />
        </button>
      )}

      {data.status.error && (
        <p className="mt-4 rounded-xl bg-[var(--amber-bg)] px-4 py-3 text-sm text-[var(--amber)]">
          推荐更新没成功（{data.status.error}），下面是上次的推荐。
        </p>
      )}

      {hero ? (
        <>
          <RecoHero
            reco={hero}
            fetching={props.pendingRecoId === hero.id || hero.status === "fetching"}
            onOpen={() => (hero.documentId ? props.onOpenDoc(hero.documentId) : props.onOpenReco(hero.id))}
            onSave={() => setStatus.mutate({ id: hero.id, status: "saved" })}
            onDismiss={() => setStatus.mutate({ id: hero.id, status: "dismissed" })}
          />
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            {rest.map((reco) => (
              <RecoCard
                key={reco.id}
                reco={reco}
                fetching={props.pendingRecoId === reco.id || reco.status === "fetching"}
                onOpen={() => (reco.documentId ? props.onOpenDoc(reco.documentId) : props.onOpenReco(reco.id))}
                onSave={() => setStatus.mutate({ id: reco.id, status: "saved" })}
                onDismiss={() => setStatus.mutate({ id: reco.id, status: "dismissed" })}
              />
            ))}
          </div>
        </>
      ) : (
        <section className="mt-6 rounded-2xl bg-[var(--surface)] p-6 text-center">
          <Sparkles className="mx-auto text-[var(--accent)]" size={28} />
          <p className="mt-3 font-semibold">
            {props.refreshing ? "正在按你的水平和兴趣挑文章…" : "今天的推荐还没生成"}
          </p>
          <p className="mx-auto mt-1 max-w-md text-sm text-[var(--dim)]">
            会从你关注的领域里挑几篇免费的英文长文，再加一篇跳出日常阅读圈的。也可以先导入你自己的文章或书。
          </p>
          <div className="mt-4 flex justify-center gap-3">
            <button
              type="button"
              onClick={props.onRefresh}
              disabled={props.refreshing}
              className="rounded-xl bg-[var(--accent)] px-4 py-2.5 font-semibold text-[var(--on-accent)]"
            >
              生成今日推荐
            </button>
            <button
              type="button"
              onClick={props.onImport}
              className="rounded-xl border border-[var(--border)] px-4 py-2.5 font-semibold"
            >
              导入我的文章
            </button>
          </div>
        </section>
      )}

      {saved.length > 0 && (
        <section className="mt-8">
          <h2 className="font-reading text-xl font-bold">收藏待读</h2>
          <div className="mt-3 grid gap-4 sm:grid-cols-2">
            {saved.map((reco) => (
              <RecoCard
                key={reco.id}
                reco={reco}
                fetching={props.pendingRecoId === reco.id || reco.status === "fetching"}
                onOpen={() => (reco.documentId ? props.onOpenDoc(reco.documentId) : props.onOpenReco(reco.id))}
                onSave={() => setStatus.mutate({ id: reco.id, status: "active" })}
                onDismiss={() => setStatus.mutate({ id: reco.id, status: "dismissed" })}
                savedState
              />
            ))}
          </div>
        </section>
      )}

      <p className="mt-8 text-xs leading-5 text-[var(--dim)]">
        推荐按你的水平「{data.profile.level}」和兴趣（{data.profile.interests.join("、")}）挑选，每天自动更新；
        难度与时长为估计。文章来自原站，点「原文」可查看出处。
      </p>
    </div>
  );
}

function docProgress(doc: DocSummary): number {
  if (doc.finished) return 1;
  if (doc.sectionCount <= 1) return doc.progressFraction;
  return (doc.progressSection + doc.progressFraction) / doc.sectionCount;
}

function RecoMeta({ reco }: { reco: Reco }) {
  return (
    <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[var(--dim)]">
      <span className="rounded-full bg-[var(--surface-alt)] px-2 py-0.5 font-medium text-[var(--accent)]">
        {reco.topic}
      </span>
      <span>{reco.source}</span>
      <span>· 约 {reco.readMinutes} 分钟</span>
      {reco.difficulty && <span>· {reco.difficulty}（估计）</span>}
    </p>
  );
}

function RecoActions(props: {
  reco: Reco;
  fetching: boolean;
  savedState?: boolean;
  onOpen: () => void;
  onSave: () => void;
  onDismiss: () => void;
}) {
  const { reco } = props;
  return (
    <div className="mt-4 flex flex-wrap items-center gap-2">
      <button
        type="button"
        onClick={props.onOpen}
        disabled={props.fetching}
        className="flex items-center gap-2 rounded-xl bg-[var(--accent)] px-4 py-2.5 font-semibold text-[var(--on-accent)]"
      >
        {props.fetching ? <Loader2 size={16} className="animate-spin" /> : <BookOpen size={16} />}
        {props.fetching ? "抓取全文中…" : reco.documentId ? "继续阅读" : "开始阅读"}
      </button>
      <button
        type="button"
        aria-label={props.savedState ? "取消收藏" : "收藏待读"}
        onClick={props.onSave}
        className="flex items-center gap-1 rounded-xl border border-[var(--border)] px-3 py-2.5 text-sm"
      >
        {props.savedState ? <BookmarkCheck size={16} /> : <Bookmark size={16} />}
        {props.savedState ? "已收藏" : "收藏"}
      </button>
      <a
        href={reco.url}
        target="_blank"
        rel="noreferrer"
        aria-label="查看原文"
        className="flex items-center gap-1 rounded-xl border border-[var(--border)] px-3 py-2.5 text-sm"
      >
        <ExternalLink size={15} /> 原文
      </a>
      <button
        type="button"
        aria-label="不感兴趣"
        onClick={props.onDismiss}
        className="ml-auto px-2 py-2 text-sm text-[var(--dim)]"
      >
        不感兴趣
      </button>
    </div>
  );
}

function RecoHero(props: {
  reco: Reco;
  fetching: boolean;
  onOpen: () => void;
  onSave: () => void;
  onDismiss: () => void;
}) {
  const { reco } = props;
  return (
    <article className="mt-6 rounded-3xl bg-[var(--surface)] p-6 md:p-8">
      <RecoMeta reco={reco} />
      <h2 className="font-reading mt-3 text-3xl font-bold leading-tight md:text-4xl">{reco.title}</h2>
      {reco.introZh && <p className="mt-3 leading-7 text-[var(--dim)]">{reco.introZh}</p>}
      {reco.whyZh && (
        <p className="mt-3 border-l-[3px] border-[var(--accent)] pl-3 leading-7">
          <span className="font-semibold text-[var(--accent)]">为什么推给你：</span>
          {reco.whyZh}
        </p>
      )}
      {reco.status === "failed" && (
        <p className="mt-3 text-sm text-[var(--amber)]">这篇没抓到全文（可能有付费墙），点「原文」去原站读，或换一篇。</p>
      )}
      <RecoActions {...props} />
    </article>
  );
}

function RecoCard(props: {
  reco: Reco;
  fetching: boolean;
  savedState?: boolean;
  onOpen: () => void;
  onSave: () => void;
  onDismiss: () => void;
}) {
  const { reco } = props;
  return (
    <article className="flex flex-col rounded-2xl bg-[var(--surface)] p-5">
      <RecoMeta reco={reco} />
      <h3 className="font-reading mt-2 text-xl font-bold leading-snug">{reco.title}</h3>
      {reco.introZh && <p className="mt-2 line-clamp-3 text-sm leading-6 text-[var(--dim)]">{reco.introZh}</p>}
      {reco.whyZh && <p className="mt-2 text-sm leading-6">为什么推给你：{reco.whyZh}</p>}
      {reco.status === "failed" && (
        <p className="mt-2 text-sm text-[var(--amber)]">没抓到全文，可点原文去原站读。</p>
      )}
      <div className="mt-auto">
        <RecoActions {...props} />
      </div>
    </article>
  );
}

// ---------------------------------------------------------------------------
// Shelf
// ---------------------------------------------------------------------------

function ShelfView(props: {
  documents: DocSummary[];
  onOpenDoc: (id: number) => void;
  onImport: () => void;
}) {
  const queryClient = useQueryClient();
  const [confirmDelete, setConfirmDelete] = useState<number | null>(null);
  const del = useMutation({
    mutationFn: (id: number) => api.deleteDocument({ id }),
    onSuccess: () => {
      setConfirmDelete(null);
      void queryClient.invalidateQueries({ queryKey: ["home"] });
    },
    onError: () => {},
  });

  return (
    <div>
      <div className="flex items-end justify-between gap-3">
        <h1 className="font-reading text-3xl font-bold">书架</h1>
        <button
          type="button"
          onClick={props.onImport}
          className="flex items-center gap-2 rounded-xl bg-[var(--accent)] px-4 py-2.5 font-semibold text-[var(--on-accent)]"
        >
          <Plus size={16} /> 导入
        </button>
      </div>
      {props.documents.length === 0 ? (
        <section className="mt-6 rounded-2xl bg-[var(--surface)] p-6 text-center">
          <Library className="mx-auto text-[var(--accent)]" size={28} />
          <p className="mt-3 font-semibold">书架还是空的</p>
          <p className="mx-auto mt-1 max-w-md text-sm leading-6 text-[var(--dim)]">
            从今日推荐开始读第一篇，或导入你自己的英文书（EPUB / TXT / Markdown）、粘贴文章、贴一个网页链接。
          </p>
          <button
            type="button"
            onClick={props.onImport}
            className="mt-4 rounded-xl bg-[var(--accent)] px-4 py-2.5 font-semibold text-[var(--on-accent)]"
          >
            导入文章或书
          </button>
        </section>
      ) : (
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          {props.documents.map((doc) => (
            <article key={doc.id} className="rounded-2xl bg-[var(--surface)] p-5">
              <p className="text-xs text-[var(--dim)]">
                {doc.kind === "book" ? "书" : "文章"}
                {doc.sourceName ? ` · ${doc.sourceName}` : ""}
                {doc.author ? ` · ${doc.author}` : ""} · {doc.wordCount.toLocaleString()} 词
                {doc.sectionCount > 1 ? ` · ${doc.sectionCount} 章` : ""}
              </p>
              <button
                type="button"
                onClick={() => props.onOpenDoc(doc.id)}
                className="font-reading mt-2 block text-left text-xl font-bold leading-snug"
              >
                {doc.title}
              </button>
              <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-[var(--surface-alt)]">
                <div
                  className="h-full rounded-full bg-[var(--accent)]"
                  style={{ width: `${Math.round(docProgress(doc) * 100)}%` }}
                />
              </div>
              <div className="mt-3 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => props.onOpenDoc(doc.id)}
                  className="rounded-xl bg-[var(--accent)] px-4 py-2 font-semibold text-[var(--on-accent)]"
                >
                  {doc.lastReadAt ? (doc.finished ? "重读" : "继续读") : "开始读"}
                </button>
                <span className="text-sm text-[var(--dim)]">{Math.round(docProgress(doc) * 100)}%</span>
                {doc.sourceUrl && (
                  <a
                    href={doc.sourceUrl}
                    target="_blank"
                    rel="noreferrer"
                    aria-label="查看原文"
                    className="flex items-center gap-1 px-2 py-2 text-sm text-[var(--dim)]"
                  >
                    <ExternalLink size={14} /> 原文
                  </a>
                )}
                {confirmDelete === doc.id ? (
                  <span className="ml-auto flex items-center gap-2 text-sm">
                    <button
                      type="button"
                      onClick={() => del.mutate(doc.id)}
                      className="rounded-lg bg-red-600 px-3 py-2 font-semibold text-white"
                    >
                      确认删除
                    </button>
                    <button type="button" onClick={() => setConfirmDelete(null)} className="px-2 py-2">
                      取消
                    </button>
                  </span>
                ) : (
                  <button
                    type="button"
                    aria-label={`删除《${doc.title}》`}
                    onClick={() => setConfirmDelete(doc.id)}
                    className="ml-auto px-2 py-2 text-[var(--dim)]"
                  >
                    <Trash2 size={17} />
                  </button>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Reader
// ---------------------------------------------------------------------------

function Reader(props: {
  docId: number;
  profile: Home["profile"];
  today: string;
  onBack: () => void;
}) {
  const queryClient = useQueryClient();
  const doc = useQuery({
    queryKey: ["document", props.docId],
    queryFn: () => api.getDocument({ id: props.docId }),
  });
  const [section, setSection] = useState<number | null>(null);
  const [mode, setMode] = useState<"word" | "sentence">("word");
  const [fontSize, setFontSize] = useState(props.profile.fontSize);
  const [wordCard, setWordCard] = useState<{ word: string; sentence: string } | null>(null);
  const [sentenceCard, setSentenceCard] = useState<string | null>(null);
  const [selectedPara, setSelectedPara] = useState<number | null>(null);
  const [paraTranslation, setParaTranslation] = useState<Record<number, string>>({});
  const scrollRef = useRef<HTMLDivElement>(null);
  const restoredRef = useRef(false);
  const secondsRef = useRef(0);

  const saveProgress = useMutation({
    mutationFn: (args: {
      section: number;
      fraction: number;
      finished: boolean;
      addSeconds: number;
    }) =>
      api.saveProgress({
        id: props.docId,
        section: args.section,
        fraction: args.fraction,
        finished: args.finished,
        today: props.today,
        addSeconds: args.addSeconds,
      }),
    onError: () => {},
  });
  const saveRef = useRef(saveProgress.mutate);
  saveRef.current = saveProgress.mutate;

  const data = doc.data;
  const currentSection = section ?? data?.document.progressSection ?? 0;
  const sections = data?.document.sections ?? [];
  const activeSection = sections[Math.min(currentSection, Math.max(0, sections.length - 1))];

  const savedMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const w of data?.savedWords ?? []) {
      for (const v of wordVariants(w.lemma)) map.set(v, w.meaningZh);
    }
    return map;
  }, [data?.savedWords]);

  // Restore scroll position once.
  useEffect(() => {
    if (!data || restoredRef.current) return;
    restoredRef.current = true;
    const el = scrollRef.current;
    if (el && data.document.progressFraction > 0) {
      requestAnimationFrame(() => {
        el.scrollTop = data.document.progressFraction * (el.scrollHeight - el.clientHeight);
      });
    }
  }, [data]);

  // Accumulate reading time; flush every 30s and on unmount.
  useEffect(() => {
    const timer = window.setInterval(() => {
      secondsRef.current += 30;
      const el = scrollRef.current;
      const fraction =
        el && el.scrollHeight > el.clientHeight
          ? el.scrollTop / (el.scrollHeight - el.clientHeight)
          : 0;
      saveRef.current({
        section: currentSectionRef.current,
        fraction,
        finished: false,
        addSeconds: 30,
      });
      secondsRef.current = 0;
    }, 30000);
    return () => window.clearInterval(timer);
  }, []);
  const currentSectionRef = useRef(0);
  currentSectionRef.current = currentSection;

  const persistPosition = (sec: number, finished = false) => {
    const el = scrollRef.current;
    const fraction =
      el && el.scrollHeight > el.clientHeight
        ? Math.min(1, Math.max(0, el.scrollTop / (el.scrollHeight - el.clientHeight)))
        : 0;
    saveProgress.mutate({ section: sec, fraction, finished, addSeconds: 0 });
  };

  const goSection = (next: number) => {
    const clamped = Math.min(Math.max(0, next), sections.length - 1);
    setSection(clamped);
    setSelectedPara(null);
    setParaTranslation({});
    requestAnimationFrame(() => scrollRef.current?.scrollTo({ top: 0 }));
    saveProgress.mutate({ section: clamped, fraction: 0, finished: false, addSeconds: 0 });
  };

  const translatePara = useMutation({
    mutationFn: (args: { index: number; paragraph: string }) =>
      api.translateParagraph({ paragraph: args.paragraph }),
    onSuccess: (res, args) =>
      setParaTranslation((prev) => ({ ...prev, [args.index]: res.translationZh })),
    onError: () => {},
  });

  if (doc.isPending) {
    return (
      <p className="flex items-center gap-2 px-6 py-16 text-[var(--dim)]">
        <Loader2 className="animate-spin" size={18} /> 正在打开…
      </p>
    );
  }
  if (doc.error || !data || !activeSection) {
    return (
      <div className="px-6 py-16">
        <p className="mb-4">这篇没能打开。</p>
        <button
          type="button"
          onClick={props.onBack}
          className="rounded-xl bg-[var(--accent)] px-4 py-2.5 font-semibold text-[var(--on-accent)]"
        >
          返回
        </button>
      </div>
    );
  }

  const isLastSection = currentSection >= sections.length - 1;

  return (
    <div className="flex h-screen flex-col">
      <header className="z-10 border-b border-[var(--border)] bg-[var(--surface)] px-3 pb-2 pt-safe">
        <div className="mx-auto flex max-w-4xl items-center gap-1">
          <button
            type="button"
            aria-label="返回书架"
            onClick={() => {
              persistPosition(currentSection);
              props.onBack();
            }}
            className="flex items-center gap-1 rounded-lg px-2 py-2 font-medium text-[var(--accent)]"
          >
            <ChevronLeft size={20} /> 返回
          </button>
          <p className="font-reading min-w-0 flex-1 truncate text-center font-semibold">
            {data.document.title}
          </p>
          <button
            type="button"
            aria-label="减小字号"
            onClick={() => setFontSize((s) => Math.max(16, s - 1))}
            className="rounded-lg px-2 py-2 text-sm"
          >
            A-
          </button>
          <button
            type="button"
            aria-label="增大字号"
            onClick={() => setFontSize((s) => Math.min(28, s + 1))}
            className="rounded-lg px-2 py-2 text-base font-semibold"
          >
            A+
          </button>
        </div>
        <div className="mx-auto mt-1 flex max-w-4xl items-center justify-center gap-2">
          <div className="flex rounded-full bg-[var(--surface-alt)] p-1 text-sm">
            <button
              type="button"
              aria-label="点词查义模式"
              onClick={() => setMode("word")}
              className={`rounded-full px-3 py-1.5 ${mode === "word" ? "bg-[var(--surface)] font-semibold text-[var(--accent)]" : ""}`}
            >
              点词查义
            </button>
            <button
              type="button"
              aria-label="拆长难句模式"
              onClick={() => setMode("sentence")}
              className={`rounded-full px-3 py-1.5 ${mode === "sentence" ? "bg-[var(--surface)] font-semibold text-[var(--accent)]" : ""}`}
            >
              拆长难句
            </button>
          </div>
          <span className="hidden text-xs text-[var(--dim)] sm:block">
            {mode === "word" ? "点任意单词看语境释义，黄色的是你存过的生词" : "点任意句子看翻译与结构拆解"}
          </span>
        </div>
      </header>

      <div className="flex min-h-0 flex-1">
        <div
          ref={scrollRef}
          className="min-w-0 flex-1 overflow-y-auto"
          onScroll={() => {
            // Lightweight position save, throttled by the 30s timer as well.
          }}
        >
          <article className="mx-auto max-w-[42rem] px-5 pb-24 pt-6 md:px-8">
            {currentSection === 0 && (
              <>
                <h1 className="font-reading text-3xl font-bold leading-tight md:text-4xl">
                  {data.document.title}
                </h1>
                <p className="mt-3 text-sm text-[var(--dim)]">
                  {[data.document.author, data.document.sourceName].filter(Boolean).join(" · ")}
                  {data.document.sourceUrl && (
                    <>
                      {" · "}
                      <a
                        href={data.document.sourceUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="text-[var(--accent)] underline"
                      >
                        原文出处
                      </a>
                    </>
                  )}
                </p>
              </>
            )}
            {activeSection.heading && (
              <h2 className="font-reading mb-4 mt-8 text-2xl font-bold">{activeSection.heading}</h2>
            )}

            <div
              className="font-reading mt-6"
              style={{ fontSize: `${fontSize}px`, lineHeight: props.profile.lineHeightPct / 100 }}
            >
              {activeSection.paragraphs.map((paragraph, pIdx) => (
                <div key={pIdx} className="mb-5">
                  <p>
                    {mode === "sentence"
                      ? splitSentences(paragraph).map((sentence, sIdx) => (
                          <span key={sIdx}>
                            <button
                              type="button"
                              aria-label={`拆解句子：${sentence.slice(0, 40)}`}
                              onClick={() => setSentenceCard(sentence)}
                              className="rounded px-0.5 text-left align-baseline hover:bg-[var(--surface-alt)]"
                              style={{ fontSize: "inherit", lineHeight: "inherit", minHeight: 0 }}
                            >
                              {sentence}
                            </button>{" "}
                          </span>
                        ))
                      : paragraph.split(/(\s+)/).map((token, tIdx) => {
                          if (/^\s+$/.test(token)) return <span key={tIdx}> </span>;
                          const norm = normalizeToken(token);
                          const isWord = /^[a-z][a-z'-]*$/.test(norm);
                          if (!isWord) return <span key={tIdx}>{token}</span>;
                          const gloss = savedMap.get(norm);
                          return (
                            <span
                              key={tIdx}
                              role="button"
                              tabIndex={0}
                              aria-label={`查词 ${norm}`}
                              className={gloss ? "saved-word" : "tap-word"}
                              title={gloss ?? undefined}
                              onClick={() =>
                                setWordCard({ word: norm, sentence: sentenceOf(paragraph, norm) })
                              }
                              onKeyDown={(e) => {
                                if (e.key === "Enter")
                                  setWordCard({ word: norm, sentence: sentenceOf(paragraph, norm) });
                              }}
                            >
                              {token}
                            </span>
                          );
                        })}
                  </p>

                  <div className="font-ui mt-1 flex items-center gap-3 text-[13px]">
                    <button
                      type="button"
                      aria-label={`翻译第 ${pIdx + 1} 段`}
                      onClick={() =>
                        paraTranslation[pIdx]
                          ? setParaTranslation((prev) => {
                              const next = { ...prev };
                              delete next[pIdx];
                              return next;
                            })
                          : translatePara.mutate({ index: pIdx, paragraph })
                      }
                      className="py-1 text-[var(--dim)]"
                    >
                      {translatePara.isPending && translatePara.variables?.index === pIdx
                        ? "翻译中…"
                        : paraTranslation[pIdx]
                          ? "收起译文"
                          : "译本段"}
                    </button>
                    <button
                      type="button"
                      aria-label={`朗读第 ${pIdx + 1} 段`}
                      onClick={() => speak(paragraph)}
                      className="flex items-center gap-1 py-1 text-[var(--dim)]"
                    >
                      <Volume2 size={14} /> 朗读
                    </button>
                    <button
                      type="button"
                      aria-label={`拆解第 ${pIdx + 1} 段的句子`}
                      onClick={() => setSelectedPara(selectedPara === pIdx ? null : pIdx)}
                      className="py-1 text-[var(--dim)]"
                    >
                      拆句
                    </button>
                  </div>
                  {selectedPara === pIdx && (
                    <div className="font-ui mt-1 flex flex-col gap-1 rounded-xl bg-[var(--surface-alt)] p-3 text-sm">
                      {splitSentences(paragraph).map((sentence, sIdx) => (
                        <button
                          key={sIdx}
                          type="button"
                          onClick={() => setSentenceCard(sentence)}
                          className="rounded-lg px-2 py-2 text-left leading-6 hover:bg-[var(--surface)]"
                        >
                          {sentence}
                        </button>
                      ))}
                    </div>
                  )}
                  {paraTranslation[pIdx] && (
                    <p className="font-ui mt-2 rounded-xl bg-[var(--surface)] p-3 text-[15px] leading-7 text-[var(--dim)]">
                      {paraTranslation[pIdx]}
                    </p>
                  )}
                </div>
              ))}
            </div>

            {/* Section navigation */}
            <nav aria-label="章节导航" className="font-ui mt-10 flex items-center justify-between gap-3">
              <button
                type="button"
                disabled={currentSection === 0}
                onClick={() => goSection(currentSection - 1)}
                className="flex items-center gap-1 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-2.5 font-medium disabled:opacity-40"
              >
                <ChevronLeft size={16} /> 上一章
              </button>
              <span className="text-sm text-[var(--dim)]">
                {sections.length > 1 ? `第 ${currentSection + 1} / ${sections.length} 章` : "全文"}
              </span>
              {isLastSection ? (
                <button
                  type="button"
                  onClick={() => {
                    persistPosition(currentSection, true);
                    void queryClient.invalidateQueries({ queryKey: ["home"] });
                    props.onBack();
                  }}
                  className="rounded-xl bg-[var(--accent)] px-4 py-2.5 font-semibold text-[var(--on-accent)]"
                >
                  读完了
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => goSection(currentSection + 1)}
                  className="flex items-center gap-1 rounded-xl bg-[var(--accent)] px-4 py-2.5 font-semibold text-[var(--on-accent)]"
                >
                  下一章 <ChevronRight size={16} />
                </button>
              )}
            </nav>
            {sections.length > 1 && (
              <label className="font-ui mt-4 flex items-center gap-2 text-sm text-[var(--dim)]">
                跳到章节
                <select
                  aria-label="跳到章节"
                  value={currentSection}
                  onChange={(e) => goSection(Number(e.target.value))}
                  className="min-w-0 flex-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 py-2 text-[var(--text)]"
                >
                  {sections.map((s, i) => (
                    <option key={i} value={i}>
                      {i + 1}. {s.heading || `第 ${i + 1} 章`}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </article>
        </div>

        {/* Word / sentence panel: side panel on iPad, bottom sheet on phone */}
        {(wordCard || sentenceCard) && (
          <aside className="fixed inset-x-0 bottom-0 z-30 max-h-[72vh] overflow-y-auto rounded-t-3xl border-t border-[var(--border)] bg-[var(--surface)] p-5 pb-safe shadow-2xl md:static md:max-h-none md:w-96 md:shrink-0 md:rounded-none md:border-l md:border-t-0 md:shadow-none">
            {wordCard && (
              <WordPanel
                key={`${wordCard.word}|${wordCard.sentence}`}
                word={wordCard.word}
                sentence={wordCard.sentence}
                docId={props.docId}
                docTitle={data.document.title}
                today={props.today}
                onClose={() => setWordCard(null)}
              />
            )}
            {sentenceCard && !wordCard && (
              <SentencePanel
                key={sentenceCard}
                sentence={sentenceCard}
                docId={props.docId}
                docTitle={data.document.title}
                today={props.today}
                onClose={() => setSentenceCard(null)}
                onLookupWord={(w) => setWordCard({ word: w, sentence: sentenceCard })}
              />
            )}
          </aside>
        )}
      </div>
    </div>
  );
}

function WordPanel(props: {
  word: string;
  sentence: string;
  docId: number;
  docTitle: string;
  today: string;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const lookup = useQuery({
    queryKey: ["word", props.word, props.sentence],
    queryFn: () => api.lookupWord({ word: props.word, sentence: props.sentence }),
  });
  const [saved, setSaved] = useState(false);
  const save = useMutation({
    mutationFn: (data: WordLookup) =>
      api.saveVocab({
        word: data.word,
        lemma: data.lemma,
        phonetic: data.phonetic,
        pos: data.pos,
        meaningZh: data.meaningZh,
        explanationEn: data.explanationEn,
        exampleEn: data.exampleEn,
        exampleZh: data.exampleZh,
        contextSentence: props.sentence,
        sourceTitle: props.docTitle,
        documentId: props.docId,
        today: props.today,
      }),
    onSuccess: () => {
      setSaved(true);
      void queryClient.invalidateQueries({ queryKey: ["home"] });
      void queryClient.invalidateQueries({ queryKey: ["document", props.docId] });
      void queryClient.invalidateQueries({ queryKey: ["vocab"] });
    },
    onError: () => {},
  });

  const data = lookup.data;
  const isSaved = saved || data?.alreadySaved;

  return (
    <div>
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="font-reading text-3xl font-bold">{data?.lemma ?? props.word}</p>
          <p className="mt-1 text-sm text-[var(--dim)]">
            {data?.phonetic} {data?.pos}
          </p>
        </div>
        <div className="flex gap-1">
          <button
            type="button"
            aria-label="朗读这个词"
            onClick={() => speak(data?.lemma ?? props.word)}
            className="rounded-lg p-2 text-[var(--accent)]"
          >
            <Volume2 size={20} />
          </button>
          <button type="button" aria-label="关闭词卡" onClick={props.onClose} className="rounded-lg p-2">
            <X size={20} />
          </button>
        </div>
      </div>

      {lookup.isPending && (
        <p className="mt-4 flex items-center gap-2 text-sm text-[var(--dim)]">
          <Loader2 className="animate-spin" size={16} /> 结合这句话的意思解释中…
        </p>
      )}
      {lookup.error && <p className="mt-4 text-sm">查词失败，检查网络后再点一次。</p>}
      {data && (
        <>
          <p className="mt-4 text-lg font-semibold leading-7">{data.meaningZh}</p>
          {data.explanationEn && (
            <p className="font-reading mt-2 leading-7 text-[var(--dim)]">{data.explanationEn}</p>
          )}
          <div className="mt-4 rounded-xl bg-[var(--surface-alt)] p-3">
            <p className="text-xs font-semibold text-[var(--dim)]">例句</p>
            <p className="font-reading mt-1 leading-6">{data.exampleEn}</p>
            <p className="mt-1 text-sm leading-6 text-[var(--dim)]">{data.exampleZh}</p>
          </div>
          {data.collocation && <p className="mt-3 text-sm leading-6">搭配：{data.collocation}</p>}
          {props.sentence && (
            <div className="mt-3">
              <p className="text-xs font-semibold text-[var(--dim)]">原句</p>
              <p className="font-reading mt-1 text-sm leading-6 text-[var(--dim)]">{props.sentence}</p>
            </div>
          )}
          <button
            type="button"
            disabled={isSaved || save.isPending}
            onClick={() => save.mutate(data)}
            className={`mt-5 flex w-full items-center justify-center gap-2 rounded-xl px-4 py-3 font-semibold ${
              isSaved
                ? "bg-[var(--amber-bg)] text-[var(--amber)]"
                : "bg-[var(--accent)] text-[var(--on-accent)]"
            }`}
          >
            {isSaved ? <BookmarkCheck size={18} /> : <Bookmark size={18} />}
            {isSaved ? "已在生词本（文中会高亮提醒）" : "加入生词本"}
          </button>
        </>
      )}
    </div>
  );
}

function SentencePanel(props: {
  sentence: string;
  docId: number;
  docTitle: string;
  today: string;
  onClose: () => void;
  onLookupWord: (word: string) => void;
}) {
  const help = useQuery({
    queryKey: ["sentence", props.sentence],
    queryFn: () => api.explainSentence({ sentence: props.sentence }),
  });
  const data: SentenceHelp | undefined = help.data;
  return (
    <div>
      <div className="flex items-start justify-between gap-3">
        <p className="font-semibold text-[var(--accent)]">长难句拆解</p>
        <div className="flex gap-1">
          <button
            type="button"
            aria-label="朗读这句话"
            onClick={() => speak(props.sentence)}
            className="rounded-lg p-2 text-[var(--accent)]"
          >
            <Volume2 size={20} />
          </button>
          <button type="button" aria-label="关闭拆解" onClick={props.onClose} className="rounded-lg p-2">
            <X size={20} />
          </button>
        </div>
      </div>
      <p className="font-reading mt-2 leading-7">{props.sentence}</p>
      {help.isPending && (
        <p className="mt-4 flex items-center gap-2 text-sm text-[var(--dim)]">
          <Loader2 className="animate-spin" size={16} /> 拆解中…
        </p>
      )}
      {help.error && <p className="mt-4 text-sm">拆解失败，检查网络后再试。</p>}
      {data && (
        <>
          <div className="mt-4">
            <p className="text-xs font-semibold text-[var(--dim)]">中文翻译</p>
            <p className="mt-1 leading-7">{data.translationZh}</p>
          </div>
          <div className="mt-4 rounded-xl bg-[var(--surface-alt)] p-3">
            <p className="text-xs font-semibold text-[var(--dim)]">简单英文重述</p>
            <p className="font-reading mt-1 leading-7">{data.simplifiedEn}</p>
          </div>
          <div className="mt-4">
            <p className="text-xs font-semibold text-[var(--dim)]">结构拆解</p>
            <p className="mt-1 whitespace-pre-line leading-7">{data.structureZh}</p>
          </div>
          {data.keyWords.length > 0 && (
            <div className="mt-4">
              <p className="text-xs font-semibold text-[var(--dim)]">句中生词（点开可存入生词本）</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {data.keyWords.map((kw) => (
                  <button
                    key={kw.word}
                    type="button"
                    onClick={() => props.onLookupWord(kw.word.toLowerCase())}
                    className="rounded-full bg-[var(--amber-bg)] px-3 py-1.5 text-sm font-medium text-[var(--amber)]"
                  >
                    {kw.word} · {kw.meaningZh}
                  </button>
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Vocabulary book
// ---------------------------------------------------------------------------

function masteryLabel(word: VocabWord): string {
  if (word.reps === 0) return "新词";
  if (word.intervalDays >= 30) return "已掌握";
  return "复习中";
}

function VocabView(props: {
  today: string;
  onGoReview: () => void;
  onOpenDoc: (id: number) => void;
}) {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [expanded, setExpanded] = useState<number | null>(null);
  const vocab = useQuery({
    queryKey: ["vocab", props.today, search],
    queryFn: () => api.listVocab({ today: props.today, dueOnly: false, search }),
  });
  const del = useMutation({
    mutationFn: (id: number) => api.deleteVocab({ id }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["vocab"] });
      void queryClient.invalidateQueries({ queryKey: ["home"] });
    },
    onError: () => {},
  });
  const exportWords = useMutation({
    mutationFn: () => api.exportVocab({}),
    onSuccess: (res) => {
      const blob = new Blob([res.tsv], { type: "text/tab-separated-values;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "生词本-anki.tsv";
      a.click();
      URL.revokeObjectURL(url);
    },
    onError: () => {},
  });

  const words = vocab.data?.words ?? [];
  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-reading text-3xl font-bold">生词本</h1>
          <p className="mt-1 text-sm text-[var(--dim)]">
            共 {vocab.data?.total ?? 0} 个 · 今天待复习 {vocab.data?.dueCount ?? 0} 个
          </p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => exportWords.mutate()}
            disabled={!vocab.data?.total}
            className="flex items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-2.5 font-medium disabled:opacity-40"
          >
            <Download size={16} /> 导出 Anki
          </button>
          <button
            type="button"
            onClick={props.onGoReview}
            disabled={!vocab.data?.dueCount}
            className="rounded-xl bg-[var(--accent)] px-4 py-2.5 font-semibold text-[var(--on-accent)] disabled:opacity-40"
          >
            开始复习
          </button>
        </div>
      </div>

      <label className="mt-5 flex items-center gap-2 rounded-xl bg-[var(--surface)] px-4 py-1">
        <Search size={18} className="shrink-0 text-[var(--dim)]" />
        <input
          {...FIELDS.listVocab.search}
          aria-label="搜索生词"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="搜单词或中文意思"
          className="min-w-0 flex-1 bg-transparent py-2.5 outline-none"
        />
      </label>

      {vocab.isPending && <p className="py-10 text-[var(--dim)]">加载中…</p>}
      {vocab.data && words.length === 0 && (
        <section className="mt-6 rounded-2xl bg-[var(--surface)] p-6 text-center">
          <BookMarked className="mx-auto text-[var(--accent)]" size={28} />
          <p className="mt-3 font-semibold">{search ? "没搜到这个词" : "生词本还是空的"}</p>
          <p className="mx-auto mt-1 max-w-md text-sm leading-6 text-[var(--dim)]">
            读文章时点任意单词，点「加入生词本」，它就会带着原句和例句存到这里；之后在任何文章里再遇到都会高亮提醒。
          </p>
        </section>
      )}

      <div className="mt-4 flex flex-col gap-3">
        {words.map((word) => (
          <article key={word.id} className="rounded-2xl bg-[var(--surface)] p-4">
            <div className="flex items-start gap-3">
              <button
                type="button"
                onClick={() => setExpanded(expanded === word.id ? null : word.id)}
                className="min-w-0 flex-1 text-left"
                aria-label={`查看 ${word.lemma} 详情`}
              >
                <span className="font-reading text-xl font-bold">{word.lemma}</span>
                <span className="ml-2 text-sm text-[var(--dim)]">
                  {word.phonetic} {word.pos}
                </span>
                <span className="mt-0.5 block leading-6">{word.meaningZh}</span>
              </button>
              <span className="shrink-0 rounded-full bg-[var(--surface-alt)] px-2.5 py-1 text-xs font-medium text-[var(--accent)]">
                {masteryLabel(word)}
              </span>
              <button
                type="button"
                aria-label={`朗读 ${word.lemma}`}
                onClick={() => speak(word.lemma)}
                className="shrink-0 rounded-lg p-2 text-[var(--accent)]"
              >
                <Volume2 size={18} />
              </button>
            </div>
            <p className="mt-1 text-xs text-[var(--dim)]">
              下次复习 {word.dueDate} · 已复习 {word.reps} 次
              {word.sourceTitle ? ` · 出自《${word.sourceTitle}》` : ""}
            </p>
            {expanded === word.id && (
              <div className="mt-3 border-t border-[var(--border)] pt-3">
                {word.explanationEn && (
                  <p className="font-reading leading-6 text-[var(--dim)]">{word.explanationEn}</p>
                )}
                <p className="mt-2 text-xs font-semibold text-[var(--dim)]">例句</p>
                <p className="font-reading mt-0.5 leading-6">{word.exampleEn}</p>
                <p className="text-sm leading-6 text-[var(--dim)]">{word.exampleZh}</p>
                {word.contextSentence && (
                  <>
                    <p className="mt-3 text-xs font-semibold text-[var(--dim)]">遇见它的原句</p>
                    <p className="font-reading mt-0.5 text-sm leading-6 text-[var(--dim)]">
                      {word.contextSentence}
                    </p>
                  </>
                )}
                <div className="mt-3 flex gap-2">
                  {word.documentId && (
                    <button
                      type="button"
                      onClick={() => props.onOpenDoc(word.documentId as number)}
                      className="rounded-lg border border-[var(--border)] px-3 py-2 text-sm font-medium"
                    >
                      回原文看
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => del.mutate(word.id)}
                    className="flex items-center gap-1 rounded-lg px-3 py-2 text-sm text-red-600"
                  >
                    <Trash2 size={15} /> 移出生词本
                  </button>
                </div>
              </div>
            )}
          </article>
        ))}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Review (spaced repetition flashcards)
// ---------------------------------------------------------------------------

function ReviewView({ today }: { today: string }) {
  const queryClient = useQueryClient();
  const vocab = useQuery({
    queryKey: ["vocab-due", today],
    queryFn: () => api.listVocab({ today, dueOnly: true, search: "" }),
  });
  const [queue, setQueue] = useState<VocabWord[] | null>(null);
  const [index, setIndex] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [doneCount, setDoneCount] = useState(0);

  useEffect(() => {
    if (queue === null && vocab.data) setQueue(vocab.data.words);
  }, [vocab.data, queue]);

  const grade = useMutation({
    mutationFn: (args: { id: number; grade: "forgot" | "fuzzy" | "remembered" }) =>
      api.reviewVocab({ id: args.id, grade: args.grade, today }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["home"] });
      void queryClient.invalidateQueries({ queryKey: ["vocab"] });
    },
    onError: () => {},
  });

  const current = queue?.[index];
  const total = queue?.length ?? 0;

  const answer = (g: "forgot" | "fuzzy" | "remembered") => {
    if (!current) return;
    grade.mutate({ id: current.id, grade: g });
    setDoneCount((n) => n + 1);
    setRevealed(false);
    setIndex((i) => i + 1);
  };

  return (
    <div>
      <h1 className="font-reading text-3xl font-bold">复习</h1>
      <p className="mt-1 text-sm text-[var(--dim)]">
        按遗忘曲线安排：记得越牢，下次间隔越长。先想意思，再翻卡核对。
      </p>

      {vocab.isPending && <p className="py-10 text-[var(--dim)]">加载中…</p>}

      {queue !== null && total === 0 && (
        <section className="mt-6 rounded-2xl bg-[var(--surface)] p-6 text-center">
          <GraduationCap className="mx-auto text-[var(--accent)]" size={30} />
          <p className="mt-3 font-semibold">今天没有要复习的词</p>
          <p className="mx-auto mt-1 max-w-md text-sm leading-6 text-[var(--dim)]">
            去读一篇新文章，遇到生词点一下存进生词本，明天就会出现在这里。
          </p>
        </section>
      )}

      {queue !== null && total > 0 && !current && (
        <section className="mt-6 rounded-2xl bg-[var(--surface)] p-6 text-center">
          <GraduationCap className="mx-auto text-[var(--accent)]" size={30} />
          <p className="mt-3 text-lg font-semibold">这一轮复习完了，共 {doneCount} 个</p>
          <p className="mt-1 text-sm text-[var(--dim)]">下次到期时它们会再出现。去读点新的吧。</p>
        </section>
      )}

      {current && (
        <div className="mx-auto mt-6 max-w-xl">
          <p className="text-center text-sm text-[var(--dim)]">
            {index + 1} / {total}
          </p>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[var(--surface-alt)]">
            <div
              className="h-full rounded-full bg-[var(--accent)]"
              style={{ width: `${Math.round((index / total) * 100)}%` }}
            />
          </div>
          <article className="mt-4 rounded-3xl bg-[var(--surface)] p-6 text-center md:p-8">
            <p className="font-reading text-4xl font-bold">{current.lemma}</p>
            <p className="mt-2 text-sm text-[var(--dim)]">
              {current.phonetic} {current.pos}
            </p>
            <button
              type="button"
              aria-label="朗读这个词"
              onClick={() => speak(current.lemma)}
              className="mt-2 rounded-full bg-[var(--surface-alt)] p-2.5 text-[var(--accent)]"
            >
              <Volume2 size={20} />
            </button>
            {current.contextSentence && (
              <p className="font-reading mx-auto mt-4 max-w-md leading-7 text-[var(--dim)]">
                “{current.contextSentence}”
              </p>
            )}
            {!revealed ? (
              <button
                type="button"
                onClick={() => setRevealed(true)}
                className="mt-6 w-full rounded-xl bg-[var(--accent)] px-4 py-3.5 font-semibold text-[var(--on-accent)]"
              >
                想好了，翻卡看意思
              </button>
            ) : (
              <>
                <div className="mt-5 border-t border-[var(--border)] pt-4 text-left">
                  <p className="text-lg font-semibold leading-7">{current.meaningZh}</p>
                  {current.explanationEn && (
                    <p className="font-reading mt-1 leading-6 text-[var(--dim)]">{current.explanationEn}</p>
                  )}
                  <p className="font-reading mt-3 leading-6">{current.exampleEn}</p>
                  <p className="text-sm leading-6 text-[var(--dim)]">{current.exampleZh}</p>
                </div>
                <div className="mt-5 grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => answer("forgot")}
                    className="rounded-xl bg-red-50 px-2 py-3 font-semibold text-red-700"
                  >
                    忘了
                    <span className="block text-xs font-normal">明天再来</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => answer("fuzzy")}
                    className="rounded-xl bg-[var(--amber-bg)] px-2 py-3 font-semibold text-[var(--amber)]"
                  >
                    模糊
                    <span className="block text-xs font-normal">间隔基本不变</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => answer("remembered")}
                    className="rounded-xl bg-[var(--accent)] px-2 py-3 font-semibold text-[var(--on-accent)]"
                  >
                    记得
                    <span className="block text-xs font-normal">拉长间隔</span>
                  </button>
                </div>
              </>
            )}
          </article>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------

function SettingsView(props: { profile: Home["profile"]; onSaved: () => void }) {
  const [level, setLevel] = useState(props.profile.level);
  const [interests, setInterests] = useState<string[]>(props.profile.interests);
  const [goal, setGoal] = useState(props.profile.dailyGoalMin);
  const [fontSize, setFontSize] = useState(props.profile.fontSize);
  const [lineHeight, setLineHeight] = useState(props.profile.lineHeightPct);
  const [theme, setTheme] = useState(props.profile.theme);
  const [savedNote, setSavedNote] = useState("");

  const save = useMutation({
    mutationFn: () =>
      api.updateProfile({
        level,
        interests,
        dailyGoalMin: goal,
        fontSize,
        lineHeightPct: lineHeight,
        theme: theme as "auto" | "light" | "dark" | "sepia",
      }),
    onSuccess: () => {
      setSavedNote("已保存。明天的推荐会按新设置挑选，也可以去今日推荐点「换一批」立刻生效。");
      props.onSaved();
    },
    onError: () => setSavedNote("保存失败，再试一次。"),
  });

  const toggleInterest = (tag: string) =>
    setInterests((prev) => (prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]));

  return (
    <div className="max-w-2xl">
      <h1 className="font-reading text-3xl font-bold">设置</h1>
      <p className="mt-1 text-sm leading-6 text-[var(--dim)]">
        水平与兴趣决定每日推荐挑什么、查词讲解到什么深度；改完保存即可。
      </p>

      <section className="mt-6 rounded-2xl bg-[var(--surface)] p-5">
        <h2 className="font-semibold">我的英语水平</h2>
        <div className="mt-3 flex flex-col gap-2">
          {LEVELS.map((lv) => (
            <label
              key={lv}
              className={`flex cursor-pointer items-center gap-3 rounded-xl border px-4 py-3 ${
                level === lv ? "border-[var(--accent)] bg-[var(--surface-alt)] font-semibold" : "border-[var(--border)]"
              }`}
            >
              <input
                type="radio"
                name="level"
                value={lv}
                checked={level === lv}
                onChange={() => setLevel(lv)}
                className="h-5 w-5 accent-[var(--accent)]"
              />
              {lv}
            </label>
          ))}
        </div>
      </section>

      <section className="mt-4 rounded-2xl bg-[var(--surface)] p-5">
        <h2 className="font-semibold">感兴趣的领域（可多选）</h2>
        <p className="mt-1 text-sm text-[var(--dim)]">每天还会加一篇你圈子之外的，帮你破信息茧房。</p>
        <div className="mt-3 flex flex-wrap gap-2">
          {ALL_INTERESTS.map((tag) => (
            <button
              key={tag}
              type="button"
              aria-label={`兴趣 ${tag}`}
              aria-pressed={interests.includes(tag)}
              onClick={() => toggleInterest(tag)}
              className={`rounded-full px-4 py-2 text-sm font-medium ${
                interests.includes(tag)
                  ? "bg-[var(--accent)] text-[var(--on-accent)]"
                  : "bg-[var(--surface-alt)] text-[var(--dim)]"
              }`}
            >
              {tag}
            </button>
          ))}
        </div>
      </section>

      <section className="mt-4 rounded-2xl bg-[var(--surface)] p-5">
        <h2 className="font-semibold">阅读习惯与外观</h2>
        <label className="mt-4 block text-sm">
          每日目标：{goal} 分钟
          <input
            aria-label="每日阅读目标分钟"
            type="range"
            min={5}
            max={60}
            step={5}
            value={goal}
            onChange={(e) => setGoal(Number(e.target.value))}
            className="mt-1 w-full accent-[var(--accent)]"
          />
        </label>
        <label className="mt-3 block text-sm">
          正文字号：{fontSize}px
          <input
            aria-label="正文字号"
            type="range"
            min={16}
            max={28}
            step={1}
            value={fontSize}
            onChange={(e) => setFontSize(Number(e.target.value))}
            className="mt-1 w-full accent-[var(--accent)]"
          />
        </label>
        <label className="mt-3 block text-sm">
          行距：{(lineHeight / 100).toFixed(2)}
          <input
            aria-label="行距"
            type="range"
            min={140}
            max={220}
            step={5}
            value={lineHeight}
            onChange={(e) => setLineHeight(Number(e.target.value))}
            className="mt-1 w-full accent-[var(--accent)]"
          />
        </label>
        <p className="font-reading mt-3 rounded-xl bg-[var(--surface-alt)] p-4" style={{ fontSize, lineHeight: lineHeight / 100 }}>
          The quick brown fox jumps over the lazy dog. Reading a little every day beats cramming once a month.
        </p>
        <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label="阅读主题">
          {[
            ["auto", "跟随系统"],
            ["light", "浅色"],
            ["sepia", "护眼纸色"],
            ["dark", "深色"],
          ].map(([value, label]) => (
            <button
              key={value}
              type="button"
              aria-label={`主题 ${label}`}
              aria-pressed={theme === value}
              onClick={() => setTheme(value as string)}
              className={`rounded-full px-4 py-2 text-sm font-medium ${
                theme === value ? "bg-[var(--accent)] text-[var(--on-accent)]" : "bg-[var(--surface-alt)] text-[var(--dim)]"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </section>

      <button
        type="button"
        onClick={() => save.mutate()}
        disabled={save.isPending || interests.length === 0}
        className="mt-5 w-full rounded-xl bg-[var(--accent)] px-4 py-3.5 font-semibold text-[var(--on-accent)] disabled:opacity-40"
      >
        {save.isPending ? "保存中…" : "保存设置"}
      </button>
      {interests.length === 0 && <p className="mt-2 text-sm text-[var(--amber)]">至少选一个感兴趣的领域。</p>}
      {savedNote && (
        <p role="status" className="mt-3 rounded-xl bg-[var(--surface-alt)] px-4 py-3 text-sm">
          {savedNote}
        </p>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Import: paste text / upload TXT·MD·EPUB / paste URL
// ---------------------------------------------------------------------------

function textToSections(text: string): { heading: string; paragraphs: string[] }[] {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const sections: { heading: string; paragraphs: string[] }[] = [];
  let current: { heading: string; paragraphs: string[] } = { heading: "", paragraphs: [] };
  let buffer: string[] = [];
  const flushBuffer = () => {
    const para = buffer.join(" ").trim();
    if (para) current.paragraphs.push(para);
    buffer = [];
  };
  const flushSection = () => {
    flushBuffer();
    if (current.paragraphs.length > 0) sections.push(current);
  };
  for (const rawLine of lines) {
    const line = rawLine.trim();
    const headingMatch = line.match(/^#{1,3}\s+(.+)$/) ?? line.match(/^(chapter\s+[\divxlc]+.*)$/i);
    if (headingMatch?.[1] && line.length < 120) {
      flushSection();
      current = { heading: headingMatch[1].trim(), paragraphs: [] };
    } else if (line === "") {
      flushBuffer();
    } else {
      buffer.push(line.replace(/^#{1,6}\s+/, ""));
    }
  }
  flushSection();
  return sections.length ? sections : [{ heading: "", paragraphs: [text.trim()] }];
}

// Minimal ZIP reader for EPUB (stored + deflate entries) using the native
// DecompressionStream — no third-party unzip dependency.
async function unzipEntries(file: File): Promise<Map<string, () => Promise<string>>> {
  const buf = new Uint8Array(await file.arrayBuffer());
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  // Find End Of Central Directory record.
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 66000); i--) {
    if (view.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error("这个文件不是有效的 EPUB（ZIP 结构损坏）。");
  const count = view.getUint16(eocd + 10, true);
  let offset = view.getUint32(eocd + 16, true);
  const entries = new Map<string, () => Promise<string>>();
  const decoder = new TextDecoder("utf-8");
  for (let n = 0; n < count; n++) {
    if (view.getUint32(offset, true) !== 0x02014b50) break;
    const method = view.getUint16(offset + 10, true);
    const compressedSize = view.getUint32(offset + 20, true);
    const nameLen = view.getUint16(offset + 28, true);
    const extraLen = view.getUint16(offset + 30, true);
    const commentLen = view.getUint16(offset + 32, true);
    const localOffset = view.getUint32(offset + 42, true);
    const name = decoder.decode(buf.slice(offset + 46, offset + 46 + nameLen));
    entries.set(name, async () => {
      const localNameLen = view.getUint16(localOffset + 26, true);
      const localExtraLen = view.getUint16(localOffset + 28, true);
      const dataStart = localOffset + 30 + localNameLen + localExtraLen;
      const compressed = buf.slice(dataStart, dataStart + compressedSize);
      if (method === 0) return decoder.decode(compressed);
      if (method !== 8) throw new Error("这个 EPUB 用了不支持的压缩方式。");
      const stream = new Blob([compressed as BlobPart])
        .stream()
        .pipeThrough(new DecompressionStream("deflate-raw"));
      return await new Response(stream).text();
    });
    offset += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}

async function parseEpub(file: File): Promise<{
  title: string;
  author: string;
  sections: { heading: string; paragraphs: string[] }[];
}> {
  const entries = await unzipEntries(file);
  const containerEntry = entries.get("META-INF/container.xml");
  if (!containerEntry) throw new Error("这个 EPUB 结构不完整（缺 container.xml）。");
  const containerXml = await containerEntry();
  const opfPath = containerXml.match(/full-path="([^"]+)"/)?.[1];
  if (!opfPath) throw new Error("这个 EPUB 里找不到目录文件。");
  const opfEntry = entries.get(opfPath);
  if (!opfEntry) throw new Error("这个 EPUB 里找不到目录文件。");
  const opfXml = await opfEntry();
  const doc = new DOMParser().parseFromString(opfXml, "application/xml");
  const title = doc.getElementsByTagName("dc:title")[0]?.textContent?.trim() ?? file.name;
  const author = doc.getElementsByTagName("dc:creator")[0]?.textContent?.trim() ?? "";
  const opfDir = opfPath.includes("/") ? opfPath.slice(0, opfPath.lastIndexOf("/") + 1) : "";

  const manifest = new Map<string, string>();
  for (const item of Array.from(doc.getElementsByTagName("item"))) {
    const id = item.getAttribute("id");
    const href = item.getAttribute("href");
    if (id && href) manifest.set(id, href);
  }
  const spineIds = Array.from(doc.getElementsByTagName("itemref"))
    .map((el) => el.getAttribute("idref"))
    .filter((x): x is string => Boolean(x));

  const sections: { heading: string; paragraphs: string[] }[] = [];
  for (const id of spineIds) {
    const href = manifest.get(id);
    if (!href) continue;
    const path = opfDir + decodeURIComponent(href.split("#")[0] ?? href);
    const entry = entries.get(path) ?? entries.get(decodeURIComponent(href));
    if (!entry) continue;
    const html = await entry();
    const page = new DOMParser().parseFromString(html, "text/html");
    const heading =
      page.querySelector("h1, h2, h3")?.textContent?.trim().slice(0, 200) ?? "";
    const paragraphs = Array.from(page.querySelectorAll("p"))
      .map((p) => p.textContent?.replace(/\s+/g, " ").trim() ?? "")
      .filter((p) => p.length > 0);
    if (paragraphs.length > 0) sections.push({ heading, paragraphs });
  }
  if (sections.length === 0) throw new Error("这个 EPUB 里没读到正文段落。");
  return { title, author, sections };
}

function ImportSheet(props: {
  onClose: () => void;
  onImported: (docId: number | null) => void;
}) {
  const [mode, setMode] = useState<"paste" | "file" | "url">("paste");
  const [title, setTitle] = useState("");
  const [author, setAuthor] = useState("");
  const [kind, setKind] = useState<"article" | "book">("article");
  const [text, setText] = useState("");
  const [url, setUrl] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const importDoc = useMutation({
    mutationFn: (args: {
      title: string;
      author: string;
      kind: "article" | "book";
      sections: { heading: string; paragraphs: string[] }[];
    }) => api.importDocument(args),
    onSuccess: (res) => props.onImported(res.documentId),
    onError: (e) => {
      setBusy(false);
      setError(e instanceof Error ? e.message : "导入失败，再试一次。");
    },
  });

  const importUrl = useMutation({
    mutationFn: () => api.importUrl({ url: url.trim() }),
    onSuccess: (res) => {
      if (res.fetching) props.onImported(null);
      else setError(res.error ?? "导入失败，检查一下链接。");
    },
    onError: () => setError("导入失败，检查一下链接再试。"),
  });

  const submitPaste = () => {
    if (!title.trim()) return setError("给这篇起个标题吧。");
    if (text.trim().length < 50) return setError("正文太短了，粘贴完整的文章或章节。");
    setError("");
    setBusy(true);
    importDoc.mutate({ title: title.trim(), author: author.trim(), kind, sections: textToSections(text) });
  };

  const handleFile = async (file: File) => {
    setError("");
    setBusy(true);
    try {
      const lower = file.name.toLowerCase();
      if (lower.endsWith(".epub")) {
        const parsed = await parseEpub(file);
        importDoc.mutate({
          title: parsed.title,
          author: parsed.author,
          kind: "book",
          sections: parsed.sections,
        });
      } else if (lower.endsWith(".txt") || lower.endsWith(".md") || lower.endsWith(".markdown")) {
        const content = await file.text();
        const fileTitle = file.name.replace(/\.(txt|md|markdown)$/i, "");
        importDoc.mutate({
          title: title.trim() || fileTitle,
          author: author.trim(),
          kind,
          sections: textToSections(content),
        });
      } else {
        setBusy(false);
        setError("目前支持 EPUB、TXT、Markdown 文件。PDF 可以先复制文字粘贴导入。");
      }
    } catch (e) {
      setBusy(false);
      setError(e instanceof Error ? e.message : "这个文件没能读出来，换一个试试。");
    }
  };

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/45 sm:items-center" role="dialog" aria-label="导入文章或书">
      <div className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-t-3xl bg-[var(--surface)] p-5 pb-safe text-[var(--text)] sm:rounded-3xl">
        <div className="flex items-center justify-between">
          <h2 className="font-reading text-xl font-bold">导入文章或书</h2>
          <button type="button" aria-label="关闭导入" onClick={props.onClose} className="rounded-lg p-2">
            <X size={20} />
          </button>
        </div>

        <div className="mt-4 flex rounded-full bg-[var(--surface-alt)] p-1 text-sm">
          {(
            [
              ["paste", "粘贴文本"],
              ["file", "上传文件"],
              ["url", "网页链接"],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              aria-label={label}
              onClick={() => setMode(value)}
              className={`flex-1 rounded-full px-3 py-2 ${mode === value ? "bg-[var(--surface)] font-semibold text-[var(--accent)]" : ""}`}
            >
              {label}
            </button>
          ))}
        </div>

        {mode !== "url" && (
          <div className="mt-4 grid gap-3">
            <label className="text-sm">
              标题{mode === "file" ? "（可留空，用文件名/书名）" : ""}
              <input
                {...FIELDS.importDocument.title}
                aria-label="标题"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="例如：The Making of Prince of Persia"
                className="mt-1 w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2.5 outline-none"
              />
            </label>
            <div className="flex gap-3">
              <label className="flex-1 text-sm">
                作者（可选）
                <input
                  {...FIELDS.importDocument.author}
                  aria-label="作者"
                  value={author}
                  onChange={(e) => setAuthor(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2.5 outline-none"
                />
              </label>
              <label className="text-sm">
                类型
                <select
                  aria-label="类型"
                  value={kind}
                  onChange={(e) => setKind(e.target.value as "article" | "book")}
                  className="mt-1 block rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2.5 outline-none"
                >
                  <option value="article">文章</option>
                  <option value="book">书</option>
                </select>
              </label>
            </div>
          </div>
        )}

        {mode === "paste" && (
          <>
            <label className="mt-3 block text-sm">
              英文正文（段落之间空一行；以 Chapter 或 # 开头的行会变成章节）
              <textarea
                aria-label="英文正文"
                value={text}
                onChange={(e) => setText(e.target.value)}
                rows={9}
                placeholder="Paste the English text here…"
                className="font-reading mt-1 w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2.5 leading-6 outline-none"
              />
            </label>
            <button
              type="button"
              onClick={submitPaste}
              disabled={busy}
              className="mt-4 w-full rounded-xl bg-[var(--accent)] px-4 py-3.5 font-semibold text-[var(--on-accent)] disabled:opacity-50"
            >
              {busy ? "导入中…" : "导入并开始读"}
            </button>
          </>
        )}

        {mode === "file" && (
          <div className="mt-4">
            <label className="flex cursor-pointer flex-col items-center gap-2 rounded-2xl border-2 border-dashed border-[var(--border)] px-4 py-8 text-center">
              <BookOpen size={28} className="text-[var(--accent)]" />
              <span className="font-semibold">选择 EPUB / TXT / Markdown 文件</span>
              <span className="text-sm text-[var(--dim)]">
                EPUB 会自动按章节拆分。文件只在你的设备上解析，正文存进书架。
              </span>
              <input
                aria-label="选择文件"
                type="file"
                accept=".epub,.txt,.md,.markdown"
                className="sr-only"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void handleFile(file);
                }}
              />
            </label>
            {busy && (
              <p className="mt-3 flex items-center gap-2 text-sm text-[var(--dim)]">
                <Loader2 className="animate-spin" size={16} /> 解析导入中…
              </p>
            )}
          </div>
        )}

        {mode === "url" && (
          <>
            <label className="mt-4 block text-sm">
              文章链接（免费可读的英文文章）
              <input
                {...FIELDS.importUrl.url}
                aria-label="文章链接"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://…"
                inputMode="url"
                className="mt-1 w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2.5 outline-none"
              />
            </label>
            <p className="mt-2 text-sm leading-6 text-[var(--dim)]">
              会在后台抓取全文放进书架，一般一两分钟。付费墙文章抓不到全文，可以改用粘贴文本。
            </p>
            <button
              type="button"
              onClick={() => {
                if (!/^https?:\/\//.test(url.trim())) return setError("链接要以 https:// 开头。");
                setError("");
                importUrl.mutate();
              }}
              disabled={importUrl.isPending}
              className="mt-4 w-full rounded-xl bg-[var(--accent)] px-4 py-3.5 font-semibold text-[var(--on-accent)] disabled:opacity-50"
            >
              {importUrl.isPending ? "启动抓取中…" : "抓取并导入"}
            </button>
          </>
        )}

        {error && (
          <p role="alert" className="mt-3 rounded-xl bg-[var(--amber-bg)] px-4 py-3 text-sm text-[var(--amber)]">
            {error}
          </p>
        )}
      </div>
    </div>
  );
}
