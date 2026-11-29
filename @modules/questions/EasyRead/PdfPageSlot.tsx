import React, { RefObject, forwardRef, useRef } from "react";
import { Page } from "react-pdf";
import useNearViewport from "./useNearViewport";
import { PageMedia, VIDEO_PAGE_FOOT, VideoPageFoot, WatchPageButton, useWatchSwipe } from "./Visualize/PageFlip";

interface Props {
  pageNumber: number;
  /** Rendered page width in CSS px (zoom and fit are applied by the caller). */
  width: number;
  /** Height / width of this page (or of page 1 until this one has loaded). */
  aspect: number;
  scrollRoot: RefObject<HTMLElement>;
  onAspect: (pageNumber: number, aspect: number) => void;
  /** Lets this page flip between itself and its video. */
  media?: PageMedia;
}

/**
 * A white PDF page at a fixed size. The canvas and text layer are only rendered while the page
 * is near the visible area, so long documents stay light; the slot keeps its size either way.
 */
const PdfPageSlot = forwardRef<HTMLDivElement, Props>(
  ({ pageNumber, width, aspect, scrollRoot, onAspect, media }, ref) => {
    const slotRef = useRef<HTMLDivElement | null>(null);
    const isNear = useNearViewport(slotRef, scrollRoot, "1200px 0px");
    // Flipped to its video, the page takes the video's shape: the video runs the page's full
    // width, with one row under it for the page number and the way back.
    const pad = width < 520 ? 10 : 16;
    const height = media?.watching
      ? Math.round(((width - pad * 2) * 9) / 16) + VIDEO_PAGE_FOOT + pad
      : Math.round(width * aspect);
    // Touch screens: the page slides to the right to uncover its Watch button.
    const swipe = useWatchSwipe({
      enabled: !!media && !media.watching && media.canSwipe !== false,
      pageNumber,
      onWatch: () => media?.onToggle(),
    });

    return (
      <div
        ref={(el) => {
          slotRef.current = el;
          if (typeof ref === "function") ref(el);
          else if (ref) ref.current = el;
        }}
        data-page-number={pageNumber}
        aria-label={`Page ${pageNumber}`}
        role="region"
        className="group relative mx-auto mb-3 overflow-hidden rounded-[3px] bg-white shadow-page md:mb-5"
        {...swipe.bind}
        style={{ ...swipe.bind.style, width, height }}
      >
        {swipe.action}
        {media?.watching && (
          <div className="absolute inset-0 z-[3] flex flex-col bg-surface" style={{ padding: `${pad}px ${pad}px 0` }}>
            {media.video}
            <VideoPageFoot pageNumber={pageNumber} onRead={media.onToggle} />
          </div>
        )}
        {/* The face of the page: the part that slides. While the page shows its video, the page
            itself is not drawn underneath. */}
        <div ref={swipe.faceRef} className="absolute inset-0 z-[1] bg-white">
          {media && !media.watching && <WatchPageButton pageNumber={pageNumber} onClick={media.onToggle} />}
          {isNear && !media?.watching && (
            <Page
              pageNumber={pageNumber}
              width={width}
              loading={null}
              onLoadSuccess={(page) => {
                if (page.originalWidth > 0) {
                  onAspect(pageNumber, page.originalHeight / page.originalWidth);
                }
              }}
            />
          )}
        </div>
      </div>
    );
  }
);

PdfPageSlot.displayName = "PdfPageSlot";

export default PdfPageSlot;
