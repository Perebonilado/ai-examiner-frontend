import { createContext, useContext } from "react";
import { DiveLevel } from "@/models/deepDive.model";

/** Where a dive starts: an idea tapped on an Easy Read page. */
export interface DiveStart {
  page: number;
  label: string;
  key: string;
  level?: DiveLevel;
  /** The tapped word, and the page it sits on. */
  button: HTMLElement;
  article: HTMLElement;
}

export interface DeepDiveState {
  /** Ideas are marked on the simplified pages. */
  on: boolean;
  documentId: string;
  /** Ideas this reader has opened in this document. */
  known: Set<string>;
  dive: (start: DiveStart) => void;
  /** Starts loading an idea's page before it is opened (on hover or press). */
  prefetch: (page: number, idea: { label: string; key: string }) => void;
}

const off: DeepDiveState = { on: false, documentId: "", known: new Set(), dive: () => undefined, prefetch: () => undefined };

export const DeepDiveContext = createContext<DeepDiveState>(off);
export const useDeepDive = () => useContext(DeepDiveContext);
