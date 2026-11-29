import React, { FC, useCallback, useEffect, useRef, useState } from "react";
import { BookOpen, Clapperboard } from "lucide-react";

/** What a page needs to flip between its text and its video. */
export interface PageMedia {
  watching: boolean;
  onToggle: () => void;
  /** The video, only while this page is flipped to it. */
  video: React.ReactNode;
  /** False when the page is wider than its pane and has to scroll sideways: no sliding then. */
  canSwipe?: boolean;
}

/**
 * The Watch button on a page: a purple pill, film icon and the word, that appears while the pointer is over the
 * page. Touch screens have no hover, so there it is not shown at all (the page is slid to the
 * right instead, see `useWatchSwipe`); it stays reachable for screen readers. The page must carry
 * the `group` class.
 */
export const WatchPageButton: FC<{ pageNumber: number; onClick: () => void }> = ({ pageNumber, onClick }) => (
  <button
    type="button"
    onClick={onClick}
    aria-label={`Watch page ${pageNumber}`}
    title="Watch this page"
    className={
      "absolute right-3 top-3 z-[3] inline-flex h-10 items-center gap-2 rounded-full bg-brand pl-3.5 pr-4 text-[13.5px] font-semibold text-white opacity-0 shadow-lift transition-[opacity,background-color] duration-150 " +
      "hover:bg-brand-hover focus-visible:opacity-100 group-hover:opacity-100 " +
      "[@media(hover:none)]:sr-only"
    }
  >
    <Clapperboard size={17} strokeWidth={1.75} aria-hidden="true" />
    Watch
  </button>
);

/** How far the page rests to the right while its Watch button is showing, in px. */
const OPEN = 84;
const EASE = "cubic-bezier(0.2, 0.8, 0.2, 1)";
const HINT_KEY = "easyread:watch-slide-shown";
/** One page per visit may show the hint, and only until the slide has been seen once. */
let hintClaimed = false;

const remembered = () => {
  try {
    return window.localStorage.getItem(HINT_KEY) === "1";
  } catch {
    return true;
  }
};
const remember = () => {
  try {
    window.localStorage.setItem(HINT_KEY, "1");
  } catch {
    // Private windows: the hint simply shows again another day.
  }
};

/** True when the touch began on something that itself scrolls sideways (a wide table). */
const inSidewaysScroller = (target: EventTarget | null, stopAt: HTMLElement) => {
  let node = target instanceof Element ? target : null;
  while (node && node !== stopAt) {
    if (node.scrollWidth > node.clientWidth + 1) {
      const overflow = window.getComputedStyle(node).overflowX;
      if (overflow === "auto" || overflow === "scroll") return true;
    }
    node = node.parentElement;
  }
  return false;
};

/**
 * Touch screens: slide a page to the right and a Watch button is uncovered behind its left edge,
 * the way a row is slid in a phone's own lists. Let go part of the way and the page rests there
 * with the button showing; slide all the way and the video opens. A touch anywhere else puts the
 * page back.
 *
 * Spread `bind` on the page, put `faceRef` on the part that slides (it needs its own background),
 * and render `action` beside it, inside the page. The page must clip what overflows it.
 */
export const useWatchSwipe = ({
  enabled,
  pageNumber,
  onWatch,
}: {
  enabled: boolean;
  pageNumber: number;
  onWatch: () => void;
}) => {
  const outerRef = useRef<HTMLElement | null>(null);
  const faceRef = useRef<HTMLDivElement | null>(null);
  const stripRef = useRef<HTMLDivElement | null>(null);
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const offset = useRef(0);
  const drag = useRef<{ id: number; x: number; y: number; base: number; width: number; locked: boolean } | null>(null);
  const swallowClick = useRef(false);
  /** True while the one-time hint is leaning the page; a touch takes over from it. */
  const hinting = useRef(false);
  const [open, setOpen] = useState(false);

  // The page and the strip behind it are moved directly, so sliding never re-renders the page.
  const place = useCallback((x: number, animate: boolean, full = false) => {
    const face = faceRef.current;
    const strip = stripRef.current;
    const button = buttonRef.current;
    offset.current = x;
    if (!face || !strip || !button) return;
    face.style.transition = animate ? `transform 260ms ${EASE}` : "none";
    strip.style.transition = animate ? `width 260ms ${EASE}` : "none";
    button.style.transition = animate ? `width 260ms ${EASE}` : "none";
    face.style.transform = x ? `translate3d(${x}px, 0, 0)` : "";
    strip.style.width = `${x}px`;
    button.style.width = `${Math.max(OPEN, x)}px`;
    button.dataset.full = full ? "true" : "false";
  }, []);

  const settle = useCallback(
    (x: number) => {
      place(x, true);
      setOpen(x > 0);
    },
    [place]
  );

  const fullAt = (width: number) => Math.min(width * 0.5, 200);

  const watch = useCallback(() => {
    remember();
    place(0, false);
    setOpen(false);
    onWatch();
  }, [onWatch, place]);

  // While the button is showing, a touch anywhere outside the page puts the page back.
  useEffect(() => {
    if (!open) return;
    const close = (event: PointerEvent) => {
      if (outerRef.current && event.target instanceof Node && outerRef.current.contains(event.target)) return;
      settle(0);
    };
    document.addEventListener("pointerdown", close, true);
    return () => document.removeEventListener("pointerdown", close, true);
  }, [open, settle]);

  useEffect(() => {
    if (!enabled && offset.current) {
      place(0, false);
      setOpen(false);
    }
  }, [enabled, place]);

  // Shown once, ever: the page on screen leans to the right for a moment, so the slide can be found.
  useEffect(() => {
    if (!enabled || hintClaimed || typeof window === "undefined") return;
    if (!window.matchMedia("(hover: none)").matches) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    if (remembered()) return;
    let back: number | undefined;
    const lean = window.setTimeout(() => {
      const outer = faceRef.current?.parentElement;
      if (!outer || hintClaimed || drag.current || offset.current) return;
      const rect = outer.getBoundingClientRect();
      const height = window.innerHeight;
      if (rect.top > height * 0.6 || rect.bottom < height * 0.3) return;
      hintClaimed = true;
      remember();
      if (buttonRef.current) {
        const middle = (Math.max(rect.top, 0) + Math.min(rect.bottom, height)) / 2 - rect.top;
        buttonRef.current.style.top = `${Math.round(middle)}px`;
      }
      hinting.current = true;
      place(OPEN, true);
      back = window.setTimeout(() => {
        if (!hinting.current) return;
        hinting.current = false;
        place(0, true);
      }, 1100);
    }, 1400);
    return () => {
      window.clearTimeout(lean);
      if (back !== undefined) window.clearTimeout(back);
    };
  }, [enabled, place]);

  const bind = {
    onPointerDown: (event: React.PointerEvent<HTMLElement>) => {
      if (!enabled || event.pointerType !== "touch" || !event.isPrimary) return;
      const outer = event.currentTarget;
      outerRef.current = outer;
      hinting.current = false;
      if (stripRef.current?.contains(event.target as Node)) return;
      if (inSidewaysScroller(event.target, outer)) return;
      const selection = window.getSelection();
      if (selection && !selection.isCollapsed) return;
      const rect = outer.getBoundingClientRect();
      drag.current = {
        id: event.pointerId,
        x: event.clientX,
        y: event.clientY,
        base: offset.current,
        width: rect.width,
        locked: false,
      };
      // The button comes up level with the finger, wherever on a long page that is.
      if (!offset.current && buttonRef.current) {
        const top = Math.min(Math.max(event.clientY - rect.top, 44), Math.max(44, rect.height - 44));
        buttonRef.current.style.top = `${Math.round(top)}px`;
      }
    },
    onPointerMove: (event: React.PointerEvent<HTMLElement>) => {
      const now = drag.current;
      if (!now || now.id !== event.pointerId) return;
      const dx = event.clientX - now.x;
      const dy = event.clientY - now.y;
      if (!now.locked) {
        // Up or down first: this is scrolling, not sliding.
        if (Math.abs(dy) > 10 && Math.abs(dy) >= Math.abs(dx)) {
          drag.current = null;
          if (now.base) settle(0);
          return;
        }
        const sideways = now.base ? Math.abs(dx) > 8 : dx > 10;
        if (!sideways || Math.abs(dx) < Math.abs(dy) * 1.3) return;
        now.locked = true;
        try {
          event.currentTarget.setPointerCapture(event.pointerId);
        } catch {
          // Not every browser lets a touch be captured; sliding works without it.
        }
      }
      let x = Math.max(0, now.base + dx);
      const limit = now.width * 0.7;
      if (x > limit) x = limit + (x - limit) * 0.2;
      place(x, false, x >= fullAt(now.width));
    },
    onPointerUp: (event: React.PointerEvent<HTMLElement>) => {
      const now = drag.current;
      if (!now || now.id !== event.pointerId) return;
      drag.current = null;
      if (!now.locked) {
        // A tap on the page while the button is showing puts the page back, and does nothing else.
        if (now.base) {
          settle(0);
          swallowClick.current = true;
          window.setTimeout(() => (swallowClick.current = false), 350);
        }
        return;
      }
      swallowClick.current = true;
      window.setTimeout(() => (swallowClick.current = false), 350);
      const x = offset.current;
      if (x >= fullAt(now.width)) watch();
      else if (x >= OPEN / 2 && !(now.base && x < now.base - 12)) {
        remember();
        settle(OPEN);
      } else settle(0);
    },
    onPointerCancel: (event: React.PointerEvent<HTMLElement>) => {
      const now = drag.current;
      if (!now || now.id !== event.pointerId) return;
      drag.current = null;
      if (now.locked) settle(offset.current >= OPEN / 2 ? OPEN : 0);
      else if (now.base) settle(0);
    },
    onClickCapture: (event: React.MouseEvent<HTMLElement>) => {
      if (!swallowClick.current) return;
      if (stripRef.current?.contains(event.target as Node)) return;
      swallowClick.current = false;
      event.preventDefault();
      event.stopPropagation();
    },
    // Up-and-down scrolling stays the browser's; sideways movement is left to the slide.
    style: enabled ? ({ touchAction: "pan-y pinch-zoom" } as React.CSSProperties) : undefined,
  };

  const action = enabled ? (
    <div
      ref={stripRef}
      aria-hidden={!open}
      className="absolute inset-y-0 left-0 z-0 overflow-hidden bg-brand"
      style={{ width: 0 }}
    >
      <button
        ref={buttonRef}
        type="button"
        tabIndex={open ? 0 : -1}
        onClick={watch}
        aria-label={`Watch page ${pageNumber}`}
        className="group/watch absolute left-0 flex -translate-y-1/2 flex-col items-center gap-1.5 py-3 text-[12px] font-semibold text-white"
        style={{ width: OPEN, top: "50%" }}
      >
        <Clapperboard
          size={22}
          strokeWidth={1.75}
          aria-hidden="true"
          className="transition-transform duration-150 group-data-[full=true]/watch:scale-125"
        />
        Watch
      </button>
    </div>
  ) : null;

  return { bind, faceRef, action };
};

/** Height of the row under the video, in px. */
export const VIDEO_PAGE_FOOT = 56;

/** Under the video on a flipped page: which page it is, and the way back to its text. Nothing else. */
export const VideoPageFoot: FC<{ pageNumber: number; onRead: () => void }> = ({ pageNumber, onRead }) => (
  <div className="flex shrink-0 items-center justify-between gap-3" style={{ height: VIDEO_PAGE_FOOT }}>
    <span className="text-[13.5px] font-semibold tabular-nums text-subtle">Page {pageNumber}</span>
    <button
      type="button"
      onClick={onRead}
      className="inline-flex h-10 items-center gap-2 rounded-full border border-control bg-surface pl-3.5 pr-4 text-[13.5px] font-semibold text-ink transition-colors hover:bg-hover"
    >
      <BookOpen size={15} strokeWidth={1.75} aria-hidden="true" />
      Read
    </button>
  </div>
);
