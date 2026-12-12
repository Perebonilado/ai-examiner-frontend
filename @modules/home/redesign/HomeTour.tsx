import React, { CSSProperties, FC, useId, useRef, useState } from "react";
import { Maximize, Play, Volume2 } from "lucide-react";

const VIDEO_HD = "/videos/home/ai-examiner-tour-1080.mp4";
const VIDEO_PHONE = "/videos/home/ai-examiner-tour-720.mp4";
const POSTER = "/home/redesign/tour-poster.webp";
const LENGTH = "1:37";
const TITLE = "How AI Examiner works";

/** The product demo, framed like a video player (a title bar, a control strip, a progress line and
 *  a rounded play button) so it reads at once as something to play, on a small fanned deck of sheets
 *  (the page's tilted-sheet look). Nothing downloads until play; then the browser's own controls
 *  take over and the deck settles. Captions are burned into the video. */
const HomeTour: FC = () => {
  const id = useId();
  const video = useRef<HTMLVideoElement>(null);
  const [started, setStarted] = useState(false);

  const play = () => {
    setStarted(true);
    const v = video.current;
    if (!v) return;
    v.controls = true;
    v.play().catch(() => {
      // Refused (rare after a click): the controls are showing, so they can start it themselves.
    });
  };

  // The deck at rest, and once the demo is playing.
  const tilt = (rest: string, playing: string): CSSProperties => ({ transform: started ? playing : rest });

  return (
    <section aria-labelledby={`${id}-h`} className="mx-auto max-w-[1052px] px-4 pt-[78px] lg:px-10 lg:pt-[112px] min-[1132px]:px-0">
      <h2
        id={`${id}-h`}
        className="isolate text-center text-[31px] font-semibold leading-[1.25] text-[var(--hk)] lg:text-[44px] lg:leading-[1.2]"
      >
        Watch the <span className="home-hl home-hl-2 home-hl-ink">demo</span>
      </h2>

      <div className="relative mx-auto mt-10 max-w-[920px] px-5 sm:px-6 lg:mt-[56px] lg:px-0">
        {/* the deck behind the card */}
        <span
          aria-hidden="true"
          style={tilt("rotate(-4deg) translate(-3.5%, -2%)", "rotate(-1.5deg) translate(-1.6%, -0.6%)")}
          className="absolute inset-x-2 inset-y-1 rounded-[18px] bg-[var(--hy)] sm:inset-x-6 sm:inset-y-3 sm:rounded-[22px] transition-transform duration-700 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none lg:rounded-[30px]"
        />
        <span
          aria-hidden="true"
          style={tilt("rotate(3.5deg) translate(2.5%, 4%)", "rotate(1.5deg) translate(1.2%, 2.2%)")}
          className="absolute inset-x-5 inset-y-3 rounded-[18px] bg-[var(--hp)] sm:inset-x-10 sm:inset-y-5 sm:rounded-[22px] transition-transform duration-700 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none lg:rounded-[30px]"
        />

        {/* the card */}
        <div className="relative">
          <div className="relative aspect-video overflow-hidden rounded-[16px] bg-[var(--hk)] shadow-[0_30px_60px_-28px_rgba(14,14,16,0.5)] ring-1 ring-black/5 sm:rounded-[20px] lg:rounded-[24px]">
            <video
              ref={video}
              className="absolute inset-0 h-full w-full bg-black object-cover"
              poster={POSTER}
              preload="none"
              playsInline
              controls={started}
              aria-label="AI Examiner demo"
            >
              <source src={VIDEO_PHONE} type="video/mp4" media="(max-width: 767px)" />
              <source src={VIDEO_HD} type="video/mp4" />
            </video>

            {!started && (
              <button
                type="button"
                onClick={play}
                aria-label={`Play the AI Examiner demo (${LENGTH}, with sound)`}
                className="group absolute inset-0 cursor-pointer focus-visible:outline-none"
              >
                {/* title bar, like a player's */}
                <span className="absolute inset-x-0 top-0 flex items-center gap-2 bg-[rgba(14,14,16,0.62)] px-2 py-[3px] text-left sm:gap-3 sm:px-4 sm:py-2.5 lg:px-5 lg:py-3">
                  <span className="grid h-4 w-4 shrink-0 place-items-center rounded-full bg-[var(--hp)] text-[7px] font-bold text-white sm:h-8 sm:w-8 sm:text-[12px] lg:h-9 lg:w-9 lg:text-[13px]">AI</span>
                  <span className="truncate text-[10px] font-medium text-white sm:text-[15px] lg:text-[16px]">{TITLE}</span>
                </span>

                {/* the play button: a player's rounded one, at the tip of the poster's arrow under "Watch this." */}
                <span className="absolute left-[15%] top-[74%] grid h-[30px] w-[42px] -translate-x-1/2 -translate-y-1/2 place-items-center rounded-[9px] bg-[var(--hp)] text-white shadow-[0_12px_24px_-10px_rgba(0,0,0,0.7)] transition-[transform,background-color] duration-200 ease-out group-hover:scale-[1.08] group-hover:bg-[var(--hp-hover)] group-focus-visible:ring-4 group-focus-visible:ring-white motion-reduce:transition-none sm:top-[78%] sm:h-[52px] sm:w-[74px] sm:rounded-[14px] lg:h-[64px] lg:w-[92px] lg:rounded-[18px]">
                  <Play strokeWidth={0} fill="currentColor" className="ml-[2px] h-3.5 w-3.5 sm:h-6 sm:w-6 lg:h-7 lg:w-7" aria-hidden />
                </span>

                {/* control strip and progress line, like a player's */}
                <span className="absolute inset-x-0 bottom-0 bg-[rgba(14,14,16,0.62)]">
                  <span className="block px-2 pt-1 sm:px-4 sm:pt-2.5 lg:px-5">
                    <span className="relative block h-[2px] rounded-full bg-white/35 sm:h-1">
                      <span className="absolute -top-[2px] left-0 h-[7px] w-[7px] rounded-full bg-[var(--hy)] sm:-top-1 sm:h-3 sm:w-3" />
                    </span>
                  </span>
                  <span className="flex items-center gap-2.5 px-2 pb-1 pt-[3px] text-white sm:gap-4 sm:px-4 sm:pb-2.5 sm:pt-2 lg:px-5 lg:pb-3">
                    <Play strokeWidth={0} fill="currentColor" className="h-3 w-3 sm:h-5 sm:w-5" aria-hidden />
                    <Volume2 strokeWidth={2} className="hidden h-5 w-5 sm:block" aria-hidden />
                    <span className="text-[10px] font-medium tabular-nums text-white/90 sm:text-[13px] lg:text-[14px]">0:00 / {LENGTH}</span>
                    <Maximize strokeWidth={2} className="ml-auto h-3 w-3 sm:h-[18px] sm:w-[18px]" aria-hidden />
                  </span>
                </span>
              </button>
            )}
          </div>
        </div>
      </div>
    </section>
  );
};

export default HomeTour;
