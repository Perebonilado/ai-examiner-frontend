import React, { FC, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/router";
import cn from "classnames";
import { Check, ChevronDown, Minus } from "lucide-react";
import { useDispatch } from "react-redux";
import { track } from "@/@shared/analytics/track";
import Button from "@/@shared/ui/Button";
import {
  VisualizeService,
  fetchChapterAudio,
  useGetChapterQuery,
  useGetChaptersQuery,
  useStartChapterMutation,
  useStartDocumentVideoMutation,
} from "@/api-services/visualize.service";
import {
  CHAPTER_TOO_LONG,
  ChapterManifestModel,
  ChapterStep,
  ChapterSummaryModel,
  VisualAllowanceModel,
  VisualSceneModel,
  errorCode,
  errorMessage,
  isVisualizeLimitError,
  isVoiceUnavailableError,
} from "@/models/visualize.model";
import Making from "./Making";
import { Cover, VoiceUnavailableCover, Waiting, usePageVideo } from "./PageVideo";
import PartsPlayer, { WatchPart } from "./PartsPlayer";

interface Props {
  documentId: string;
  documentTitle?: string;
  /** The page the student is on. */
  page: number;
  pageCount?: number;
  /** The video moved to another page: the reader follows. */
  onPage: (page: number) => void;
}

type Scope = "page" | "chapter" | "document";
const SCOPE_LABELS: Record<Scope, string> = { page: "Page", chapter: "Chapter", document: "Document" };
const SCOPE_KEY = "visualize_scope";
const FRAME = "rounded-none md:rounded-2xl";

const CHAPTER_STEPS: ChapterStep[] = ["planning", "drawing", "finishing"];
const clock = (ms: number) => {
  const s = Math.round(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};
const pagesLabel = (pages: number[]) =>
  pages.length > 1 ? `Pages ${pages[0]}–${pages[pages.length - 1]}` : `Page ${pages[0]}`;

/** The screen every scope shares: the video, its title, and the one switch. */
const Frame: FC<{
  stage: React.ReactNode;
  title: string;
  meta: string;
  scope: Scope;
  scopes: Scope[];
  onScope: (scope: Scope) => void;
  children?: React.ReactNode;
}> = ({ stage, title, meta, scope, scopes, onScope, children }) => (
  <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain bg-canvas">
    <div
      className="mx-auto flex w-full flex-col gap-5 pb-28 md:px-8 md:pb-12 md:pt-10"
      // As wide as the room allows, without pushing the title off a short screen.
      style={{ maxWidth: "max(480px, min(964px, calc((100dvh - 270px) * 16 / 9 + 64px)))" }}
    >
      {stage}
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-4 px-4 md:px-0">
        <div className="min-w-0 flex-1 basis-[260px]">
          <h1 className="text-[21px] font-bold leading-snug tracking-[-0.01em] text-ink" style={{ textWrap: "balance" } as React.CSSProperties}>
            {title}
          </h1>
          <p className="mt-1 text-[14px] text-subtle">{meta}</p>
        </div>
        {scopes.length > 1 && (
          <div role="group" aria-label="What to watch" className="flex w-full gap-0.5 rounded-xl bg-sunken p-[3px] sm:w-auto">
            {scopes.map((option) => (
              <button
                key={option}
                type="button"
                aria-pressed={option === scope}
                onClick={() => onScope(option)}
                className={cn(
                  "h-[46px] flex-1 rounded-[9px] px-[18px] text-[14px] font-semibold transition-colors sm:h-10 sm:flex-none",
                  option === scope
                    ? "bg-surface text-ink shadow-[0_1px_2px_rgba(16,12,40,.1),0_0_0_0.5px_rgba(16,12,40,.06)]"
                    : "text-subtle hover:text-ink"
                )}
              >
                {SCOPE_LABELS[option]}
              </button>
            ))}
          </div>
        )}
      </div>
      {children && <div className="px-4 md:px-0">{children}</div>}
    </div>
  </div>
);

type Shared = Props & { scope: Scope; scopes: Scope[]; onScope: (scope: Scope) => void };

// ---------------------------------------------------------------------------------------------
// One page
// ---------------------------------------------------------------------------------------------

const PageWatch: FC<Shared> = ({ documentId, page, pageCount, onPage, ...frame }) => {
  const { stage, title, meta } = usePageVideo({ documentId, page, pageCount, onPage, frameClassName: FRAME });
  return <Frame stage={stage} title={title} meta={meta} {...frame} />;
};

// ---------------------------------------------------------------------------------------------
// Several scenes as one video: a chapter, or every chapter of the document
// ---------------------------------------------------------------------------------------------

/** Makes the loader for one scene of a chapter: its drawing and its narration together. */
const usePartLoader = (documentId: string) => {
  const dispatch = useDispatch();
  return useCallback(
    (topicId: string, seq: number) => () => {
      const scene = dispatch(VisualizeService.endpoints.getChapterScene.initiate({ documentId, topicId, seq }) as any) as any;
      return Promise.all([
        (scene.unwrap() as Promise<VisualSceneModel>).finally(() => scene.unsubscribe()),
        fetchChapterAudio(documentId, topicId, seq),
      ]).then(([made, audioUrl]) => ({ scene: made, audioUrl }));
    },
    [dispatch, documentId]
  );
};

const partsOf = (manifest: ChapterManifestModel, loader: ReturnType<typeof usePartLoader>): WatchPart[] =>
  manifest.scenes
    .filter((scene) => scene.status === "ready")
    .map((scene) => ({
      key: `${manifest.topicId}#${scene.seq}`,
      label: pagesLabel(scene.pages),
      durationMs: scene.durationMs ?? 0,
      pages: scene.pages,
      load: loader(manifest.topicId, scene.seq),
    }));

const LimitCover: FC<{ error: unknown }> = ({ error }) => {
  const router = useRouter();
  return (
    <Cover>
      <p className="text-[15px] font-bold text-ink">Not enough Visualize pages left this month</p>
      <p className="max-w-[36ch] text-[13.5px] leading-relaxed text-subtle">{errorMessage(error) || "This needs more pages than you have left."}</p>
      <Button title="Upgrade plan" size="medium" onClick={() => router.push("/pricing")} />
    </Cover>
  );
};

/** What the video covers, and anything it leaves to the page. Closed until asked for. */
const Coverage: FC<{
  manifest: ChapterManifestModel;
  onJump: (seq: number, atMs: number) => void;
  onPage: (page: number) => void;
  failedParts: boolean;
  retrying: boolean;
  onRetry: () => void;
}> = ({ manifest, onJump, onPage, failedParts, retrying, onRetry }) => {
  const [open, setOpen] = useState(false);
  const points = manifest.coverage.reduce((sum, group) => sum + group.points.length, 0);
  const explained = manifest.coverage.reduce((sum, group) => sum + group.points.filter((point) => point.covered).length, 0);
  if (!points && !manifest.leftOut.length) return null;
  return (
    <div className="border-t border-line pt-3">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        className="flex min-h-[44px] w-full items-center gap-1.5 text-left text-[13.5px] font-semibold text-subtle hover:text-ink"
      >
        What this covers
        <span className="font-medium text-muted">
          · {explained === points ? `all ${points} points` : `${explained} of ${points} points`}
        </span>
        <ChevronDown size={15} className={cn("transition-transform", !open && "-rotate-90")} aria-hidden="true" />
      </button>
      {open && (
        <div className="grid gap-4 pb-2 pt-1">
          {manifest.leftOut.length > 0 && (
            <div className="rounded-xl bg-well px-3.5 py-3">
              <p className="text-[13px] font-semibold text-ink">Not in the video</p>
              <ul className="mt-1.5 grid gap-1.5">
                {manifest.leftOut.map((entry, index) => (
                  <li key={`${entry.page}-${index}`} className="text-[13px] leading-snug text-subtle">
                    <button type="button" onClick={() => onPage(entry.page)} className="font-semibold text-ink underline decoration-line underline-offset-2 hover:decoration-ink">
                      Page {entry.page}
                    </button>
                    : {entry.text} <span className="text-muted">{entry.why}</span>
                  </li>
                ))}
              </ul>
              {failedParts && (
                <div className="mt-2.5">
                  <Button title="Try those parts again" size="small" variant="outlined" disabled={retrying} onClick={onRetry} />
                </div>
              )}
            </div>
          )}
          {manifest.coverage.map((group) => (
            <div key={group.page}>
              <p className="text-[12px] font-semibold text-muted">Page {group.page}</p>
              <ul className="mt-1 grid gap-0.5">
                {group.points.map((point, index) => (
                  <li key={`${group.page}-${index}`}>
                    <button
                      type="button"
                      disabled={!point.covered || point.atMs === null}
                      onClick={() => point.atMs !== null && onJump(point.seq, point.atMs)}
                      className="flex min-h-[44px] w-full items-start gap-2.5 rounded-lg px-2 py-2.5 text-left transition-colors enabled:hover:bg-hover disabled:cursor-default"
                    >
                      <span className={cn("mt-0.5 shrink-0", point.covered ? "text-success" : "text-muted")}>
                        {point.covered ? <Check size={15} aria-hidden="true" /> : <Minus size={15} aria-hidden="true" />}
                      </span>
                      <span className={cn("min-w-0 flex-1 text-[14px] leading-snug", point.covered ? "text-ink" : "text-muted")}>
                        {point.text}
                        {!point.covered && <span className="sr-only"> (not in the video)</span>}
                      </span>
                      {point.covered && point.atMs !== null && <span className="shrink-0 text-[12.5px] tabular-nums text-muted">{clock(point.atMs)}</span>}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

const ChapterWatch: FC<Shared & { chapter?: ChapterSummaryModel; allowance?: VisualAllowanceModel }> = ({
  documentId,
  page,
  onPage,
  chapter,
  allowance,
  ...frame
}) => {
  const topicId = chapter?.topicId ?? "";
  const [startChapter, { isLoading: starting, error: startError, reset }] = useStartChapterMutation();
  // Kept in a ref: `reset` changes each time a request starts, and only a new chapter clears the answer.
  const resetRef = useRef(reset);
  resetRef.current = reset;
  useEffect(() => resetRef.current(), [topicId]);
  const ready = chapter?.status === "ready";
  const { currentData: manifest } = useGetChapterQuery({ documentId, topicId }, { skip: !ready, refetchOnMountOrArgChange: true });
  const loader = usePartLoader(documentId);
  const parts = useMemo(() => (manifest ? partsOf(manifest, loader) : []), [manifest, loader]);
  const [now, setNow] = useState<number[] | null>(null);
  const [jump, setJump] = useState<{ key: string; ms: number; id: number } | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    setNow(null);
    setJump(null);
    setFailed(false);
  }, [topicId]);

  const request = (retry = false) => {
    track("visualize_requested", { documentId, topicId, chapter: true, retry });
    startChapter({ documentId, topicId, retry });
  };

  let stage: React.ReactNode;
  if (!chapter) {
    stage = (
      <Cover>
        <p className="max-w-[32ch] text-[14.5px] leading-relaxed text-subtle">Page {page} is not part of a chapter.</p>
      </Cover>
    );
  } else if (isVisualizeLimitError(startError)) stage = <LimitCover error={startError} />;
  else if (isVoiceUnavailableError(startError)) stage = <VoiceUnavailableCover />;
  else if (errorCode(startError) === CHAPTER_TOO_LONG) {
    stage = (
      <Cover>
        <p className="max-w-[36ch] text-[14.5px] leading-relaxed text-subtle">{errorMessage(startError)}</p>
      </Cover>
    );
  } else if (chapter.status === "none") {
    stage = (
      <Cover>
        <p className="max-w-[30ch] text-[14.5px] leading-relaxed text-subtle">The whole chapter as one video, page after page, with nothing left out.</p>
        <Button title="Make the chapter video" size="medium" disabled={starting} onClick={() => request()} />
        <p className="max-w-[36ch] text-[12.5px] leading-relaxed text-muted">
          {chapter.pageCount} pages. It takes about a minute a page.
          {allowance && !allowance.unlimited ? ` Uses ${chapter.pageCount} of your ${allowance.remaining} pages left this month.` : ""}
        </p>
      </Cover>
    );
  } else if (chapter.status === "making") {
    stage = (
      <Cover>
        {chapter.step === "drawing" && chapter.scenesTotal ? (
          <Making
            label={`Making part ${Math.min(chapter.scenesTotal, chapter.scenesDone + 1)} of ${chapter.scenesTotal}`}
            done={chapter.scenesDone}
            steps={chapter.scenesTotal}
          />
        ) : (
          <Making
            label={chapter.step === "finishing" ? "Almost ready" : "Planning the chapter"}
            done={CHAPTER_STEPS.indexOf(chapter.step ?? "planning")}
            steps={CHAPTER_STEPS.length}
          />
        )}
      </Cover>
    );
  } else if (chapter.status === "failed" || failed || (manifest && !parts.length)) {
    stage = (
      <Cover>
        <p className="text-[14.5px] text-subtle">{chapter.reason || "This chapter could not be made."}</p>
        <Button title="Try again" size="small" disabled={starting} onClick={() => request(true)} />
      </Cover>
    );
  } else if (manifest && parts.length) {
    stage = (
      <PartsPlayer
        key={topicId}
        parts={parts}
        jump={jump}
        onPart={(part) => {
          setNow(part.pages);
          onPage(part.pages[0]);
        }}
        onPlayed={(part) => track("visualize_played", { documentId, topicId, chapter: true, part: part.key })}
        onFinished={() => track("visualize_finished", { documentId, topicId, chapter: true })}
        onFailed={() => setFailed(true)}
        fallback={<Waiting />}
        frameClassName={FRAME}
      />
    );
  } else stage = <Waiting />;

  const range = chapter ? `Pages ${chapter.startPage}–${chapter.endPage}` : `Page ${page}`;
  return (
    <Frame
      stage={stage}
      title={manifest?.title || chapter?.title || "Chapter"}
      meta={[range, ready && manifest ? clock(manifest.totalMs) : "", now ? `on ${pagesLabel(now).toLowerCase()} now` : ""].filter(Boolean).join(" · ")}
      {...frame}
    >
      {ready && manifest && (
        <Coverage
          manifest={manifest}
          onJump={(seq, atMs) => {
            const start = manifest.scenes.find((scene) => scene.seq === seq)?.startMs ?? 0;
            setJump({ key: `${topicId}#${seq}`, ms: Math.max(0, atMs - start), id: Date.now() });
          }}
          onPage={onPage}
          failedParts={manifest.scenes.some((scene) => scene.status === "failed")}
          retrying={starting}
          onRetry={() => request(true)}
        />
      )}
    </Frame>
  );
};

const DocumentWatch: FC<Shared & { chapters: ChapterSummaryModel[]; allowance?: VisualAllowanceModel }> = ({
  documentId,
  documentTitle,
  onPage,
  chapters,
  allowance,
  ...frame
}) => {
  const dispatch = useDispatch();
  const [startDocument, { isLoading: starting, error: startError }] = useStartDocumentVideoMutation();
  const readyIds = chapters.filter((chapter) => chapter.status === "ready").map((chapter) => chapter.topicId);
  const readyKey = readyIds.join(",");
  const makingCount = chapters.filter((chapter) => chapter.status === "making").length;
  const toMake = chapters.filter((chapter) => chapter.status === "none" || chapter.status === "failed");
  const pagesToMake = toMake.reduce((sum, chapter) => sum + chapter.pageCount, 0);

  // Every finished chapter's list of parts, fetched once each.
  const [manifests, setManifests] = useState<Record<string, ChapterManifestModel>>({});
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let cancelled = false;
    readyIds
      .filter((topicId) => !manifests[topicId])
      .forEach((topicId) => {
        const request = dispatch(VisualizeService.endpoints.getChapter.initiate({ documentId, topicId }) as any) as any;
        (request.unwrap() as Promise<ChapterManifestModel>)
          .then((manifest) => !cancelled && setManifests((previous) => ({ ...previous, [topicId]: manifest })))
          .catch(() => !cancelled && setFailed(true))
          .finally(() => request.unsubscribe());
      });
    return () => {
      cancelled = true;
    };
    // Only when the set of finished chapters changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [documentId, readyKey]);
  const loader = usePartLoader(documentId);
  const loadedAll = readyIds.length > 0 && readyIds.every((topicId) => manifests[topicId]);
  const parts = useMemo(
    () => (loadedAll ? readyIds.flatMap((topicId) => partsOf(manifests[topicId], loader)) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [loadedAll, readyKey, manifests, loader]
  );
  const totalMs = parts.reduce((sum, part) => sum + part.durationMs, 0);
  const [now, setNow] = useState<number[] | null>(null);

  const make = () => {
    track("visualize_requested", { documentId, document: true });
    startDocument({ documentId });
  };

  let stage: React.ReactNode;
  if (!chapters.length) {
    stage = (
      <Cover>
        <p className="max-w-[32ch] text-[14.5px] leading-relaxed text-subtle">This document has no chapters to make a video from yet.</p>
      </Cover>
    );
  } else if (isVisualizeLimitError(startError)) stage = <LimitCover error={startError} />;
  else if (isVoiceUnavailableError(startError)) stage = <VoiceUnavailableCover />;
  else if (!readyIds.length && makingCount) {
    stage = (
      <Cover>
        <Making label={`Making chapter 1 of ${chapters.length}`} done={0} steps={chapters.length} />
      </Cover>
    );
  } else if (!readyIds.length) {
    stage = (
      <Cover>
        <p className="max-w-[30ch] text-[14.5px] leading-relaxed text-subtle">The whole document as one video, chapter after chapter.</p>
        <Button title="Make the document video" size="medium" disabled={starting} onClick={make} />
        <p className="max-w-[36ch] text-[12.5px] leading-relaxed text-muted">
          {pagesToMake} pages in {toMake.length} chapters. It takes about a minute a page.
          {allowance && !allowance.unlimited ? ` Uses ${pagesToMake} of your ${allowance.remaining} pages left this month.` : ""}
        </p>
      </Cover>
    );
  } else if (failed) {
    stage = (
      <Cover>
        <p className="text-[14.5px] text-subtle">The video could not be loaded.</p>
      </Cover>
    );
  } else if (parts.length) {
    stage = (
      <PartsPlayer
        key={readyKey}
        parts={parts}
        onPart={(part) => {
          setNow(part.pages);
          onPage(part.pages[0]);
        }}
        onPlayed={(part) => track("visualize_played", { documentId, document: true, part: part.key })}
        onFinished={() => track("visualize_finished", { documentId, document: true })}
        onFailed={() => setFailed(true)}
        fallback={<Waiting />}
        frameClassName={FRAME}
      />
    );
  } else stage = <Waiting />;

  const some = readyIds.length > 0 && readyIds.length < chapters.length;
  return (
    <Frame
      stage={stage}
      title={documentTitle || "Whole document"}
      meta={[
        readyIds.length === chapters.length ? "Whole document" : `${readyIds.length} of ${chapters.length} chapters`,
        totalMs ? clock(totalMs) : "",
        now ? `on ${pagesLabel(now).toLowerCase()} now` : "",
      ]
        .filter(Boolean)
        .join(" · ")}
      {...frame}
    >
      {some && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-line pt-4">
          <p className="min-w-0 flex-1 basis-[240px] text-[13.5px] text-subtle">
            {makingCount
              ? `Making the rest: ${chapters.length - readyIds.length} chapters to go. They join the video as they finish.`
              : `${toMake.length} ${toMake.length === 1 ? "chapter is" : "chapters are"} not in the video yet (${pagesToMake} pages).`}
          </p>
          {!makingCount && toMake.length > 0 && <Button title="Make the rest" size="small" variant="outlined" disabled={starting} onClick={make} />}
        </div>
      )}
    </Frame>
  );
};

// ---------------------------------------------------------------------------------------------

/**
 * Watch: the reader's fourth view. The video takes the place of the page, and one switch under it
 * chooses what to watch: this page, this chapter, or the whole document.
 */
const WatchView: FC<Props> = (props) => {
  const { documentId, page } = props;
  const [polling, setPolling] = useState(0);
  const { data } = useGetChaptersQuery({ documentId }, { skip: !documentId, pollingInterval: polling, refetchOnMountOrArgChange: true });
  const chapters = useMemo(() => data?.chapters ?? [], [data]);
  const anyMaking = chapters.some((entry) => entry.status === "making");
  useEffect(() => setPolling(anyMaking ? 4000 : 0), [anyMaking]);
  const chapter = chapters.find((entry) => page >= entry.startPage && page <= entry.endPage);

  const [scope, setScope] = useState<Scope>("page");
  useEffect(() => {
    try {
      const saved = localStorage.getItem(SCOPE_KEY) as Scope | null;
      if (saved && saved in SCOPE_LABELS) setScope(saved);
    } catch {
      // Keep the default.
    }
  }, []);
  const choose = (next: Scope) => {
    setScope(next);
    try {
      localStorage.setItem(SCOPE_KEY, next);
    } catch {
      // Not saved; still switched for now.
    }
  };
  // A document without chapters only has pages to watch.
  const scopes: Scope[] = chapters.length ? ["page", "chapter", "document"] : ["page"];
  const active: Scope = scopes.includes(scope) ? scope : "page";
  const shared = { ...props, scope: active, scopes, onScope: choose };

  if (active === "chapter") return <ChapterWatch {...shared} chapter={chapter} allowance={data?.allowance} />;
  if (active === "document") return <DocumentWatch {...shared} chapters={chapters} allowance={data?.allowance} />;
  return <PageWatch {...shared} />;
};

export default WatchView;
