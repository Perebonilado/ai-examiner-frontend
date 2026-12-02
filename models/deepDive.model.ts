/** Deep Dive (Easy Read): open any idea on a page into a short page of its own, and keep going down. */

export type DiveLevel = "university" | "secondary" | "primary";

export interface DiveIdeaModel {
  /** Exactly as it is written in the text. */
  label: string;
  /** The idea's short name, lower case: the same idea has the same key wherever it appears. */
  key: string;
}

export interface DiveTermsModel {
  page: number;
  ideas: (DiveIdeaModel & { level: DiveLevel })[];
}

export interface DiveConceptModel {
  key: string;
  title: string;
  level: DiveLevel;
  paragraphs: { text: string; ideas: DiveIdeaModel[] }[];
}

export interface DiveConceptArgs {
  documentId: string;
  /** The Easy Read page the dive started from, for context. */
  page: number;
  label: string;
  key: string;
  /** Labels from the page down to here. */
  path: string[];
}
