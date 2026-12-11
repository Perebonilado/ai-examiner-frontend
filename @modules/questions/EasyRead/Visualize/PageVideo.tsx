import React, { FC, useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/router";
import { track } from "@/@shared/analytics/track";
import Button from "@/@shared/ui/Button";
import {
  fetchVisualAudio,
  useGetVisualSceneQuery,
  useGetVisualsQuery,
  useStartVisualMutation,
} from "@/api-services/visualize.service";
import { VisualStep, isVisualizeLimitError, isVoiceUnavailableError } from "@/models/visualize.model";
import LimitDialog from "./LimitDialog";
import Making from "./Making";
import ScenePlayer from "./ScenePlayer";

const PAGE_STEPS: VisualStep[] = ["writing", "checking", "voicing", "finishing"];
const PAGE_STEP_LABELS: Record<VisualStep, string> = {
  writing: "Drawing the video",
  checking: "Checking the drawing",
  voicing: "Recording the voice",
  finishing: "Almost ready",
};

/** The 16:9 space where a video will be, while there is none to show. */
export const Cover: FC<{ children: React.ReactNode; className?: string }> = ({
  children,
  className = "border-y md:rounded-2xl md:border",
}) => (
  <div
    className={`flex aspect-video w-full flex-col items-center justify-center gap-3 overflow-hidden border-line bg-well px-6 py-4 text-center ${className}`}
  >
    {children}
  </div>
);
/** New videos cannot be made for now; the ones already made still play. */
export const VoiceUnavailableCover: FC<{ className?: string }> = ({ className }) => (
  <Cover className={className}>
    <p className="text-[15px] font-bold text-ink">Videos can&apos;t be made right now</p>
    <p className="max-w-[34ch] text-[13.5px] leading-relaxed text-subtle">
      Videos you have already made still play. Please try again later.
    </p>
  </Cover>
);
export const Waiting: FC<{ className?: string }> = ({ className }) => (
  <Cover className={className}>
    <p className="text-[13.5px] text-muted">One moment...</p>
  </Cover>
);

interface Options {
  documentId: string;
  page: number;
  pageCount?: number;
  /** Lets the player step to the page before or after. Left out, the video stays on its page. */
  onPage?: (page: number) => void;
  /** Corner rounding of the player and its placeholders. */
  frameClassName?: string;
  coverClassName?: string;
}

/**
 * One page's video: where it stands (not made, being made, ready, failed) and the thing to show
 * for it. Used by the Watch view and by a page flipped to its video inside the reader.
 */
export const usePageVideo = ({ documentId, page, pageCount, onPage, frameClassName, coverClassName }: Options) => {
  const router = useRouter();
  const [polling, setPolling] = useState(0);
  const { data, isLoading, isError, fulfilledTimeStamp } = useGetVisualsQuery(
    { documentId },
    { skip: !documentId, pollingInterval: polling, refetchOnMountOrArgChange: true }
  );
  const visuals = data?.pages ?? [];
  const current = visuals.find((entry) => entry.page === page);
  const making = visuals.some((entry) => entry.status === "making");
  useEffect(() => setPolling(making ? 3000 : 0), [making]);

  const [startVisual, { isLoading: starting, error: startError, reset }] = useStartVisualMutation();
  // `reset` changes each time a request starts; kept in a ref so only a new page clears the last
  // answer (otherwise an error such as the monthly limit is wiped the moment it arrives).
  const resetRef = useRef(reset);
  resetRef.current = reset;
  useEffect(() => resetRef.current(), [page]);

  // Out of this month's videos: a pop-up invites the student to upgrade, once per answer.
  const limitHit = isVisualizeLimitError(startError);
  const [limitOpen, setLimitOpen] = useState(false);
  useEffect(() => setLimitOpen(limitHit), [limitHit]);
  const closeLimit = useCallback(() => setLimitOpen(false), []);

  const ready = current?.status === "ready";
  const { currentData: scene, isError: sceneError } = useGetVisualSceneQuery({ documentId, page }, { skip: !ready });

  // The narration is fetched once per page and held in memory.
  const [audio, setAudio] = useState<{ page: number; url: string } | null>(null);
  useEffect(() => {
    if (!ready) return;
    let cancelled = false;
    let url: string | null = null;
    fetchVisualAudio(documentId, page)
      .then((made) => {
        url = made;
        if (!cancelled) setAudio({ page, url: made });
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [documentId, page, ready]);

  // Stepping to another page from the player carries on playing.
  const continueRef = useRef(false);
  const [frameFailed, setFrameFailed] = useState(false);
  useEffect(() => setFrameFailed(false), [page]);
  const go = (target: number) => {
    continueRef.current = true;
    onPage?.(target);
  };

  // Pressing Make shows the loader at once, and it stays until the list has caught up with the
  // request: no moment where the button is still there and nothing seems to happen.
  const [asked, setAsked] = useState<{ page: number; settledAt: number | null } | null>(null);
  const request = (retry = false) => {
    track("visualize_requested", { documentId, page, retry });
    setAsked({ page, settledAt: null });
    setFrameFailed(false);
    startVisual({ documentId, page, retry })
      .unwrap()
      .then(() => setAsked((now) => (now?.page === page ? { page, settledAt: Date.now() } : now)))
      .catch(() => setAsked((now) => (now?.page === page ? null : now)));
  };
  useEffect(() => {
    if (asked?.settledAt && (fulfilledTimeStamp ?? 0) > asked.settledAt) setAsked(null);
  }, [asked, fulfilledTimeStamp]);
  const justAsked = asked?.page === page;
  const status = current?.status;
  const tracked = useRef("");
  useEffect(() => {
    const key = `${page}:${status}`;
    if (key === tracked.current) return;
    tracked.current = key;
    if (status === "ready") track("visualize_ready", { documentId, page });
    if (status === "failed") track("visualize_failed", { documentId, page });
  }, [documentId, page, status]);

  let stage: React.ReactNode;
  if (isLoading) stage = <Waiting className={coverClassName} />;
  else if (isError) {
    stage = (
      <Cover className={coverClassName}>
        <p className="text-[13.5px] text-subtle">The video could not be loaded.</p>
      </Cover>
    );
  } else if (limitHit) {
    const paid = !!data?.allowance?.paid;
    stage = (
      <>
        <Cover className={coverClassName}>
          <p className="text-[15px] font-bold text-ink">You have used this month&apos;s Visualize pages</p>
          <p className="text-[13.5px] leading-relaxed text-subtle">
            Videos you have already made still play.{paid ? "" : " Upgrade to make more."}
          </p>
          {!paid && <Button title="Upgrade plan" size="medium" onClick={() => router.push("/pricing")} />}
        </Cover>
        {limitOpen && <LimitDialog allowance={data?.allowance} onClose={closeLimit} />}
      </>
    );
  } else if (isVoiceUnavailableError(startError)) {
    stage = <VoiceUnavailableCover className={coverClassName} />;
  } else if (justAsked || current?.status === "making") {
    const step = current?.status === "making" ? current.step ?? "writing" : "writing";
    stage = (
      <Cover className={coverClassName}>
        <Making label={PAGE_STEP_LABELS[step]} done={PAGE_STEPS.indexOf(step)} steps={PAGE_STEPS.length} />
      </Cover>
    );
  } else if (!current) {
    stage = (
      <Cover className={coverClassName}>
        <p className="max-w-[30ch] text-[14.5px] leading-relaxed text-subtle">This page as a short video, drawn while it is explained.</p>
        <Button title={`Make the video for page ${page}`} size="medium" disabled={starting} onClick={() => request()} />
        {data?.allowance && !data.allowance.paid && (
          <p className="text-[12.5px] text-muted">
            {data.allowance.remaining} of {data.allowance.limit} free pages left this month
          </p>
        )}
      </Cover>
    );
  } else if (current.status === "failed" || frameFailed || sceneError) {
    stage = (
      <Cover className={coverClassName}>
        <p className="text-[14.5px] text-subtle">The video for page {page} could not be made.</p>
        <Button title="Try again" size="small" disabled={starting} onClick={() => request(true)} />
      </Cover>
    );
  } else if (current.status === "not_suitable") {
    stage = (
      <Cover className={coverClassName}>
        <p className="max-w-[32ch] text-[14.5px] leading-relaxed text-subtle">{current.reason || "Too little to draw on this page."}</p>
      </Cover>
    );
  } else if (scene) {
    stage = (
      <ScenePlayer
        scene={scene}
        audioUrl={audio?.page === page ? audio.url : null}
        autoStart={continueRef.current}
        onPrev={onPage && page > 1 ? () => go(page - 1) : undefined}
        onNext={onPage && (!pageCount || page < pageCount) ? () => go(page + 1) : undefined}
        onPlayed={() => {
          continueRef.current = false;
          track("visualize_played", { documentId, page });
        }}
        onEnded={() => track("visualize_finished", { documentId, page })}
        onFrameError={() => setFrameFailed(true)}
        frameClassName={frameClassName}
      />
    );
  } else stage = <Waiting className={coverClassName} />;

  return {
    stage,
    title: (ready && current?.title) || `Page ${page}`,
    meta: pageCount ? `Page ${page} of ${pageCount}` : `Page ${page}`,
  };
};

/** A page flipped to its video, inside the reader: the video and nothing else. */
const PageVideo: FC<{ documentId: string; page: number }> = ({ documentId, page }) => {
  const { stage } = usePageVideo({
    documentId,
    page,
    frameClassName: "rounded-lg",
    coverClassName: "rounded-lg border",
  });
  return <>{stage}</>;
};

export default PageVideo;
