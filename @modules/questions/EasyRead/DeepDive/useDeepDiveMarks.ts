import { RefObject, useEffect, useState } from "react";
import { useGetDeepDiveTermsQuery } from "@/api-services/deepDive.service";
import { DiveTermsModel } from "@/models/deepDive.model";
import { useDeepDive } from "./DeepDiveContext";
import { warmLetters } from "./fallIn";

const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** The first place each idea is written in `root`, whole words only, outside links and buttons. */
const findText = (root: HTMLElement, label: string) => {
  const words = label.trim().split(/\s+/).map(escapeRegExp);
  const re = new RegExp(`(^|[^\\p{L}\\p{N}])(${words.join("\\s+")})(?=$|[^\\p{L}\\p{N}])`, "iu");
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: (nd) =>
      nd.parentElement?.closest("a, button, code, pre, .dd-term") ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT,
  });
  for (let nd = walker.nextNode(); nd; nd = walker.nextNode()) {
    const m = re.exec(nd.textContent || "");
    if (m) return { node: nd as Text, start: m.index + m[1].length, text: m[2] };
  }
  return null;
};

/** Turns each idea into a button in place, keeping the words exactly as written. */
export const markIdeas = (root: HTMLElement, ideas: DiveTermsModel["ideas"], known: Set<string>) => {
  for (const idea of ideas) {
    if (root.querySelector(`.dd-term[data-key="${CSS.escape(idea.key)}"]`)) continue;
    const hit = findText(root, idea.label);
    if (!hit) continue;
    const word = hit.node.splitText(hit.start);
    word.splitText(hit.text.length);
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "dd-term";
    btn.dataset.key = idea.key;
    btn.dataset.label = hit.text;
    btn.dataset.level = idea.level;
    btn.appendChild(document.createTextNode(hit.text));
    word.parentNode?.replaceChild(btn, word);
  }
  showKnown(root, known);
};

/** Ideas already opened get a solid green underline instead of the dotted one. */
export const showKnown = (root: HTMLElement, known: Set<string>) => {
  root.querySelectorAll<HTMLElement>(".dd-term").forEach((btn) => {
    const isKnown = known.has(btn.dataset.key || "");
    btn.classList.toggle("is-known", isKnown);
    btn.setAttribute("aria-label", `${btn.dataset.label} (${isKnown ? "opened before" : "dive in"})`);
  });
};

/**
 * Deep Dive on one simplified page: once the page is near the screen, asks for its ideas and marks
 * them in the text. Returns the props the page's text element needs.
 */
export const useDeepDiveMarks = (
  proseRef: RefObject<HTMLElement>,
  articleRef: RefObject<HTMLElement>,
  page: number,
  ready: boolean,
) => {
  const deepDive = useDeepDive();
  const active = deepDive.on && ready;
  const [near, setNear] = useState(false);

  useEffect(() => {
    if (!active || near) return;
    const el = articleRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return setNear(true);
    const io = new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && setNear(true), { rootMargin: "600px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, [active, near, articleRef]);

  const { data } = useGetDeepDiveTermsQuery({ documentId: deepDive.documentId, page }, { skip: !active || !near || !deepDive.documentId });

  useEffect(() => {
    const root = proseRef.current;
    if (!active || !root || !data?.ideas?.length) return;
    markIdeas(root, data.ideas, deepDive.known);
    warmLetters(root);
  }, [active, data, proseRef, deepDive.known]);

  const onClick = (event: React.MouseEvent) => {
    if (!active) return;
    const btn = (event.target as Element).closest<HTMLElement>(".dd-term");
    const article = articleRef.current;
    if (!btn || !article) return;
    event.preventDefault();
    deepDive.dive({ page, label: btn.dataset.label || "", key: btn.dataset.key || "", button: btn, article });
  };
  const onPointerOver = (event: React.PointerEvent) => {
    if (!active) return;
    const btn = (event.target as Element).closest<HTMLElement>(".dd-term");
    if (btn) deepDive.prefetch(page, { label: btn.dataset.label || "", key: btn.dataset.key || "" });
  };

  return { active, proseKey: active ? "dd" : "plain", onClick, onPointerOver, onPointerDown: onPointerOver };
};
