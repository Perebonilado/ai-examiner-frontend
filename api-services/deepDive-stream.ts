import Cookies from "js-cookie";
import { API_BASE_URL, accessToken } from "@/constants";
import { createSseParser } from "@/@modules/chat/chatStreamUtils";
import { DiveConceptArgs } from "@/models/deepDive.model";

/**
 * Deep Dive's full explanation of an idea, read as it is written. Calls onDelta for each new piece
 * of text; resolves with how it ended, or rejects with a readable message (or an AbortError).
 */
export const streamDeepDiveFull = async (
  { documentId, ...body }: DiveConceptArgs,
  {
    signal,
    onDelta,
    onFigure,
  }: {
    signal: AbortSignal;
    onDelta: (text: string) => void;
    /** A drawing for the place marked ":::figure id", or null if it could not be drawn. */
    onFigure?: (id: number, svg: string | null) => void;
  }
): Promise<"done" | "truncated"> => {
  const token = Cookies.get(accessToken);
  const response = await fetch(`${API_BASE_URL}/deep-dive/${documentId}/ideas/full`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "text/event-stream",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
    signal,
  });
  if (!response.ok || !response.body) {
    const data = await response.json().catch(() => ({}));
    throw new Error(typeof data?.message === "string" && data.message ? data.message : "Couldn't open the full explanation.");
  }
  let status: "done" | "truncated" | null = null;
  let failure: string | null = null;
  const feed = createSseParser((event, raw) => {
    let data: { text?: string; status?: string; message?: string; id?: number; svg?: string | null };
    try {
      data = JSON.parse(raw);
    } catch {
      return;
    }
    if (event === "delta" && typeof data.text === "string") onDelta(data.text);
    else if (event === "figure" && typeof data.id === "number") onFigure?.(data.id, typeof data.svg === "string" ? data.svg : null);
    else if (event === "done") status = data.status === "truncated" ? "truncated" : "done";
    else if (event === "error") failure = data.message || "Couldn't write the full explanation.";
  });
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    feed(decoder.decode(value, { stream: true }));
  }
  feed(decoder.decode());
  if (status) return status;
  throw new Error(failure || "The explanation was cut off. Try again.");
};
