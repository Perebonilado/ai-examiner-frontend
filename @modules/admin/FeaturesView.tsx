import React, { FC, useEffect, useId, useState } from "react";
import cn from "classnames";
import { useGetAdminFeaturesQuery, useSetAdminFeatureMutation } from "@/api-services/admin.service";
import { FeatureMode, FeatureState } from "@/models/admin.model";
import { formatDayAndTime } from "./format";
import { Card, Chip, ErrorState, LoadingBlock, PageHeader, buttonClass } from "./ui";

const MODES: { value: FeatureMode; label: string }[] = [
  { value: "off", label: "Off" },
  { value: "users", label: "Chosen people" },
  { value: "all", label: "Everyone" },
];

/** One address to a line, as typed; tidied the same way the server does it. */
const toEmails = (text: string) =>
  Array.from(new Set(text.split(/[\s,;]+/).map((entry) => entry.trim().toLowerCase()).filter(Boolean))).sort();

const apiMessage = (error: unknown, fallback: string) => {
  const data = (error as { data?: { message?: unknown } })?.data;
  return typeof data?.message === "string" ? data.message : fallback;
};

const StatusChip: FC<{ feature: FeatureState }> = ({ feature }) => {
  if (feature.mode === "all") return <Chip tone="green">On for everyone</Chip>;
  if (feature.mode === "users") {
    const count = feature.emails.length;
    return <Chip tone="violet">{count === 1 ? "On for 1 person" : `On for ${count} people`}</Chip>;
  }
  return <Chip tone="grey">Off</Chip>;
};

const FeatureCard: FC<{ feature: FeatureState; you: string }> = ({ feature, you }) => {
  const [mode, setMode] = useState<FeatureMode>(feature.mode);
  const [people, setPeople] = useState(feature.emails.join("\n"));
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [save, { isLoading }] = useSetAdminFeatureMutation();
  const titleId = useId();
  const peopleId = useId();

  // After a save (here or by another admin), show what the server now holds.
  const stored = feature.emails.join("\n");
  useEffect(() => {
    setMode(feature.mode);
    setPeople(stored);
  }, [feature.mode, stored]);

  const emails = toEmails(people);
  const changed = mode !== feature.mode || emails.join("\n") !== stored;
  const includesYou = emails.includes(you.toLowerCase());

  const submit = async () => {
    setSaved(false);
    if (mode === "users" && !emails.length) {
      setError("Add at least one email address, or choose Off.");
      return;
    }
    setError(null);
    try {
      await save({ key: feature.key, mode, emails }).unwrap();
      setSaved(true);
    } catch (e) {
      setError(apiMessage(e, "That could not be saved. Try again in a moment."));
    }
  };

  return (
    <Card labelledBy={titleId} className="flex flex-col gap-5 p-5 md:p-6">
      <div className="flex flex-wrap items-start gap-x-4 gap-y-2">
        <div className="mr-auto flex min-w-0 flex-col gap-1">
          <h2 id={titleId} className="text-[17px] font-bold text-ink">
            {feature.name}
          </h2>
          <p className="max-w-[60ch] text-sm text-subtle">{feature.description}</p>
        </div>
        <StatusChip feature={feature} />
      </div>

      <div role="radiogroup" aria-label={`Who can use ${feature.name}`} className="flex w-full max-w-[420px] gap-0.5 rounded-[10px] bg-well p-[3px]">
        {MODES.map((option) => (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={mode === option.value}
            onClick={() => {
              setMode(option.value);
              setSaved(false);
              setError(null);
            }}
            className={cn(
              "h-9 min-w-0 flex-1 rounded-lg px-2 text-[13.5px] font-semibold transition-colors",
              mode === option.value ? "bg-surface text-ink shadow-xs" : "text-subtle hover:text-ink"
            )}
          >
            {option.label}
          </button>
        ))}
      </div>

      {mode === "users" && (
        <div className="flex max-w-[520px] flex-col gap-2">
          <label htmlFor={peopleId} className="text-[13px] font-semibold text-ink">
            Who can use it
          </label>
          <textarea
            id={peopleId}
            value={people}
            onChange={(event) => {
              setPeople(event.target.value);
              setSaved(false);
            }}
            rows={Math.min(10, Math.max(3, emails.length + 1))}
            spellCheck={false}
            placeholder="name@example.com"
            className="w-full rounded-[10px] border border-control bg-surface px-3 py-2.5 text-[16px] leading-relaxed text-ink placeholder:text-faint hover:border-control-strong focus:border-accent-bright focus:outline-none focus:ring-2 focus:ring-accent-200 md:text-sm"
          />
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <p className="mr-auto text-[13px] text-subtle">
              One email address to a line: the address they sign in with.
            </p>
            {!includesYou && (
              <button
                type="button"
                className={buttonClass.small}
                onClick={() => {
                  setPeople((text) => (text.trim() ? `${text.trim()}\n${you}` : you));
                  setSaved(false);
                }}
              >
                Add myself
              </button>
            )}
          </div>
        </div>
      )}

      {mode === "all" && feature.mode !== "all" && (
        <p className="max-w-[60ch] text-sm text-subtle">Saving this switches {feature.name} on for every student.</p>
      )}

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <button type="button" className={buttonClass.primary} disabled={!changed || isLoading} onClick={submit}>
          {isLoading ? "Saving..." : "Save"}
        </button>
        <p role="status" className={cn("text-[13px]", error ? "font-semibold text-danger-strong" : "text-subtle")}>
          {error
            ? error
            : saved && !changed
              ? "Saved. It takes effect within half a minute."
              : feature.updatedOn
                ? `Last changed ${formatDayAndTime(feature.updatedOn)}${feature.updatedBy ? ` by ${feature.updatedBy}` : ""}`
                : "Never switched on."}
        </p>
      </div>
    </Card>
  );
};

/** Admin, Features: choose who each feature is switched on for. */
const FeaturesView: FC = () => {
  const { data, isLoading, isError, refetch } = useGetAdminFeaturesQuery();
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Features" subtitle="Switch a feature off, on for chosen people, or on for everyone." />
      {isLoading ? (
        <LoadingBlock />
      ) : isError || !data ? (
        <ErrorState onRetry={refetch} />
      ) : (
        data.features.map((feature) => <FeatureCard key={feature.key} feature={feature} you={data.you} />)
      )}
    </div>
  );
};

export default FeaturesView;
