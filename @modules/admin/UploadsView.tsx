import React, { DragEvent, FC, KeyboardEvent, useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import cn from "classnames";
import { FileUp, Search, X } from "lucide-react";
import Spinner from "@/@shared/components/Spinner";
import {
  useCreateAdminUploadMutation,
  useGetAdminUploadLimitQuery,
  useGetAdminUploadsQuery,
  useGetAdminUserQuery,
  useGetAdminUsersQuery,
  useRemoveAdminUploadMutation,
} from "@/api-services/admin.service";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { AdminUpload } from "@/models/admin.model";
import { ConfirmDialog } from "./AdminDialog";
import { formatDayAndTime, initialsOf, relativeTime } from "./format";
import { FileBadge } from "./insights/DocumentsView";
import { Avatar, Card, Chip, EmptyState, ErrorState, LoadingBlock, PageHeader, buttonClass } from "./ui";
import { useUrlState } from "./useUrlState";

/** What the text reader handles. .doc isn't one of them. */
const TYPES = ["pdf", "docx", "pptx", "ppt", "txt"];

const extOf = (name: string) => (name.includes(".") ? (name.split(".").pop() ?? "").toLowerCase() : "");

const formatSize = (bytes: number) =>
  bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / (1024 * 1024)).toFixed(1)} MB`;

type Limit = { maxMb: number; plan: string };

const planLabel = (plan: string) => (plan ? plan[0].toUpperCase() + plan.slice(1) : "Their");

/** Why a file can't be uploaded, before sending it. The size limit is the student's plan's. */
const problemWith = (file: File, limit?: Limit, firstName?: string): string | null => {
  const ext = extOf(file.name);
  if (ext === "doc") return "Save .doc files as .docx or PDF first.";
  if (!TYPES.includes(ext)) return "AI Examiner can’t read this type of file.";
  if (file.size === 0) return "This file is empty.";
  if (limit && file.size > limit.maxMb * 1024 * 1024)
    return `Too big for ${firstName ? `${firstName}’s` : "their"} ${planLabel(limit.plan)} plan: files can be up to ${limit.maxMb} MB.`;
  return null;
};

const messageOf = (error: unknown) => {
  const e = error as { status?: unknown; data?: { message?: unknown } } | undefined;
  const m = e?.data?.message;
  if (typeof m === "string" && m) return m;
  if (Array.isArray(m) && m.length) return String(m[0]);
  if (e?.status === "TIMEOUT_ERROR") return "Sending took too long. Try again on a faster connection.";
  return "Couldn’t send it. Check your connection and try again.";
};

interface Student {
  id: string;
  name: string;
  firstName: string;
  email: string | null;
}

interface PendingFile {
  key: string;
  file: File;
  /** Set while sending, or after the server said no. */
  state: "waiting" | "sending" | "error";
  error?: string;
}

/* ---------- Choosing the student ---------- */

const StudentPicker: FC<{ value: Student | null; onChange: (student: Student | null) => void; disabled?: boolean }> = ({
  value,
  onChange,
  disabled,
}) => {
  const id = useId();
  const listId = `${id}-list`;
  const inputRef = useRef<HTMLInputElement>(null);
  const [text, setText] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const typed = useDebouncedValue(text.trim(), 250);
  const { data, isFetching } = useGetAdminUsersQuery(
    { search: typed, pageSize: 6, sort: "last_active" },
    { skip: typed.length < 2 }
  );
  const people = typed.length >= 2 ? (data?.users ?? []) : [];
  const showList = open && typed.length >= 2;

  const pick = (i: number) => {
    const p = people[i];
    if (!p || p.role === "guest") return;
    onChange({ id: p.id, name: p.name.trim(), firstName: p.name.trim().split(/\s+/)[0] ?? "", email: p.email });
    setText("");
    setOpen(false);
    setActive(-1);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown" && people.length) {
      e.preventDefault();
      setOpen(true);
      setActive((a) => Math.min(people.length - 1, a + 1));
    } else if (e.key === "ArrowUp" && people.length) {
      e.preventDefault();
      setActive((a) => Math.max(0, a - 1));
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (active >= 0) pick(active);
      else if (people.length === 1) pick(0);
    } else if (e.key === "Escape") {
      setOpen(false);
    }
  };

  if (value) {
    return (
      <div className="flex items-center gap-3 rounded-[12px] border border-control bg-canvas px-3 py-2.5">
        <Avatar initials={initialsOf(value.name)} seed={value.id} size={36} />
        <div className="flex min-w-0 flex-1 flex-col">
          <Link href={`/admin/users/${value.id}`} className="truncate text-sm font-semibold text-ink hover:text-accent">
            {value.name}
          </Link>
          <span className="truncate text-[13px] text-subtle">{value.email ?? "No email"}</span>
        </div>
        <button
          type="button"
          disabled={disabled}
          onClick={() => {
            onChange(null);
            setTimeout(() => inputRef.current?.focus(), 0);
          }}
          className={buttonClass.small}
        >
          Change
        </button>
      </div>
    );
  }

  return (
    <div className="relative">
      <div className="flex h-[42px] items-center gap-2 rounded-[10px] border border-control bg-surface px-3 text-muted transition-colors hover:border-control-strong focus-within:border-accent-bright focus-within:ring-2 focus-within:ring-accent-200">
        <Search size={16} strokeWidth={1.8} aria-hidden="true" className="shrink-0" />
        <input
          ref={inputRef}
          id={id}
          type="text"
          role="combobox"
          aria-expanded={showList}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
          aria-label="Student"
          autoComplete="off"
          value={text}
          placeholder="Search by name or email"
          onChange={(e) => {
            setText(e.target.value);
            setOpen(true);
            setActive(-1);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 120)}
          onKeyDown={onKeyDown}
          className="h-full min-w-0 flex-1 bg-transparent text-[16px] text-ink placeholder:text-faint focus:outline-none md:text-sm"
        />
      </div>
      {showList && (
        <ul
          id={listId}
          role="listbox"
          aria-label="Students"
          className="absolute left-0 right-0 top-full z-30 mt-1.5 rounded-[12px] border border-line bg-surface p-1.5 shadow-pop"
        >
          {people.length === 0 ? (
            <li className="px-2.5 py-2 text-[13px] text-muted">{isFetching ? "Searching…" : "No one matches."}</li>
          ) : (
            people.map((p, i) => {
              const guest = p.role === "guest";
              return (
                <li
                  key={p.id}
                  id={`${listId}-${i}`}
                  role="option"
                  aria-selected={i === active}
                  aria-disabled={guest}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    pick(i);
                  }}
                  onMouseEnter={() => setActive(i)}
                  className={cn(
                    "flex items-center gap-2.5 rounded-[8px] px-2.5 py-2",
                    guest ? "cursor-not-allowed opacity-60" : "cursor-pointer",
                    i === active && !guest && "bg-hover"
                  )}
                >
                  <Avatar initials={initialsOf(p.name)} seed={p.id} size={28} />
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate text-[13px] font-semibold text-ink">{p.name}</span>
                    <span className="truncate text-[12px] text-subtle">
                      {guest ? "Guest: needs to sign up first" : (p.email ?? "No email")}
                    </span>
                  </span>
                  {!guest && (
                    <span className="shrink-0 text-[12px] tabular-nums text-muted">
                      {p.documents} {p.documents === 1 ? "doc" : "docs"}
                    </span>
                  )}
                </li>
              );
            })
          )}
        </ul>
      )}
    </div>
  );
};

/* ---------- Choosing files ---------- */

const DropZone: FC<{ onFiles: (files: File[]) => void; hint: string; disabled?: boolean; compact?: boolean }> = ({
  onFiles,
  hint,
  disabled,
  compact,
}) => {
  const [over, setOver] = useState(false);
  const depth = useRef(0);
  const take = (list: FileList | null) => {
    if (list?.length) onFiles(Array.from(list));
  };
  const onDrag = (e: DragEvent, kind: "enter" | "leave" | "over" | "drop") => {
    e.preventDefault();
    if (disabled) return;
    if (kind === "enter") depth.current += 1;
    if (kind === "leave") depth.current = Math.max(0, depth.current - 1);
    if (kind === "drop") {
      depth.current = 0;
      take(e.dataTransfer.files);
    }
    setOver(kind !== "drop" && depth.current > 0);
  };

  return (
    <label
      onDragEnter={(e) => onDrag(e, "enter")}
      onDragLeave={(e) => onDrag(e, "leave")}
      onDragOver={(e) => onDrag(e, "over")}
      onDrop={(e) => onDrag(e, "drop")}
      className={cn(
        "flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-[12px] border border-dashed px-4 text-center transition-colors focus-within:border-accent-bright focus-within:ring-2 focus-within:ring-accent-200",
        compact ? "py-4" : "py-9",
        over ? "border-accent-bright bg-accent-100" : "border-control-strong bg-canvas hover:border-ink",
        disabled && "pointer-events-none opacity-60"
      )}
    >
      <input
        type="file"
        multiple
        accept={TYPES.map((t) => `.${t}`).join(",")}
        disabled={disabled}
        className="sr-only"
        onChange={(e) => {
          take(e.target.files);
          e.target.value = "";
        }}
      />
      {!compact && (
        <span className="mb-1 grid h-10 w-10 place-items-center rounded-full bg-surface text-ink shadow-xs">
          <FileUp size={19} strokeWidth={1.8} aria-hidden="true" />
        </span>
      )}
      <span className="text-sm text-body">
        {compact ? "Drop more files, or " : "Drop files here, or "}
        <span className="font-semibold text-accent underline underline-offset-2">choose files</span>
      </span>
      {!compact && <span className="text-[12.5px] text-muted">{hint}</span>}
    </label>
  );
};

/* ---------- The upload form ---------- */

const UploadForm: FC<{ student: Student | null; onStudent: (s: Student | null) => void }> = ({ student, onStudent }) => {
  const [files, setFiles] = useState<PendingFile[]>([]);
  const [notify, setNotify] = useState(false);
  const [sending, setSending] = useState<{ done: number; total: number } | null>(null);
  const [queued, setQueued] = useState<number | null>(null);
  const [createUpload] = useCreateAdminUploadMutation();
  const notifyId = useId();
  const { data: limit, isFetching: checkingLimit, isError: limitUnknown } = useGetAdminUploadLimitQuery(student?.id ?? "", {
    skip: !student,
  });
  const studentLimit = student && limit && !checkingLimit ? limit : undefined;
  const hint = studentLimit
    ? `PDF, Word (.docx), PowerPoint or text · up to ${studentLimit.maxMb} MB each on ${student?.firstName || "their"}’s ${planLabel(studentLimit.plan)} plan`
    : student && checkingLimit
      ? `PDF, Word (.docx), PowerPoint or text · checking ${student.firstName || "their"}’s plan…`
      : "PDF, Word (.docx), PowerPoint or text · the size limit follows the student’s plan";

  // A new student starts with the email box unticked: it's a choice per student.
  useEffect(() => setNotify(false), [student?.id]);

  const addFiles = (list: File[]) => {
    setQueued(null);
    setFiles((current) => {
      const known = new Set(current.map((f) => `${f.file.name}:${f.file.size}`));
      const fresh = list
        .filter((file) => !known.has(`${file.name}:${file.size}`))
        .map((file, i) => ({ key: `${Date.now()}-${i}-${file.name}`, file, state: "waiting" as const }));
      return [...current, ...fresh];
    });
  };

  const sendable = files.filter((f) => !problemWith(f.file, studentLimit, student?.firstName));
  // Wait for the plan's limit; if it can't be read, the server still checks it.
  const canSend = !!student && sendable.length > 0 && !sending && (!!studentLimit || limitUnknown);

  const send = async () => {
    if (!student || !canSend) return;
    const batch = sendable;
    let ok = 0;
    setQueued(null);
    setSending({ done: 0, total: batch.length });
    for (let i = 0; i < batch.length; i += 1) {
      const item = batch[i];
      setFiles((all) => all.map((f) => (f.key === item.key ? { ...f, state: "sending", error: undefined } : f)));
      try {
        await createUpload({ file: item.file, userId: student.id, notify: notify && !!student.email }).unwrap();
        ok += 1;
        setFiles((all) => all.filter((f) => f.key !== item.key));
      } catch (error) {
        setFiles((all) => all.map((f) => (f.key === item.key ? { ...f, state: "error", error: messageOf(error) } : f)));
      }
      setSending({ done: i + 1, total: batch.length });
    }
    setSending(null);
    if (ok) setQueued(ok);
  };

  const label = sending
    ? `Sending ${Math.min(sending.done + 1, sending.total)} of ${sending.total}…`
    : sendable.length > 1
      ? `Upload ${sendable.length} files`
      : "Upload file";

  return (
    <Card labelledBy="new-upload-h" className="flex flex-col">
      <div className="border-b border-line px-5 py-3.5">
        <h2 id="new-upload-h" className="text-[15px] font-bold text-ink">
          New upload
        </h2>
      </div>
      <form
        className="flex flex-col gap-6 px-5 py-5"
        onSubmit={(e) => {
          e.preventDefault();
          send();
        }}
      >
        <div className="flex flex-col gap-2">
          <span className="text-[13px] font-semibold text-ink">Student</span>
          <StudentPicker value={student} onChange={onStudent} disabled={!!sending} />
        </div>

        <div className="flex flex-col gap-2">
          <span className="text-[13px] font-semibold text-ink">Files</span>
          <DropZone onFiles={addFiles} hint={hint} disabled={!!sending} compact={files.length > 0} />
          {files.length > 0 && <p className="text-[12.5px] text-muted">{hint}</p>}
          {files.length > 0 && (
            <ul className="flex flex-col divide-y divide-line rounded-[12px] border border-line">
              {files.map((f) => {
                const problem = problemWith(f.file, studentLimit, student?.firstName);
                const error = problem ?? (f.state === "error" ? f.error : null);
                return (
                  <li key={f.key} className="flex items-center gap-3 px-3 py-2.5">
                    <FileBadge type={extOf(f.file.name) || null} className="h-9 w-7" />
                    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className="truncate text-[13px] font-semibold text-ink">{f.file.name}</span>
                      {error ? (
                        <span className="text-[12.5px] leading-snug text-danger-strong">{error}</span>
                      ) : f.state === "sending" ? (
                        <span className="inline-flex items-center gap-1.5 text-[12.5px] text-subtle">
                          <Spinner size={12} /> Sending…
                        </span>
                      ) : (
                        <span className="text-[12.5px] tabular-nums text-subtle">{formatSize(f.file.size)}</span>
                      )}
                    </span>
                    {f.state !== "sending" && (
                      <button
                        type="button"
                        aria-label={`Remove ${f.file.name}`}
                        disabled={!!sending}
                        onClick={() => setFiles((all) => all.filter((x) => x.key !== f.key))}
                        className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-muted transition-colors hover:bg-hover hover:text-ink disabled:opacity-40"
                      >
                        <X size={15} strokeWidth={2} aria-hidden="true" />
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="flex items-start gap-3">
          <input
            id={notifyId}
            type="checkbox"
            checked={notify}
            disabled={!student?.email || !!sending}
            onChange={(e) => setNotify(e.target.checked)}
            className="mt-0.5 h-[18px] w-[18px] shrink-0 cursor-pointer accent-brand disabled:cursor-not-allowed"
          />
          <label htmlFor={notifyId} className={cn("flex flex-col gap-0.5", !student?.email && "opacity-60")}>
            <span className="text-sm font-semibold text-ink">
              Email {student?.firstName || "the student"} when it’s ready
            </span>
            <span className="text-[13px] leading-snug text-subtle">
              {student && !student.email
                ? "They have no email address."
                : "A short note with a link to the document."}
            </span>
          </label>
        </div>

        <div className="flex flex-col gap-2.5">
          <button type="submit" disabled={!canSend} className={cn(buttonClass.primary, "w-full")}>
            {sending && <Spinner size={14} tone="onDark" />}
            {label}
          </button>
          <p aria-live="polite" className="min-h-[18px] text-center text-[13px] text-subtle">
            {queued
              ? `${queued === 1 ? "1 file is" : `${queued} files are`} being processed. ${
                  queued === 1 ? "It shows" : "They show"
                } as Ready when done.`
              : !student
                ? "Choose a student to upload for."
                : files.length === 0
                  ? "Add the files to upload."
                  : ""}
          </p>
        </div>
      </form>
    </Card>
  );
};

/* ---------- Recent uploads ---------- */

const StatusChip: FC<{ upload: AdminUpload }> = ({ upload }) => {
  if (upload.status === "processing")
    return (
      <Chip tone="sky" className="gap-1.5">
        <Spinner size={11} tone="current" />
        Processing
      </Chip>
    );
  if (upload.status === "failed") return <Chip tone="coral">Failed</Chip>;
  if (upload.status === "removed") return <Chip tone="grey">Removed</Chip>;
  if (upload.documentDeleted) return <Chip tone="grey">Deleted by student</Chip>;
  return <Chip tone="green">Ready</Chip>;
};

const UploadRow: FC<{ upload: AdminUpload; onRemove: (u: AdminUpload) => void; now: Date }> = ({ upload, onRemove, now }) => {
  const u = upload;
  const live = u.status === "ready" && !u.documentDeleted && !!u.documentId;
  const meta = [
    formatSize(u.fileSize),
    `by ${u.uploadedBy}`,
    relativeTime(u.createdOn, now),
    u.notifiedOn ? `emailed ${u.student.name.split(" ")[0] || "them"}` : null,
  ].filter(Boolean);

  return (
    <li className="flex gap-3.5 px-4 py-3.5 md:px-5">
      <FileBadge type={extOf(u.fileName) || null} />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex min-w-0 items-start gap-3">
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            {live ? (
              <Link href={`/admin/documents/${u.documentId}`} className="truncate font-semibold text-ink hover:text-accent">
                {u.fileName}
              </Link>
            ) : (
              <span className={cn("truncate font-semibold", u.status === "removed" ? "text-muted line-through" : "text-ink")}>
                {u.fileName}
              </span>
            )}
            <span className="text-[13px] text-subtle">
              for{" "}
              <Link href={`/admin/users/${u.student.userId}`} className="font-semibold text-body hover:text-accent">
                {u.student.name}
              </Link>
            </span>
          </span>
          <StatusChip upload={u} />
        </div>
        <p className="text-[12.5px] tabular-nums text-muted" title={formatDayAndTime(u.createdOn, now)}>
          {meta.join(" · ")}
        </p>
        {u.status === "failed" && u.error && (
          <p className="mt-0.5 text-[13px] leading-snug text-danger-strong">{u.error}</p>
        )}
        {u.status === "removed" && u.removedBy && u.removedOn && (
          <p className="text-[12.5px] text-muted">
            Removed by {u.removedBy}, {relativeTime(u.removedOn, now)}
          </p>
        )}
        {live && (
          <div className="mt-1 flex flex-wrap gap-2">
            <Link href={`/admin/documents/${u.documentId}`} className={buttonClass.small}>
              Open
            </Link>
            <button type="button" onClick={() => onRemove(u)} className={buttonClass.small}>
              Remove from account
            </button>
          </div>
        )}
      </div>
    </li>
  );
};

const RecentUploads: FC<{ student: Student | null }> = ({ student }) => {
  const [onlyStudent, setOnlyStudent] = useState(false);
  const [removing, setRemoving] = useState<AdminUpload | null>(null);
  const [remove, { isLoading: removingNow }] = useRemoveAdminUploadMutation();
  const filtered = onlyStudent && student ? { userId: student.id } : undefined;
  const [poll, setPoll] = useState(0);
  const { data, isLoading, isError, refetch } = useGetAdminUploadsQuery(filtered, {
    pollingInterval: poll,
    refetchOnMountOrArgChange: true,
  });
  const processing = data?.some((u) => u.status === "processing") ?? false;
  useEffect(() => setPoll(processing ? 4000 : 0), [processing]);
  useEffect(() => {
    if (!student) setOnlyStudent(false);
  }, [student]);
  const now = new Date();

  return (
    <Card labelledBy="recent-uploads-h" className="overflow-hidden">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-line px-5 py-3.5">
        <div className="mr-auto flex min-w-0 flex-col gap-0.5">
          <h2 id="recent-uploads-h" className="text-[15px] font-bold text-ink">
            Recent uploads
          </h2>
          <p className="text-[13px] text-subtle">Each file takes a minute or two. You can leave this page while they process.</p>
        </div>
        {student && (
          <div role="group" aria-label="Whose uploads" className="flex rounded-[10px] bg-hover p-[3px]">
            {[
              { on: false, label: "Everyone" },
              { on: true, label: student.firstName || student.name },
            ].map((o) => (
              <button
                key={o.label + String(o.on)}
                type="button"
                aria-pressed={onlyStudent === o.on}
                onClick={() => setOnlyStudent(o.on)}
                className={cn(
                  "h-8 max-w-[160px] truncate rounded-[8px] px-3 text-[13px] font-semibold transition-colors",
                  onlyStudent === o.on ? "bg-surface text-ink shadow-xs" : "text-subtle hover:text-ink"
                )}
              >
                {o.label}
              </button>
            ))}
          </div>
        )}
      </div>
      {isLoading ? (
        <LoadingBlock label="Loading uploads" />
      ) : !data ? (
        isError ? <ErrorState onRetry={refetch} /> : null
      ) : data.length === 0 ? (
        <EmptyState title={filtered ? `Nothing uploaded for ${student?.firstName || "them"} yet` : "No uploads yet"}>
          Files you upload for students show up here, with how they’re getting on.
        </EmptyState>
      ) : (
        <ul className="divide-y divide-line">
          {data.map((u) => (
            <UploadRow key={u.id} upload={u} onRemove={setRemoving} now={now} />
          ))}
        </ul>
      )}
      <ConfirmDialog
        open={!!removing}
        title="Remove this document?"
        danger
        busy={removingNow}
        confirmLabel={removingNow ? "Removing…" : "Remove"}
        message={
          removing && (
            <>
              <b className="font-semibold text-ink">{removing.fileName}</b> disappears from {removing.student.name}’s
              documents, as if they had deleted it themselves.
            </>
          )
        }
        onClose={() => setRemoving(null)}
        onConfirm={async () => {
          if (!removing) return;
          try {
            await remove(removing.id).unwrap();
            setRemoving(null);
          } catch {
            // The error toast says what went wrong; the dialog stays open to try again.
          }
        }}
      />
    </Card>
  );
};

/* ---------- The page ---------- */

/** Admins adding documents to a student's account: same processing as the student's own uploads. */
const UploadsView: FC = () => {
  const url = useUrlState();
  const studentId = url.get("student");
  const [student, setStudent] = useState<Student | null>(null);
  const { data: detail } = useGetAdminUserQuery(studentId ?? "", { skip: !studentId || student?.id === studentId });

  // Open with a student chosen when linked from their page (?student=…).
  useEffect(() => {
    if (!detail || student?.id === detail.user.id || detail.user.role === "guest") return;
    const name = `${detail.user.firstName} ${detail.user.lastName}`.trim() || detail.user.email || "Student";
    setStudent({ id: detail.user.id, name, firstName: detail.user.firstName.trim(), email: detail.user.email });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [detail]);

  const choose = (s: Student | null) => {
    setStudent(s);
    url.set({ student: s?.id });
  };

  return (
    <>
      <PageHeader
        title="Upload for a student"
        subtitle="Add documents to a student’s account. They’re read, summarised and split into topics, just like the student’s own uploads."
      />
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,400px)_minmax(0,1fr)]">
        <UploadForm student={student} onStudent={choose} />
        <RecentUploads student={student} />
      </div>
    </>
  );
};

export default UploadsView;
