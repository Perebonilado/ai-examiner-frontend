/** Visualize: a page of the document as a narrated, animated illustration. */

export type VisualStatus = "making" | "ready" | "failed" | "not_suitable";
export type VisualStep = "writing" | "checking" | "voicing" | "finishing";

export interface VisualSummaryModel {
  page: number;
  status: VisualStatus;
  step: VisualStep | null;
  title: string | null;
  reason: string | null;
  durationMs: number | null;
}

export interface VisualAllowanceModel {
  paid: boolean;
  /** Admin accounts: no monthly limit at all. */
  unlimited?: boolean;
  limit: number;
  used: number;
  remaining: number;
  resetsOn: string;
}

export interface VisualListModel {
  pages: VisualSummaryModel[];
  allowance: VisualAllowanceModel;
}

export interface VisualBeatModel {
  /** Start and end in the audio, in milliseconds. */
  s: number;
  e: number;
  text: string;
  words: { w: string; s: number; e: number }[];
}

export interface VisualPartModel {
  title: string;
  text: string;
  quote?: string;
}

export interface VisualSceneModel {
  version: number;
  /** The stage the script was drawn for (a 16:9 video frame). */
  stage?: { w: number; h: number };
  title: string;
  totalMs: number;
  beats: VisualBeatModel[];
  /** The drawing script. It only ever runs inside the player's sandboxed frame. */
  script: string;
  parts: Record<string, VisualPartModel>;
  /** Formulas, typeset by the server into SVG shapes and keyed by their TeX. Sizes are in em. */
  math?: Record<string, { body: string; vb: string; w: number; h: number; d: number }>;
}

export const VISUALIZE_LIMIT_REACHED = "VISUALIZE_LIMIT_REACHED";

export const isVisualizeLimitError = (error: unknown) =>
  (error as { data?: { code?: string } })?.data?.code === VISUALIZE_LIMIT_REACHED;

/** New videos cannot be voiced for now (the server's voice account has run out); made ones still play. */
export const VISUALIZE_VOICE_UNAVAILABLE = "VISUALIZE_VOICE_UNAVAILABLE";

export const isVoiceUnavailableError = (error: unknown) =>
  (error as { data?: { code?: string } })?.data?.code === VISUALIZE_VOICE_UNAVAILABLE;

// ---- Whole chapters: one continuous video for a topic of the document ----

export type ChapterStatus = "none" | "making" | "ready" | "failed";
export type ChapterStep = "planning" | "drawing" | "finishing";

export interface ChapterSummaryModel {
  topicId: string;
  title: string;
  startPage: number;
  endPage: number;
  pageCount: number;
  status: ChapterStatus;
  step: ChapterStep | null;
  scenesDone: number;
  scenesTotal: number;
  durationMs: number | null;
  reason: string | null;
}

export interface ChapterListModel {
  chapters: ChapterSummaryModel[];
  allowance: VisualAllowanceModel;
}

export interface ChapterSceneEntryModel {
  /** Position in the chapter, from 1. */
  seq: number;
  pages: number[];
  title: string | null;
  status: "making" | "ready" | "failed";
  durationMs: number | null;
  /** Where this part starts in the whole video, in milliseconds. */
  startMs: number;
}

export interface ChapterManifestModel extends ChapterSummaryModel {
  totalMs: number;
  /** True when every page is in the video and every point on the checklist is explained. */
  complete: boolean;
  scenes: ChapterSceneEntryModel[];
  /** The checklist, page by page: what the video explains, and when. */
  coverage: { page: number; points: { text: string; covered: boolean; seq: number; atMs: number | null }[] }[];
  /** What is on the pages but not in the video. */
  leftOut: { page: number; text: string; why: string }[];
}

export const CHAPTER_TOO_LONG = "CHAPTER_TOO_LONG";
export const errorCode = (error: unknown) => (error as { data?: { code?: string } })?.data?.code;
export const errorMessage = (error: unknown) => (error as { data?: { message?: string } })?.data?.message;
