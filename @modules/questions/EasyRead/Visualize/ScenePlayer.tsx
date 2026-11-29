import React, { FC, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

// The frame can finish loading before the browser has painted, so the player listens for it from
// the moment it is in the page (a layout effect), not a frame later.
const useEarlyEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;
import cn from "classnames";
import {
  Captions,
  Check,
  Loader2,
  Maximize,
  Minimize,
  Pause,
  Play,
  RectangleHorizontal,
  RotateCcw,
  Settings,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { useTheme } from "@/contexts/ThemeContext";
import { VisualPartModel, VisualSceneModel } from "@/models/visualize.model";
import { buildSceneFrame } from "./sceneRuntime";

interface Props {
  scene: VisualSceneModel;
  /** The narration, already in memory. Null while it loads. */
  audioUrl: string | null;
  /** Start playing as soon as it can (the student pressed play on the page before). */
  autoStart?: boolean;
  onPrev?: () => void;
  onNext?: () => void;
  onPlayed?: () => void;
  onEnded?: () => void;
  /** The drawing script failed inside its frame. */
  onFrameError?: (message: string) => void;
  /**
   * When this scene is one part of a longer video (a chapter): every part in order, which one
   * this is, and what to do when the student jumps to another part on the timeline.
   */
  timeline?: {
    parts: { label: string; durationMs: number }[];
    index: number;
    onSeek: (index: number, ms: number, playing: boolean) => void;
  };
  /** Where in this scene to begin, after a jump on the long timeline. */
  startAtMs?: number;
  /** Jump to a moment of this scene and play from it (a new `id` each time). */
  seekRequest?: { ms: number; id: number } | null;
  /** Corner rounding of the player where it sits in the page (not in theater or full screen). */
  frameClassName?: string;
}

/** Sent to the window when a player starts, so any other player on the page stops talking. */
const PLAYING_EVENT = "visualize:playing";

const RATES = [0.75, 1, 1.25, 1.5, 2];
const CC_KEY = "visualize_captions";
const VOLUME_KEY = "visualize_volume";
/** Longest caption line, in characters. Two lines show at a time, as on any video. */
const CAPTION_LINE_CHARS = 38;
const HIDE_AFTER_MS = 3000;
const PROGRESS = "#ff0033";

const fmt = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

type Mode = "inline" | "theater" | "full";

/**
 * Plays one scene the way a video site plays a video: a 16:9 frame, controls laid over the bottom
 * that fade while it plays, captions over the picture, a larger "theater" view, full screen, and on
 * a phone, turning the device sideways fills the screen.
 *
 * Underneath it is not a video. The narration audio is the clock, and the drawing (in a sandboxed
 * frame) is asked for the picture at that exact moment many times a second, so dragging, speed and
 * pausing can never put voice and picture out of step.
 */
const ScenePlayer: FC<Props> = ({
  scene,
  audioUrl,
  autoStart,
  onPrev,
  onNext,
  onPlayed,
  onEnded,
  onFrameError,
  timeline,
  startAtMs,
  seekRequest,
  frameClassName = "rounded-xl",
}) => {
  const { resolved: theme } = useTheme();
  const frameRef = useRef<HTMLIFrameElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const shellRef = useRef<HTMLDivElement | null>(null);
  const playerRef = useRef<HTMLDivElement | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const clock = useRef({ lastA: 0, lastPerf: 0, sent: -1 });
  const total = scene.totalMs;

  const [frameReady, setFrameReady] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [started, setStarted] = useState(false);
  const [t, setT] = useState(0);
  const [rate, setRate] = useState(1);
  const [captions, setCaptions] = useState(true);
  const [volume, setVolume] = useState(1);
  const [muted, setMuted] = useState(false);
  const [part, setPart] = useState<VisualPartModel | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [ui, setUi] = useState(true);
  const [width, setWidth] = useState(640);
  const [height, setHeight] = useState(360);
  const [hover, setHover] = useState<number | null>(null);
  const [skip, setSkip] = useState<{ dir: -1 | 1; id: number } | null>(null);
  const [touch, setTouch] = useState(false);
  // Bigger views: "theater" is a large player over the page; full screen is the browser's own
  // where it exists, and otherwise the player fills the window (phones).
  const [theater, setTheater] = useState(false);
  const [nativeFull, setNativeFull] = useState(false);
  const [windowFull, setWindowFull] = useState(false);
  const full = nativeFull || windowFull;
  const mode: Mode = full ? "full" : theater ? "theater" : "inline";
  const compact = width < 520;

  const startedRef = useRef(false);
  const draggingRef = useRef(false);
  const menuRef = useRef(false);
  const lastTap = useRef({ at: 0, x: 0 });
  const pendingTap = useRef<{ touch: boolean } | null>(null);
  const hideTimer = useRef<number>();
  const rotatedIn = useRef(false);
  const pendingStart = useRef(0);
  startedRef.current = started;
  menuRef.current = menuOpen;

  useEffect(() => {
    try {
      const saved = localStorage.getItem(CC_KEY);
      if (saved !== null) setCaptions(saved === "1");
      const level = Number(localStorage.getItem(VOLUME_KEY));
      if (localStorage.getItem(VOLUME_KEY) !== null && level >= 0 && level <= 1) setVolume(level);
    } catch {
      // Keep the defaults.
    }
    setTouch(!!window.matchMedia?.("(pointer: coarse)").matches);
  }, []);
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.volume = volume;
    audio.muted = muted;
  }, [volume, muted, audioUrl]);

  // The frame document is built once per scene, in the theme of the moment; later theme changes are sent in.
  const initialTheme = useRef(theme);
  const srcDoc = useMemo(() => buildSceneFrame(scene, initialTheme.current), [scene]);
  useEffect(() => {
    frameRef.current?.contentWindow?.postMessage({ type: "theme", theme }, "*");
  }, [theme, frameReady]);

  useEffect(() => {
    const node = playerRef.current;
    if (!node || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver((entries) => {
      setWidth(entries[0].contentRect.width);
      setHeight(entries[0].contentRect.height);
      // A new size: have the frame draw the current moment again.
      clock.current.sent = -1;
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const now = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return 0;
    const a = audio.currentTime * 1000;
    const p = performance.now();
    const c = clock.current;
    if (audio.paused) {
      c.lastA = a;
      c.lastPerf = p;
      return a;
    }
    // Browsers report the audio position in coarse steps; fill the gaps so motion stays smooth.
    if (a !== c.lastA) {
      c.lastA = a;
      c.lastPerf = p;
    }
    return Math.min(total, c.lastA + Math.min(250, (p - c.lastPerf) * audio.playbackRate));
  }, [total]);

  // Before the first play the frame shows a moment from the middle, the way a video shows a thumbnail.
  const poster = Math.round(total * 0.45);

  // Draw loop: send the time to the frame whenever it has changed.
  useEffect(() => {
    let raf = 0;
    let lastUi = 0;
    const tick = () => {
      const ms = now();
      const shown = startedRef.current ? ms : poster;
      if (frameReady && shown !== clock.current.sent) {
        clock.current.sent = shown;
        frameRef.current?.contentWindow?.postMessage({ type: "time", t: shown }, "*");
      }
      const p = performance.now();
      if (p - lastUi > 80) {
        lastUi = p;
        setT(ms);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [frameReady, now, poster]);

  // Controls show on any movement and fade after a few seconds of play.
  const wake = useCallback(() => {
    setUi(true);
    window.clearTimeout(hideTimer.current);
    hideTimer.current = window.setTimeout(() => {
      if (audioRef.current && !audioRef.current.paused && !draggingRef.current && !menuRef.current) setUi(false);
    }, HIDE_AFTER_MS);
  }, []);
  useEffect(() => () => window.clearTimeout(hideTimer.current), []);

  const play = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    if (audio.currentTime * 1000 >= total - 80) audio.currentTime = 0;
    audio.play().then(
      () => {
        setStarted(true);
        onPlayed?.();
        wake();
      },
      () => undefined
    );
  }, [onPlayed, total, wake]);
  const pause = useCallback(() => audioRef.current?.pause(), []);
  // Several pages can show their video at once; only one of them plays at a time.
  useEffect(() => {
    const onOther = (event: Event) => {
      if ((event as CustomEvent).detail !== audioRef.current) audioRef.current?.pause();
    };
    window.addEventListener(PLAYING_EVENT, onOther);
    return () => window.removeEventListener(PLAYING_EVENT, onOther);
  }, []);
  const toggle = useCallback(() => (audioRef.current?.paused ? play() : pause()), [play, pause]);
  const seek = useCallback(
    (ms: number) => {
      const audio = audioRef.current;
      if (!audio) return;
      audio.currentTime = Math.min(total, Math.max(0, ms)) / 1000;
      clock.current.lastA = audio.currentTime * 1000;
      clock.current.lastPerf = performance.now();
    },
    [total]
  );

  // A new scene starts from the top; it plays at once only when asked to.
  useEarlyEffect(() => {
    // In the middle of a longer video the next part carries straight on: no thumbnail, no play button.
    pendingStart.current = Math.max(0, startAtMs ?? 0);
    setStarted(!!autoStart || pendingStart.current > 0);
    setPart(null);
    setMenuOpen(false);
    setFrameReady(false);
    clock.current.sent = -1;
  }, [scene]);
  const applyStart = useCallback(() => {
    const audio = audioRef.current;
    if (!audio || pendingStart.current <= 0 || audio.readyState < 1) return;
    audio.currentTime = pendingStart.current / 1000;
    pendingStart.current = 0;
    clock.current.sent = -1;
  }, []);
  useEffect(() => {
    if (!audioUrl || !frameReady) return;
    applyStart();
    if (autoStart) play();
    // Only when this scene becomes playable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [audioUrl, frameReady]);

  // Messages from the frame (and only from it).
  useEarlyEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.source !== frameRef.current?.contentWindow) return;
      const message = event.data as { type?: string; message?: string; key?: string | null };
      if (message?.type === "ready") {
        // A frame that has just (re)started has no picture for the current moment yet: send it again.
        clock.current.sent = -1;
        setFrameReady(true);
      } else if (message?.type === "error") onFrameError?.(String(message.message || "The drawing failed"));
      else if (message?.type === "part") {
        // The answer to a tap: what was under it.
        const tap = pendingTap.current;
        pendingTap.current = null;
        if (!tap) return;
        const tapped = message.key ? scene.parts?.[message.key] : null;
        if (tapped) {
          pause();
          setPart(tapped);
          setUi(true);
        } else if (tap.touch) {
          // On a touch screen a tap shows or hides the controls; the buttons do the playing.
          setUi((shown) => {
            if (shown && audioRef.current && !audioRef.current.paused) return false;
            wake();
            return true;
          });
        } else toggle();
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [scene, onFrameError, pause, toggle, wake]);

  // A jump asked for from outside (a line of the checklist under the video).
  const seekId = seekRequest?.id;
  useEffect(() => {
    if (!seekRequest || !audioRef.current) return;
    seek(seekRequest.ms);
    play();
    // Only when a new jump is asked for.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seekId]);

  // If the frame's first "ready" was missed, ask again until it answers.
  useEffect(() => {
    if (frameReady) return;
    const id = window.setInterval(() => frameRef.current?.contentWindow?.postMessage({ type: "hello" }, "*"), 400);
    return () => window.clearInterval(id);
  }, [frameReady, scene]);

  // ---- Full screen, theater, and turning a phone sideways ----
  useEffect(() => {
    const onChange = () => {
      const on = document.fullscreenElement === shellRef.current;
      setNativeFull(on);
      if (!on) {
        try {
          (screen.orientation as any)?.unlock?.();
        } catch {
          // Not lockable here.
        }
      }
    };
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);
  const toggleFull = useCallback(() => {
    if (document.fullscreenElement) {
      document.exitFullscreen?.().catch(() => undefined);
      return;
    }
    if (windowFull) {
      rotatedIn.current = false;
      setWindowFull(false);
      return;
    }
    const shell = shellRef.current;
    if (!shell?.requestFullscreen) {
      setWindowFull(true);
      return;
    }
    shell.requestFullscreen().then(
      () => {
        // A phone in full screen turns to landscape, as a video does.
        if (window.matchMedia?.("(pointer: coarse)").matches) {
          (screen.orientation as any)?.lock?.("landscape")?.catch?.(() => undefined);
        }
      },
      () => setWindowFull(true)
    );
  }, [windowFull]);
  // Turning a phone sideways fills the screen; turning it back returns to the page.
  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const phone = window.matchMedia("(pointer: coarse)");
    const landscape = window.matchMedia("(orientation: landscape)");
    const onTurn = () => {
      if (!phone.matches) return;
      if (landscape.matches && window.innerHeight < 560 && !document.fullscreenElement) {
        rotatedIn.current = true;
        setWindowFull(true);
      } else if (!landscape.matches && rotatedIn.current) {
        rotatedIn.current = false;
        setWindowFull(false);
      }
    };
    // Opened with the phone already sideways: start filled, there is no room for anything else.
    onTurn();
    landscape.addEventListener?.("change", onTurn);
    return () => landscape.removeEventListener?.("change", onTurn);
  }, []);
  // While the player is over the page: Escape leaves, and the page behind stays put.
  const over = windowFull || theater;
  useEffect(() => {
    if (!over) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      rotatedIn.current = false;
      setWindowFull(false);
      setTheater(false);
    };
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey, true);
    return () => {
      document.body.style.overflow = previous;
      window.removeEventListener("keydown", onKey, true);
    };
  }, [over]);

  const toggleCaptions = useCallback(() => {
    setCaptions((value) => {
      try {
        localStorage.setItem(CC_KEY, value ? "0" : "1");
      } catch {
        // Not saved; still switched for now.
      }
      return !value;
    });
  }, []);
  const changeVolume = (level: number) => {
    setVolume(level);
    setMuted(level === 0);
    try {
      localStorage.setItem(VOLUME_KEY, String(level));
    } catch {
      // Not saved; still changed for now.
    }
  };

  // The same keys a video site uses, while the player has focus.
  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    const target = event.target as HTMLElement;
    if (target.tagName === "INPUT") return;
    const key = event.key.toLowerCase();
    const onButton = target.tagName === "BUTTON";
    let handled = true;
    if ((key === " " && !onButton) || key === "k") toggle();
    else if (key === "arrowright") seek(now() + 5000);
    else if (key === "arrowleft") seek(now() - 5000);
    else if (key === "l") seek(now() + 10000);
    else if (key === "j") seek(now() - 10000);
    else if (key === "f") toggleFull();
    else if (key === "t") setTheater((value) => !value && !full);
    else if (key === "m") setMuted((value) => !value);
    else if (key === "c") toggleCaptions();
    else if (/^[0-9]$/.test(key)) seekTo((Number(key) / 10) * grand);
    else handled = false;
    if (handled) {
      event.preventDefault();
      wake();
    }
  };

  // A click or tap on the picture.
  const onSurfaceClick = (event: React.MouseEvent) => {
    shellRef.current?.focus({ preventScroll: true });
    if (menuOpen) {
      setMenuOpen(false);
      return;
    }
    if (part) {
      setPart(null);
      return;
    }
    if (!started) {
      play();
      return;
    }
    const rect = playerRef.current?.getBoundingClientRect();
    if (!rect) return;
    const x = (event.clientX - rect.left) / rect.width;
    const y = (event.clientY - rect.top) / rect.height;
    const at = performance.now();
    // Two quick taps on the left or right of a touch screen jump ten seconds.
    if (touch && at - lastTap.current.at < 320 && Math.abs(x - lastTap.current.x) < 0.25 && (x < 0.38 || x > 0.62)) {
      const dir = x < 0.5 ? -1 : 1;
      seek(now() + dir * 10000);
      setSkip({ dir, id: at });
      lastTap.current.at = 0;
      pendingTap.current = null;
      return;
    }
    lastTap.current = { at, x };
    pendingTap.current = { touch };
    frameRef.current?.contentWindow?.postMessage({ type: "hit", x, y }, "*");
  };
  useEffect(() => {
    if (!skip) return;
    const id = window.setTimeout(() => setSkip(null), 600);
    return () => window.clearTimeout(id);
  }, [skip]);

  const fraction = (clientX: number) => {
    const rect = trackRef.current?.getBoundingClientRect();
    if (!rect || !rect.width) return 0;
    return Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
  };

  // Captions: the current beat cut into short lines, two showing at a time.
  const captionLines = useMemo(
    () =>
      scene.beats.map((beat) => {
        const lines: { s: number; text: string }[] = [];
        let words: string[] = [];
        let start = beat.s;
        let length = 0;
        // Lines of even length, so the last one is never a single stray word.
        const all = beat.words.reduce((sum, word) => sum + word.w.length + 1, 0);
        const target = all / Math.max(1, Math.ceil(all / CAPTION_LINE_CHARS));
        for (const word of beat.words) {
          if (words.length && length + word.w.length / 2 > target) {
            lines.push({ s: start, text: words.join(" ") });
            words = [];
            length = 0;
          }
          if (!words.length) start = word.s;
          words.push(word.w);
          length += word.w.length + 1;
        }
        if (words.length) lines.push({ s: start, text: words.join(" ") });
        return lines;
      }),
    [scene]
  );
  const caption = useMemo(() => {
    let beat = 0;
    while (beat + 1 < scene.beats.length && t >= scene.beats[beat + 1].s - 150) beat++;
    const lines = captionLines[beat] ?? [];
    let line = 0;
    while (line + 1 < lines.length && t >= lines[line + 1].s - 120) line++;
    return lines.slice(Math.max(0, line - 1), line + 1).map((entry) => entry.text);
  }, [captionLines, scene, t]);

  // The timeline: this scene's beats, or every part of the longer video this scene belongs to.
  const parts = timeline?.parts;
  const base = parts ? parts.slice(0, timeline.index).reduce((sum, entry) => sum + entry.durationMs, 0) : 0;
  const grand = parts ? Math.max(1, parts.reduce((sum, entry) => sum + entry.durationMs, 0)) : total;
  const at = base + Math.min(t, total);
  const segments = useMemo(() => {
    if (parts) {
      let from = 0;
      return parts.map((entry) => ({ from, to: (from += entry.durationMs), label: entry.label }));
    }
    return scene.beats.map((beat, index) => ({
      from: beat.s,
      to: index + 1 < scene.beats.length ? scene.beats[index + 1].s : total,
      label: "",
    }));
  }, [parts, scene, total]);
  const seekTo = (ms: number) => {
    if (!timeline || !parts) {
      seek(ms);
      return;
    }
    const target = Math.min(grand - 1, Math.max(0, ms));
    const index = Math.max(0, segments.findIndex((entry) => target < entry.to));
    if (index === timeline.index) seek(target - base);
    else timeline.onSeek(index, target - segments[index].from, !audioRef.current?.paused);
  };
  const lastPart = !parts || timeline.index === parts.length - 1;
  const ended = started && !playing && t >= total - 120 && lastPart;
  const ready = !!audioUrl && frameReady;
  const controlsShown = started && (ui || !playing);
  const speaking = !muted && volume > 0;

  // Sizes follow the player, so it reads the same small in the side pane and large on a full screen.
  const icon = compact ? 18 : 22;
  const button = cn(
    "grid shrink-0 place-items-center rounded-full text-white outline-none transition-colors hover:bg-white/15 focus-visible:ring-2 focus-visible:ring-white disabled:opacity-40",
    compact ? "h-8 w-8" : "h-10 w-10"
  );
  // Captions scale with the picture itself (the 16:9 area), not with black bars beside it.
  const picture = Math.min(width, (height * 16) / 9);
  const captionSize = Math.max(12, Math.min(28, picture * 0.031));
  const barHeight = compact ? 46 : 58;

  return (
    <div
      ref={shellRef}
      tabIndex={-1}
      onKeyDown={onKeyDown}
      onClick={(event) => {
        // A click on the dark surround of the theater view closes it.
        if (mode === "theater" && event.target === event.currentTarget) setTheater(false);
      }}
      className={cn(
        "outline-none",
        mode === "inline" && "relative w-full",
        mode === "theater" && "fixed inset-0 z-[2000] grid place-items-center bg-black/85 p-4 sm:p-8",
        mode === "full" && "fixed inset-0 z-[2000] bg-black"
      )}
    >
      <div
        ref={playerRef}
        className={cn(
          "relative select-none overflow-hidden bg-black",
          mode === "inline" && cn("aspect-video w-full", frameClassName),
          mode === "theater" && "aspect-video rounded-xl shadow-pop",
          mode === "full" && "h-full w-full",
          started && playing && !ui && "cursor-none"
        )}
        style={mode === "theater" ? { width: "min(100%, 1280px, calc((100dvh - 64px) * 16 / 9))" } : undefined}
        onPointerMove={(event) => event.pointerType !== "touch" && wake()}
        onPointerLeave={(event) => {
          if (event.pointerType !== "touch" && playing && !menuOpen) setUi(false);
          setHover(null);
        }}
      >
        <iframe
          ref={frameRef}
          key={srcDoc.length + scene.title}
          title={scene.title}
          sandbox="allow-scripts"
          srcDoc={srcDoc}
          tabIndex={-1}
          className="pointer-events-none absolute inset-0 h-full w-full border-0"
        />

        {/* The surface of the video: every click and tap lands here. */}
        <div
          className="absolute inset-0 touch-manipulation"
          onClick={onSurfaceClick}
          onDoubleClick={() => !touch && toggleFull()}
        />

        {/* Before the first play: a dimmed frame and one big button. */}
        {!started && (
          <div className="pointer-events-none absolute inset-0 grid place-items-center bg-black/35">
            <span
              className={cn(
                "grid place-items-center rounded-full bg-black/65 text-white",
                compact ? "h-14 w-14" : "h-[72px] w-[72px]"
              )}
            >
              {ready ? (
                <Play size={compact ? 26 : 34} fill="currentColor" className="translate-x-[2px]" aria-hidden="true" />
              ) : (
                <Loader2 size={compact ? 26 : 34} className="animate-spin" aria-hidden="true" />
              )}
            </span>
          </div>
        )}

        {/* Between parts of a longer video: a moment while the next one loads. */}
        {started && !ready && (
          <div className="pointer-events-none absolute inset-0 grid place-items-center">
            <Loader2 size={compact ? 26 : 34} className="animate-spin text-white drop-shadow" aria-hidden="true" />
          </div>
        )}

        {/* Ten seconds back or forward, after a double tap. */}
        {skip && (
          <div
            key={skip.id}
            className={cn(
              "pointer-events-none absolute inset-y-0 grid w-1/3 place-items-center bg-white/15 text-[13px] font-semibold text-white",
              skip.dir < 0 ? "left-0 rounded-r-[50%]" : "right-0 rounded-l-[50%]"
            )}
          >
            {skip.dir < 0 ? "− 10 seconds" : "+ 10 seconds"}
          </div>
        )}

        {/* Captions, over the picture. They move up out of the way of the controls. */}
        {captions && started && !part && caption.length > 0 && (
          <div
            className="pointer-events-none absolute inset-x-0 flex justify-center px-[4%] transition-[bottom] duration-200"
            style={{ bottom: controlsShown ? barHeight + 10 : Math.max(8, width * 0.025) }}
          >
            <p
              className="rounded-[4px] bg-black/75 px-[0.5em] py-[0.15em] text-center font-medium leading-[1.3] text-white"
              style={{ fontSize: captionSize }}
            >
              {caption.map((line, index) => (
                <span key={`${index}-${line}`} className="block">
                  {line}
                </span>
              ))}
            </p>
          </div>
        )}

        {/* Title, in the larger views. */}
        {mode !== "inline" && (
          <div
            className={cn(
              "pointer-events-none absolute inset-x-0 top-0 bg-gradient-to-b from-black/70 to-transparent pb-10 pt-4 transition-opacity duration-200",
              controlsShown || !started ? "opacity-100" : "opacity-0"
            )}
            style={{ paddingLeft: "max(20px, env(safe-area-inset-left))", paddingRight: "max(20px, env(safe-area-inset-right))" }}
          >
            <p className="truncate text-[18px] font-medium text-white">{scene.title}</p>
          </div>
        )}

        {/* Touch screens: previous, play and next in the middle, as on a phone. */}
        {started && touch && (
          <div
            className={cn(
              "absolute inset-0 flex items-center justify-center gap-[8%] transition-opacity duration-200",
              controlsShown ? "opacity-100" : "pointer-events-none opacity-0"
            )}
            onClick={onSurfaceClick}
          >
            <button
              type="button"
              className="grid h-11 w-11 place-items-center rounded-full bg-black/55 text-white disabled:opacity-30"
              onClick={(event) => {
                event.stopPropagation();
                onPrev?.();
              }}
              disabled={!onPrev}
              aria-label="Previous page"
            >
              <SkipBack size={22} fill="currentColor" aria-hidden="true" />
            </button>
            <button
              type="button"
              className="grid h-16 w-16 place-items-center rounded-full bg-black/55 text-white"
              onClick={(event) => {
                event.stopPropagation();
                toggle();
                wake();
              }}
              aria-label={playing ? "Pause" : ended ? "Replay" : "Play"}
            >
              {playing ? (
                <Pause size={30} fill="currentColor" aria-hidden="true" />
              ) : ended ? (
                <RotateCcw size={28} aria-hidden="true" />
              ) : (
                <Play size={30} fill="currentColor" className="translate-x-[2px]" aria-hidden="true" />
              )}
            </button>
            <button
              type="button"
              className="grid h-11 w-11 place-items-center rounded-full bg-black/55 text-white disabled:opacity-30"
              onClick={(event) => {
                event.stopPropagation();
                onNext?.();
              }}
              disabled={!onNext}
              aria-label="Next page"
            >
              <SkipForward size={22} fill="currentColor" aria-hidden="true" />
            </button>
          </div>
        )}

        {/* What a tapped part is, as a card in the corner. */}
        {part && (
          <div
            className={cn(
              "absolute right-3 top-3 rounded-xl bg-[rgba(28,28,28,0.94)] p-3.5 text-white shadow-pop",
              compact ? "left-3" : "w-[min(360px,46%)]"
            )}
          >
            <button
              type="button"
              onClick={() => setPart(null)}
              aria-label="Close"
              className="absolute right-2 top-2 grid h-8 w-8 place-items-center rounded-full hover:bg-white/15"
            >
              <X size={16} aria-hidden="true" />
            </button>
            <h3 className="mr-9 text-[14.5px] font-semibold">{part.title}</h3>
            <p className="mt-1 text-[13px] leading-relaxed text-white/80">{part.text}</p>
            {part.quote && !compact && (
              <p className="mt-2 border-l-2 border-white/30 pl-2.5 text-[12.5px] text-white/70">
                “…{part.quote}…”
                <span className="mt-0.5 block text-[11px] text-white/45">From your document</span>
              </p>
            )}
          </div>
        )}

        {/* The control bar. */}
        {started && (
          <div
            className={cn(
              "absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/40 to-transparent pt-8 transition-opacity duration-200",
              controlsShown ? "opacity-100" : "pointer-events-none opacity-0"
            )}
            style={{
              paddingLeft: full ? "max(12px, env(safe-area-inset-left))" : compact ? 8 : 12,
              paddingRight: full ? "max(12px, env(safe-area-inset-right))" : compact ? 8 : 12,
              paddingBottom: full ? "env(safe-area-inset-bottom)" : 0,
            }}
          >
            {/* Progress: one segment per beat, like chapters. */}
            <div
              ref={trackRef}
              role="slider"
              tabIndex={0}
              aria-label="Seek"
              aria-valuemin={0}
              aria-valuemax={Math.round(grand / 1000)}
              aria-valuenow={Math.round(at / 1000)}
              aria-valuetext={`${fmt(at)} of ${fmt(grand)}`}
              className="group/track relative flex h-4 cursor-pointer touch-none items-center outline-none"
              onPointerDown={(event) => {
                draggingRef.current = true;
                try {
                  event.currentTarget.setPointerCapture(event.pointerId);
                } catch {
                  // Not every pointer can be captured; the drag still works inside the bar.
                }
                seekTo(fraction(event.clientX) * grand);
              }}
              onPointerMove={(event) => {
                setHover(fraction(event.clientX));
                if (draggingRef.current) seekTo(fraction(event.clientX) * grand);
              }}
              onPointerUp={() => {
                draggingRef.current = false;
                wake();
              }}
              onPointerCancel={() => (draggingRef.current = false)}
              onPointerLeave={() => setHover(null)}
            >
              <div className="flex h-[3px] w-full gap-[2px] transition-[height] duration-100 group-hover/track:h-[5px] group-focus-visible/track:h-[5px]">
                {segments.map(({ from, to }) => {
                  const done = Math.min(1, Math.max(0, (at - from) / Math.max(1, to - from)));
                  return (
                    <span key={from} className="relative h-full overflow-hidden bg-white/30" style={{ flexGrow: Math.max(1, to - from) }}>
                      <span className="absolute inset-y-0 left-0" style={{ width: `${done * 100}%`, background: PROGRESS }} />
                    </span>
                  );
                })}
              </div>
              <span
                className={cn(
                  "absolute top-1/2 h-[13px] w-[13px] -translate-x-1/2 -translate-y-1/2 rounded-full transition-transform duration-100",
                  touch ? "scale-100" : "scale-0 group-hover/track:scale-100 group-focus-visible/track:scale-100"
                )}
                style={{ left: `${(at / grand) * 100}%`, background: PROGRESS }}
              />
              {hover !== null && !touch && (
                <span
                  className="pointer-events-none absolute bottom-5 -translate-x-1/2 whitespace-nowrap rounded bg-[rgba(28,28,28,0.9)] px-1.5 py-0.5 text-[12px] font-medium tabular-nums text-white"
                  style={{ left: `${Math.min(96, Math.max(4, hover * 100))}%` }}
                >
                  {fmt(hover * grand)}
                  {parts ? ` · ${segments.find((entry) => hover * grand < entry.to)?.label ?? ""}` : ""}
                </span>
              )}
            </div>

            <div className={cn("flex items-center", compact ? "h-[38px] gap-0.5" : "h-[48px] gap-1")}>
              {!touch && (
                <>
                  {!compact && onPrev && (
                    <button type="button" className={button} onClick={onPrev} aria-label="Previous page" title="Previous page">
                      <SkipBack size={icon - 2} fill="currentColor" aria-hidden="true" />
                    </button>
                  )}
                  <button
                    type="button"
                    className={button}
                    onClick={toggle}
                    aria-label={playing ? "Pause" : ended ? "Replay" : "Play"}
                    title={playing ? "Pause (k)" : ended ? "Replay" : "Play (k)"}
                  >
                    {playing ? (
                      <Pause size={icon} fill="currentColor" aria-hidden="true" />
                    ) : ended ? (
                      <RotateCcw size={icon - 2} aria-hidden="true" />
                    ) : (
                      <Play size={icon} fill="currentColor" aria-hidden="true" />
                    )}
                  </button>
                  <button type="button" className={button} onClick={onNext} disabled={!onNext} aria-label="Next page" title="Next page">
                    <SkipForward size={icon - 2} fill="currentColor" aria-hidden="true" />
                  </button>
                  <div className="group/volume flex items-center">
                    <button
                      type="button"
                      className={button}
                      onClick={() => setMuted((value) => !value)}
                      aria-label={speaking ? "Mute" : "Unmute"}
                      title={speaking ? "Mute (m)" : "Unmute (m)"}
                    >
                      {speaking ? <Volume2 size={icon} aria-hidden="true" /> : <VolumeX size={icon} aria-hidden="true" />}
                    </button>
                    {!compact && (
                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.05}
                        value={muted ? 0 : volume}
                        onChange={(event) => changeVolume(Number(event.target.value))}
                        aria-label="Volume"
                        className="h-1 w-0 cursor-pointer opacity-0 accent-white transition-all duration-150 group-focus-within/volume:mx-1.5 group-focus-within/volume:w-16 group-focus-within/volume:opacity-100 group-hover/volume:mx-1.5 group-hover/volume:w-16 group-hover/volume:opacity-100"
                      />
                    )}
                  </div>
                </>
              )}
              <span className={cn("min-w-0 truncate tabular-nums text-white/95", compact ? "ml-1 text-[12px]" : "ml-2 text-[13.5px]")}>
                {fmt(at)} <span className="text-white/60">/ {fmt(grand)}</span>
              </span>
              <span className="flex-1" />
              <button
                type="button"
                className={cn(button, "relative")}
                aria-pressed={captions}
                aria-label="Captions"
                title="Captions (c)"
                onClick={toggleCaptions}
              >
                <Captions size={icon} aria-hidden="true" />
                {captions && (
                  <span className="absolute bottom-[3px] left-1/2 h-[2.5px] w-[58%] -translate-x-1/2 rounded" style={{ background: PROGRESS }} />
                )}
              </button>
              <button
                type="button"
                className={button}
                aria-expanded={menuOpen}
                aria-haspopup="menu"
                aria-label="Playback speed"
                title="Playback speed"
                onClick={() => setMenuOpen((open) => !open)}
              >
                <Settings size={icon - 1} className={cn("transition-transform duration-200", menuOpen && "rotate-45")} aria-hidden="true" />
              </button>
              {!full && !touch && (
                <button
                  type="button"
                  className={button}
                  aria-pressed={theater}
                  aria-label={theater ? "Default view" : "Theater mode"}
                  title={theater ? "Default view (t)" : "Theater mode (t)"}
                  onClick={() => setTheater((value) => !value)}
                >
                  <RectangleHorizontal size={icon} aria-hidden="true" />
                </button>
              )}
              <button
                type="button"
                className={button}
                onClick={toggleFull}
                aria-label={full ? "Exit full screen" : "Full screen"}
                title={full ? "Exit full screen (f)" : "Full screen (f)"}
              >
                {full ? <Minimize size={icon} aria-hidden="true" /> : <Maximize size={icon} aria-hidden="true" />}
              </button>
            </div>
          </div>
        )}

        {/* Speed menu, above the gear. In a small player it is one row of choices. */}
        {menuOpen && started && (
          <div
            role="menu"
            aria-label="Playback speed"
            className={cn(
              "absolute right-2 rounded-xl bg-[rgba(28,28,28,0.94)] text-white shadow-pop",
              compact ? "flex items-center gap-0.5 p-1" : "w-[168px] py-2"
            )}
            style={{ bottom: barHeight + 6 }}
          >
            {!compact && <p className="px-4 pb-1.5 text-[12px] text-white/55">Playback speed</p>}
            {RATES.map((value) => (
              <button
                key={value}
                type="button"
                role="menuitemradio"
                aria-checked={rate === value}
                className={cn(
                  "outline-none hover:bg-white/10 focus-visible:ring-2 focus-visible:ring-white",
                  compact
                    ? cn("h-8 rounded-lg px-2.5 text-[12.5px] font-medium tabular-nums", rate === value && "bg-white/20")
                    : "flex h-9 w-full items-center gap-3 px-4 text-left text-[13.5px]"
                )}
                onClick={() => {
                  setRate(value);
                  if (audioRef.current) audioRef.current.playbackRate = value;
                  setMenuOpen(false);
                  wake();
                }}
              >
                {!compact && (
                  <span className="grid w-4 place-items-center">{rate === value && <Check size={15} aria-hidden="true" />}</span>
                )}
                {compact ? `${value}×` : value === 1 ? "Normal" : `${value}×`}
              </button>
            ))}
          </div>
        )}
      </div>

      <audio
        ref={audioRef}
        src={audioUrl ?? undefined}
        preload="auto"
        onPlay={(event) => {
          setPlaying(true);
          window.dispatchEvent(new CustomEvent(PLAYING_EVENT, { detail: event.currentTarget }));
        }}
        onPause={() => {
          setPlaying(false);
          setUi(true);
        }}
        onEnded={() => {
          setPlaying(false);
          setUi(true);
          onEnded?.();
        }}
        onLoadedMetadata={(event) => {
          event.currentTarget.playbackRate = rate;
          applyStart();
        }}
      />
      <p className="sr-only" aria-live="polite">
        {ended ? "Finished" : ""}
      </p>
    </div>
  );
};

export default ScenePlayer;
