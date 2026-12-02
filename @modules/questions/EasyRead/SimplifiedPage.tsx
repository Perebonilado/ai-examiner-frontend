import React, { FC, MutableRefObject, forwardRef, useCallback, useMemo, useRef } from "react";
import cn from "classnames";
import s from "./reader.module.css";
import PageTurner from "./PageTurner";
import cleanSimplifiedHtml from "./cleanSimplifiedHtml";
import { PageMedia, VideoPageFoot, WatchPageButton, useWatchSwipe } from "./Visualize/PageFlip";
import { useDeepDiveMarks } from "./DeepDive/useDeepDiveMarks";

interface Props {
  pageNumber: number;
  /** Null until the page has been simplified. */
  html: string | null;
  status?: "pending" | "running" | "done" | "failed";
  /** Narrower card for the side-by-side pane. */
  compact?: boolean;
  /** One page layout: show previous / next with the page number. */
  turner?: { totalPages: number; onTurn: (page: number) => void };
  /** Lets this page flip between its text and its video. */
  media?: PageMedia;
}

/** While a page is being simplified: a quiet placeholder roughly the height of a page. */
const PagePlaceholder: FC<{ pageNumber: number }> = ({ pageNumber }) => (
  <div aria-hidden="true" className="min-h-[360px]">
    <p className="mb-6 text-[13px] text-muted">Simplifying page {pageNumber}…</p>
    {[92, 86, 95, 74, 0, 90, 83, 88, 60].map((width, i) =>
      width ? (
        <span
          key={i}
          className="mb-3 block h-[7px] rounded-[2px] bg-sunken motion-safe:animate-pulse"
          style={{ width: `${width}%` }}
        />
      ) : (
        <span key={i} className="block h-5" />
      )
    )}
  </div>
);

/** One simplified page: a white page on the grey canvas, typeset like EasiRead's reading column,
    with its page number at the foot. The card's width is set in `ch` of the reading size, so a
    bigger text size widens the page instead of squeezing the line. Shows a placeholder until the
    page has been simplified. */
const SimplifiedPage = forwardRef<HTMLElement, Props>(
  ({ pageNumber, html, status = "done", compact = false, turner, media }, ref) => {
    const clean = useMemo(() => (html ? cleanSimplifiedHtml(html) : ""), [html]);
    const isEmpty = html !== null && !clean.replace(/<[^>]*>/g, "").trim();
    // Touch screens: the page slides to the right to uncover its Watch button.
    const swipe = useWatchSwipe({
      enabled: !!media && !media.watching,
      pageNumber,
      onWatch: () => media?.onToggle(),
    });
    // Deep Dive: the ideas on this page are marked in its text, and open when tapped.
    const articleRef = useRef<HTMLElement | null>(null);
    const proseRef = useRef<HTMLDivElement>(null);
    const setArticle = useCallback(
      (el: HTMLElement | null) => {
        articleRef.current = el;
        if (typeof ref === "function") ref(el);
        else if (ref) (ref as MutableRefObject<HTMLElement | null>).current = el;
      },
      [ref],
    );
    const dive = useDeepDiveMarks(proseRef, articleRef, pageNumber, html !== null && !isEmpty && !media?.watching);

    return (
      <article
        ref={setArticle}
        data-page-number={pageNumber}
        aria-label={`Simplified page ${pageNumber}`}
        {...swipe.bind}
        style={{ ...swipe.bind.style, fontSize: "var(--reading-size, 16px)" }}
        className={cn(
          "group relative mx-auto mb-3 w-full overflow-hidden rounded-[3px] bg-surface shadow-page md:mb-5",
          compact ? "max-w-[calc(66ch+60px)]" : "max-w-[calc(70ch+104px)]",
        )}
      >
        {swipe.action}
        {/* The face of the page: the part that slides. */}
        <div
          ref={swipe.faceRef}
          className={cn(
            "relative z-[1] bg-surface",
            // Flipped to its video, the page drops its reading margins so the video can fill it.
            media?.watching
              ? "px-2.5 pt-2.5 md:px-4 md:pt-4"
              : compact
                ? "px-[30px] pb-6 pt-8"
                : "px-5 pb-6 pt-8 md:px-[52px] md:pb-8 md:pt-12",
          )}
        >
        {media && !media.watching && <WatchPageButton pageNumber={pageNumber} onClick={media.onToggle} />}
        {media?.watching ? (
          // Flipped: the video where the text was, then the page number and the way back.
          <>
            {media.video}
            <VideoPageFoot pageNumber={pageNumber} onRead={media.onToggle} />
          </>
        ) : html === null ? (
          status === "failed" ? (
            <p className="py-16 text-center text-sm text-subtle">
              Page {pageNumber} couldn&apos;t be simplified. The original page is in the Original
              view.
            </p>
          ) : (
            <PagePlaceholder pageNumber={pageNumber} />
          )
        ) : isEmpty ? (
          <p className="py-16 text-center text-sm text-subtle">
            Nothing to simplify on page {pageNumber}: it has no text.
          </p>
        ) : (
          <div
            key={dive.proseKey}
            ref={proseRef}
            className={s.prose}
            dangerouslySetInnerHTML={{ __html: clean }}
            onClick={dive.onClick}
            onPointerOver={dive.onPointerOver}
            onPointerDown={dive.onPointerDown}
          />
        )}
        {media?.watching ? null : turner ? (
          <PageTurner
            pageNumber={pageNumber}
            totalPages={turner.totalPages}
            onTurn={turner.onTurn}
            className="mt-8"
          />
        ) : (
          <p className="mt-10 text-center text-xs tabular-nums text-muted">{pageNumber}</p>
        )}
        </div>
      </article>
    );
  },
);

SimplifiedPage.displayName = "SimplifiedPage";

export default SimplifiedPage;
