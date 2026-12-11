import React, { FC, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/router";
import { Clapperboard } from "lucide-react";
import { track } from "@/@shared/analytics/track";
import Modal from "@/@shared/components/Modal";
import Button from "@/@shared/ui/Button";
import { VisualAllowanceModel } from "@/models/visualize.model";

const formatResetDate = (iso: string | null | undefined) => {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleDateString(undefined, { month: "long", day: "numeric", timeZone: "UTC" });
};

/**
 * This month's Visualize videos are used up. On the free plan: an invitation to upgrade. On a paid
 * plan (its own monthly limit): when more can be made. Videos already made keep playing either way.
 * Rendered on the page body, so a page card's transforms can never trap it.
 */
const LimitDialog: FC<{ allowance?: VisualAllowanceModel; onClose: () => void }> = ({ allowance, onClose }) => {
  const router = useRouter();
  const primary = useRef<HTMLDivElement>(null);
  const paid = !!allowance?.paid;
  const resetDate = formatResetDate(allowance?.resetsOn);
  const limit = allowance?.limit;

  useEffect(() => {
    track("limit_hit", { which: "visualize" });
    if (!paid) track("upgrade_shown", { prompt: "Visualize videos used up" });
  }, [paid]);

  useEffect(() => {
    primary.current?.querySelector("button")?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  if (typeof document === "undefined") return null;
  return createPortal(
    <Modal>
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="visualize-limit-title"
        aria-describedby="visualize-limit-body"
        className="w-[min(420px,calc(100vw-32px))] rounded-2xl border border-edge bg-surface p-6 text-center shadow-pop"
      >
        <span className="mx-auto mb-4 grid h-[52px] w-[52px] place-items-center rounded-full bg-accent-50 text-accent">
          <Clapperboard size={22} strokeWidth={1.75} aria-hidden="true" />
        </span>
        <h2 id="visualize-limit-title" className="text-xl font-bold tracking-[-0.02em] text-ink [text-wrap:balance]">
          {paid ? "You've reached this month's video limit" : "You've used this month's free videos"}
        </h2>
        <p id="visualize-limit-body" className="mt-1.5 text-[15px] leading-normal text-subtle [text-wrap:balance]">
          {paid
            ? `Your plan includes ${limit ?? "a set number of"} Visualize videos a month.${resetDate ? ` You can make more on ${resetDate}.` : ""} Videos you've already made still play.`
            : `The free plan includes ${limit ?? "a few"} Visualize videos a month. Upgrade to turn more of your pages into videos${resetDate ? `, or make more on ${resetDate}` : ""}.`}
        </p>
        <div ref={primary} className="mt-6 flex flex-col gap-2.5">
          {paid ? (
            <Button title="OK" size="large" fullWidth onClick={onClose} />
          ) : (
            <>
              <Button title="Upgrade plan" size="large" fullWidth onClick={() => router.push("/pricing")} />
              <Button title="Not now" variant="outlined" size="large" fullWidth onClick={onClose} />
            </>
          )}
        </div>
      </div>
    </Modal>,
    document.body
  );
};

export default LimitDialog;
