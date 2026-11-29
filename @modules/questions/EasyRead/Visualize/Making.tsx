import React, { FC } from "react";
import cn from "classnames";
import { Play } from "lucide-react";

interface Props {
  /** What is happening now, in a few words. Read out by screen readers; not shown. */
  label: string;
  /** How far along: `done` of `steps`, the one after `done` being worked on. */
  done: number;
  steps: number;
}

/**
 * Shown where a video will be while it is being made: a turning ring and a row of marks for how
 * far along it is. No words on screen.
 */
const Making: FC<Props> = ({ label, done, steps }) => {
  const count = Math.max(1, Math.min(12, steps));
  return (
    <div className="flex flex-col items-center gap-5" role="status">
      <span className="relative grid h-14 w-14 place-items-center">
        <svg
          viewBox="0 0 56 56"
          aria-hidden="true"
          className="absolute inset-0 h-full w-full motion-safe:animate-spin motion-safe:[animation-duration:1.1s]"
        >
          <circle cx="28" cy="28" r="25" fill="none" strokeWidth="3" className="stroke-control" />
          <path d="M28 3a25 25 0 0 1 25 25" fill="none" strokeWidth="3" strokeLinecap="round" className="stroke-accent" />
        </svg>
        <Play size={17} fill="currentColor" className="translate-x-[1.5px] text-accent" aria-hidden="true" />
      </span>
      <span className="sr-only">{label}</span>
      <span className="flex gap-1.5" aria-hidden="true">
        {Array.from({ length: count }, (_, index) => (
          <span
            key={index}
            className={cn(
              "h-1 w-7 rounded-full",
              index < done ? "bg-accent" : index === done ? "bg-accent-300 motion-safe:animate-pulse" : "bg-control"
            )}
          />
        ))}
      </span>
    </div>
  );
};

export default Making;
