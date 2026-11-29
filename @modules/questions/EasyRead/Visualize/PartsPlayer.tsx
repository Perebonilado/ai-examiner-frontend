import React, { FC, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { VisualSceneModel } from "@/models/visualize.model";
import ScenePlayer from "./ScenePlayer";

/** One part of a longer video: a scene of a chapter, with the pages it explains. */
export interface WatchPart {
  /** Unique within the video. */
  key: string;
  /** Shown on the timeline when the pointer is over this part. */
  label: string;
  durationMs: number;
  pages: number[];
  /** Fetches the part's drawing and narration. Called once; the result is kept. */
  load: () => Promise<{ scene: VisualSceneModel; audioUrl: string }>;
}

interface Props {
  parts: WatchPart[];
  /** Jump to a moment of a part and play from it (a new `id` each time). */
  jump?: { key: string; ms: number; id: number } | null;
  /** The part on screen changed (not called for the part shown on opening). */
  onPart?: (part: WatchPart) => void;
  onPlayed?: (part: WatchPart) => void;
  onFinished?: () => void;
  /** Nothing could be loaded. */
  onFailed?: () => void;
  /** Shown while the first part loads. */
  fallback: React.ReactNode;
  frameClassName?: string;
}

/**
 * Plays several scenes back to back as one video: one timeline across all of them, the next part
 * fetched ahead so it carries on without a wait, and full screen kept from one part to the next.
 */
const PartsPlayer: FC<Props> = ({ parts, jump, onPart, onPlayed, onFinished, onFailed, fallback, frameClassName }) => {
  const timeline = useMemo(
    () => parts.map((part) => ({ label: part.label, durationMs: part.durationMs })),
    [parts]
  );

  // Which part is wanted, and how it should begin.
  const [target, setTarget] = useState({ index: 0, startAtMs: 0, play: false });
  const [seekRequest, setSeekRequest] = useState<{ ms: number; id: number } | null>(null);

  // A part is shown only once its drawing and its narration are both here, so the two always match.
  const [loaded, setLoaded] = useState<{ key: string; scene: VisualSceneModel; audioUrl: string } | null>(null);
  const cache = useRef(new Map<string, Promise<{ scene: VisualSceneModel; audioUrl: string }>>());
  const urls = useRef<string[]>([]);
  const load = useCallback((part: WatchPart) => {
    let entry = cache.current.get(part.key);
    if (!entry) {
      entry = part.load().then((made) => {
        urls.current.push(made.audioUrl);
        return made;
      });
      entry.catch(() => cache.current.delete(part.key));
      cache.current.set(part.key, entry);
    }
    return entry;
  }, []);
  useEffect(
    () => () => {
      urls.current.forEach((url) => URL.revokeObjectURL(url));
      urls.current = [];
    },
    []
  );

  const wanted = parts[Math.min(target.index, Math.max(0, parts.length - 1))];
  const after = parts[target.index + 1];
  const wantedKey = wanted?.key;
  const afterKey = after?.key;
  useEffect(() => {
    if (!wanted) return;
    let cancelled = false;
    load(wanted)
      .then((made) => !cancelled && setLoaded({ key: wanted.key, ...made }))
      .catch(() => !cancelled && onFailed?.());
    // The part after this one is fetched ahead, so the video carries on without a wait.
    if (after) load(after).catch(() => undefined);
    return () => {
      cancelled = true;
    };
    // Only when the wanted part (or the one after it) changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wantedKey, afterKey, load]);

  const showingIndex = loaded ? parts.findIndex((part) => part.key === loaded.key) : -1;

  // Tell the page which part is on screen, so the reader can follow (not on first opening).
  const told = useRef<string | null>(null);
  useEffect(() => {
    if (!loaded || showingIndex < 0) return;
    const first = told.current === null;
    told.current = loaded.key;
    if (!first) onPart?.(parts[showingIndex]);
    // Only when the part on screen changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded?.key]);

  const move = (index: number, startAtMs: number, play: boolean) => {
    if (index < 0 || index >= parts.length) return;
    setTarget({ index, startAtMs, play });
  };

  // A jump asked for from outside (a line of the checklist under the video).
  const jumpId = jump?.id;
  useEffect(() => {
    if (!jump) return;
    const index = parts.findIndex((part) => part.key === jump.key);
    if (index < 0) return;
    if (index === showingIndex) setSeekRequest({ ms: jump.ms, id: jump.id });
    else move(index, Math.max(1, jump.ms), true);
    // Only when a new jump is asked for.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jumpId]);

  if (!loaded || showingIndex < 0) return <>{fallback}</>;

  return (
    <ScenePlayer
      scene={loaded.scene}
      audioUrl={loaded.audioUrl}
      autoStart={target.play}
      startAtMs={target.index === showingIndex ? target.startAtMs : 0}
      seekRequest={seekRequest}
      timeline={{ parts: timeline, index: showingIndex, onSeek: move }}
      onPrev={showingIndex > 0 ? () => move(showingIndex - 1, 0, true) : undefined}
      onNext={showingIndex + 1 < parts.length ? () => move(showingIndex + 1, 0, true) : undefined}
      onPlayed={() => onPlayed?.(parts[showingIndex])}
      onEnded={() => {
        if (showingIndex + 1 < parts.length) move(showingIndex + 1, 0, true);
        else onFinished?.();
      }}
      onFrameError={() => (showingIndex + 1 < parts.length ? move(showingIndex + 1, 0, target.play) : onFailed?.())}
      frameClassName={frameClassName}
    />
  );
};

export default PartsPlayer;
