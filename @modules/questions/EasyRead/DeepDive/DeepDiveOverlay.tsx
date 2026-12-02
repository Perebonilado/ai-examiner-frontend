import React, { FC, RefObject, useCallback, useEffect, useRef, useState } from "react";
import cn from "classnames";
import { ArrowUp, X } from "lucide-react";
import { useDeepDivePrefetch, useLazyGetDeepDiveIdeaQuery } from "@/api-services/deepDive.service";
import { DiveConceptModel, DiveIdeaModel, DiveLevel } from "@/models/deepDive.model";
import { track } from "@/@shared/analytics/track";
import { DiveStart } from "./DeepDiveContext";
import { renderExplain } from "./explainRender";
import { streamDeepDiveFull } from "@/api-services/deepDive-stream";
import { assembleTitle, ping, playDive, playRise, prefersReducedMotion } from "./fallIn";

/** One page of the dive: the Easy Read page at the top, then each idea opened from it. */
interface Entry {
  key: string;
  label: string;
  title: string;
  level?: DiveLevel;
}

/** An idea's full explanation, as far as it has been written. Kept while Deep Dive is open, so
 *  coming back up to an idea shows it again. */
interface Full {
  text: string;
  /** Drawings sent separately, by their number in the text. */
  drawings: Record<string, string | null>;
  status: "writing" | "done" | "failed";
  error?: string;
  controller?: AbortController;
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** A paragraph with the ideas underneath it turned into buttons, first mention each. */
const linkIdeas = (text: string, ideas: DiveIdeaModel[], known: Set<string>) => {
  const hits: { start: number; end: number; idea: DiveIdeaModel; words: string }[] = [];
  for (const idea of ideas) {
    const re = new RegExp(`(^|[^\\p{L}\\p{N}])(${idea.label.trim().split(/\s+/).map(escapeRegExp).join("\\s+")})(?=$|[^\\p{L}\\p{N}])`, "iu");
    const m = re.exec(text);
    if (!m) continue;
    const start = m.index + m[1].length, end = start + m[2].length;
    if (hits.some((h) => start < h.end && end > h.start)) continue;
    hits.push({ start, end, idea, words: m[2] });
  }
  hits.sort((a, b) => a.start - b.start);
  let out = "", at = 0;
  for (const h of hits) {
    const k = known.has(h.idea.key);
    out += esc(text.slice(at, h.start));
    out += `<button type="button" class="dd-term${k ? " is-known" : ""}" data-key="${esc(h.idea.key)}" data-label="${esc(h.words)}" aria-label="${esc(h.words)} (${k ? "opened before" : "dive in"})">${esc(h.words)}</button>`;
    at = h.end;
  }
  return out + esc(text.slice(at));
};

interface Props {
  documentId: string;
  start: DiveStart;
  /** The reader under the overlay: the first dive starts from it, and the last rise lands on it. */
  readerRef: RefObject<HTMLElement>;
  known: Set<string>;
  onKnown: (keys: string[]) => void;
  onClose: () => void;
}

/**
 * Deep Dive: the dive itself. Covers the reader while you are inside an idea. The first dive flies
 * from the real Easy Read page into the idea; each idea's page marks simpler ideas to dive into;
 * coming all the way back up lands on the word you started from, and closes.
 */
const DeepDiveOverlay: FC<Props> = ({ documentId, start, readerRef, known, onKnown, onClose }) => {
  const stageRef = useRef<HTMLDivElement>(null);
  const first: Entry[] = [
    { key: "__page", label: `Page ${start.page}`, title: `Page ${start.page}` },
    { key: start.key, label: start.label, title: capital(start.label), level: start.level },
  ];
  const [path, setPathState] = useState<Entry[]>(first);
  const pathRef = useRef<Entry[]>(first);
  const setPath = (next: Entry[]) => {
    pathRef.current = next;
    setPathState(next);
  };
  const [landed, setLanded] = useState(false);
  const busy = useRef(true);
  const current = useRef<HTMLElement | null>(null);
  const knownRef = useRef(known);
  knownRef.current = known;
  const [fetchIdea] = useLazyGetDeepDiveIdeaQuery();
  const prefetchIdea = useDeepDivePrefetch("getDeepDiveIdea");
  const reduced = prefersReducedMotion();

  const argsFor = useCallback(
    (entries: Entry[], idx: number) => ({
      documentId,
      page: start.page,
      label: entries[idx].label,
      key: entries[idx].key,
      path: entries.slice(1, idx).map((e) => e.label),
    }),
    [documentId, start.page],
  );

  /** Fills a page with what it says, or its loading or failed state. */
  const fill = useCallback(
    (layer: HTMLElement, entries: Entry[], idx: number, concept: DiveConceptModel | null, failed = false, extraKnown: string[] = [], failMessage?: string) => {
      const entry = entries[idx];
      const knownNow = new Set([...Array.from(knownRef.current), ...extraKnown]);
      const onPath = new Set(entries.slice(0, idx + 1).map((e) => e.key));
      const title = layer.querySelector<HTMLElement>(".dd-title");
      if (title && !title.dataset.built && concept?.title) title.textContent = concept.title;
      const body = layer.querySelector<HTMLElement>(".dd-body");
      const after = layer.querySelector<HTMLElement>(".dd-after");
      if (!body || !after) return;
      if (failed) {
        body.innerHTML = `<div class="dd-note dd-boxed dd-failed"><span>${failMessage ? esc(failMessage) : `Couldn't open <b>${esc(entry.title)}</b>. Check your connection and try again.`}</span><button type="button" class="dd-retry" data-retry="1">Try again</button></div>`;
        return;
      }
      if (!concept) {
        body.innerHTML = '<div class="dd-loading" role="status" aria-label="Opening this idea"><i></i><i></i><i></i><i></i></div>';
        return;
      }
      concepts.current.set(entry.key, concept);
      const ideas = concept.paragraphs.map((p) => p.ideas.filter((i) => !onPath.has(i.key)));
      body.innerHTML = concept.paragraphs.map((p, i) => `<p>${linkIdeas(p.text, ideas[i], knownNow)}</p>`).join("");
      const all = ideas.flat();
      let note = "";
      if (all.length && all.every((i) => knownNow.has(i.key)))
        note = '<div class="dd-note dd-boxed dd-clicks"><span>You\'ve opened every idea on this page. <b>Read it once more</b>: it should click now.</span></div>';
      after.innerHTML = note;
      renderMore(layer, entries, idx);
      if (!reduced)
        body.querySelectorAll("p").forEach((p, i) =>
          p.animate([{ opacity: 0, transform: "translateY(6px)" }, { opacity: 1, transform: "none" }], { duration: 380, delay: 60 * i, easing: "cubic-bezier(.2,.8,.2,1)", fill: "backwards" }),
        );
      // The next dive is most likely one of these: start loading them now.
      all.filter((i) => !knownNow.has(i.key)).forEach((i) => prefetchIdea(argsFor([...entries.slice(0, idx + 1), { key: i.key, label: i.label, title: i.label }], idx + 1)));
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [argsFor, prefetchIdea, reduced],
  );

  /* ---------- "Explain it fully": the long, step-by-step explanation with figures ---------- */

  const fulls = useRef(new Map<string, Full>());
  const concepts = useRef(new Map<string, DiveConceptModel>());
  const figureCache = useRef(new Map<string, string>());
  const paintQueued = useRef(new WeakSet<HTMLElement>());

  /** The slot under the short explanation: the button, or the full explanation so far. */
  const renderMore = (layer: HTMLElement, entries: Entry[], idx: number) => {
    const slot = layer.querySelector<HTMLElement>(".dd-more");
    if (!slot) return;
    const entry = entries[idx];
    const full = fulls.current.get(entry.key);
    if (!full) {
      slot.innerHTML =
        '<button type="button" class="dd-expand" data-expand="1"><span class="dd-expand-ico" aria-hidden="true">+</span>' +
        `<span><b>Teach me this from the start</b><small>A full lesson: step by step on the board, with drawings and practice questions</small></span></button>`;
      return;
    }
    let section = slot.querySelector<HTMLElement>(".dd-full");
    if (!section) {
      slot.innerHTML = '<section class="dd-full" aria-label="The lesson" aria-live="polite"><p class="dd-full-head">The lesson</p><div class="dd-full-body"></div></section>';
      section = slot.querySelector<HTMLElement>(".dd-full");
    }
    const bodyEl = section?.querySelector<HTMLElement>(".dd-full-body");
    if (!bodyEl) return;
    const exclude = new Set(entries.slice(0, idx + 1).map((e) => e.key));
    let html = full.text
      ? renderExplain(full.text, full.status !== "writing", {
          exclude,
          known: knownRef.current,
          cache: figureCache.current,
          drawings: full.drawings,
          ideas: (concepts.current.get(entry.key)?.paragraphs || []).flatMap((p) => p.ideas),
        })
      : "";
    if (full.status === "writing" && !full.text) html = '<div class="dd-loading" role="status" aria-label="Preparing the lesson"><i></i><i></i><i></i><i></i></div>';
    if (full.status === "failed")
      html += `<div class="dd-note dd-boxed dd-failed"><span>${esc(full.error || "Couldn't write the full explanation.")}</span><button type="button" class="dd-retry" data-expand="1">Try again</button></div>`;
    bodyEl.innerHTML = html;
  };

  /** Repaints a page's full explanation once per frame while it is being written. */
  const paintSoon = (layer: HTMLElement, entries: Entry[], idx: number) => {
    if (paintQueued.current.has(layer)) return;
    paintQueued.current.add(layer);
    requestAnimationFrame(() => {
      paintQueued.current.delete(layer);
      if (layer === current.current && layer.isConnected) renderMore(layer, entries, idx);
    });
  };

  const explainFully = (layer: HTMLElement) => {
    const entries = pathRef.current, idx = entries.length - 1, key = entries[idx].key;
    const known = fulls.current.get(key);
    if (known && known.status !== "failed") return;
    const controller = new AbortController();
    const full: Full = { text: "", drawings: {}, status: "writing", controller };
    fulls.current.set(key, full);
    renderMore(layer, entries, idx);
    track("deep_dive_opened", { documentId, depth: idx, idea: key, full: true });
    // Only the page on screen is repainted; the lesson is kept for when you come back to it.
    const repaint = () => {
      const entriesNow = pathRef.current;
      if (current.current && entriesNow[entriesNow.length - 1].key === key) paintSoon(current.current, entriesNow, entriesNow.length - 1);
    };
    streamDeepDiveFull(argsFor(entries, idx), {
      signal: controller.signal,
      onDelta: (text) => {
        full.text += text;
        repaint();
      },
      onFigure: (id, svg) => {
        full.drawings[String(id)] = svg;
        repaint();
      },
    })
      .then((status) => {
        full.status = "done";
        if (status === "truncated") full.text += "\n\n(The lesson was cut short.)";
      })
      .catch((error: Error) => {
        if (error?.name === "AbortError") return;
        full.status = "failed";
        full.error = error?.message;
      })
      .finally(() => {
        full.controller = undefined;
        const at = pathRef.current.findIndex((e) => e.key === key);
        if (at >= 0 && current.current && pathRef.current[pathRef.current.length - 1].key === key) renderMore(current.current, pathRef.current, at);
      });
  };

  // Closing Deep Dive stops any explanation still being written.
  useEffect(() => {
    const map = fulls.current;
    return () => map.forEach((f) => f.controller?.abort());
  }, []);

  const makeLayer = useCallback((entries: Entry[], idx: number) => {
    const entry = entries[idx];
    const layer = document.createElement("div");
    layer.className = "dd-layer";
    layer.innerHTML =
      `<div class="dd-inner"><div class="dd-head"><h2 class="dd-title" tabindex="-1">${esc(entry.title)}</h2></div>` +
      `<div class="dd-body"></div><div class="dd-more"></div><div class="dd-after"></div>` +
      `<button type="button" class="dd-up" data-rise="${idx - 1}"><span class="dd-up-ico">↑</span>Back to ${esc(entries[idx - 1].title)}</button></div>`;
    return layer;
  }, []);

  /** Loads an idea's page into its layer. Resolves once it is filled (or has failed). */
  const load = useCallback(
    (layer: HTMLElement, entries: Entry[], idx: number, extraKnown: string[] = []) => {
      let settled = false;
      const request = fetchIdea(argsFor(entries, idx), true);
      const shown = request
        .unwrap()
        .then((concept) => {
          settled = true;
          if (!entries[idx].level) entries[idx].level = concept.level;
          fill(layer, entries, idx, concept, false, extraKnown);
          return true;
        })
        .catch((error: { data?: { message?: unknown } }) => {
          settled = true;
          const message = typeof error?.data?.message === "string" ? error.data.message : undefined;
          fill(layer, entries, idx, null, true, [], message);
          return false;
        });
      // A cached page is filled straight away; anything slower shows its loading state meanwhile.
      Promise.resolve().then(() => !settled && fill(layer, entries, idx, null));
      return shown;
    },
    [argsFor, fetchIdea, fill],
  );

  // The first dive: from the word on the Easy Read page into its idea. Once only, even if React
  // runs this twice in development.
  const started = useRef(false);
  useEffect(() => {
    const stage = stageRef.current, reader = readerRef.current;
    if (!stage || !reader || started.current) return;
    started.current = true;
    const entries = pathRef.current;
    const layer = makeLayer(entries, 1);
    stage.appendChild(layer);
    current.current = layer;
    load(layer, entries, 1);
    track("deep_dive_opened", { documentId, depth: 1, idea: start.key });
    const land = () => {
      busy.current = false;
      setLanded(true);
      layer.querySelector<HTMLElement>(".dd-title")?.focus({ preventScroll: true });
    };
    if (reduced) {
      assembleTitle(layer.querySelector(".dd-title"));
      land();
    } else playDive({ stage, from: reader, words: start.article, fromReader: true, button: start.button, to: layer }).then(land);
    // Runs once, for the dive this overlay was opened with.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const dive = useCallback(
    async (btn: HTMLElement) => {
      const stage = stageRef.current, old = current.current;
      if (busy.current || !stage || !old) return;
      busy.current = true;
      const entries = [...pathRef.current, { key: btn.dataset.key || "", label: btn.dataset.label || "", title: capital(btn.dataset.label || "") }];
      setPath(entries);
      const layer = makeLayer(entries, entries.length - 1);
      stage.appendChild(layer);
      load(layer, entries, entries.length - 1);
      track("deep_dive_opened", { documentId, depth: entries.length - 1, idea: btn.dataset.key });
      if (reduced) assembleTitle(layer.querySelector(".dd-title"));
      else await playDive({ stage, from: old, words: old, fromReader: false, button: btn, to: layer });
      old.remove();
      current.current = layer;
      layer.querySelector<HTMLElement>(".dd-title")?.focus({ preventScroll: true });
      busy.current = false;
    },
    [documentId, load, makeLayer, reduced],
  );

  const rise = useCallback(
    async (to: number) => {
      const stage = stageRef.current, from = current.current, reader = readerRef.current;
      const entries = pathRef.current;
      if (busy.current || !stage || !from || !reader || to < 0 || to >= entries.length - 1) return;
      busy.current = true;
      const child = entries[to + 1];
      const left = entries.slice(to + 1).map((e) => e.key);
      onKnown(left);
      const kept = entries.slice(0, to + 1);
      setPath(kept);

      if (to === 0) {
        // All the way back to the Easy Read page, landing on the word you started from.
        setLanded(false);
        const btn = start.article.querySelector<HTMLElement>(`.dd-term[data-key="${CSS.escape(child.key)}"]`) || start.button;
        btn.classList.add("is-known");
        if (!reduced) await playRise({ stage, from, to: reader, words: start.article, toReader: true, button: btn });
        btn.classList.add("dd-pop");
        ping(reader, btn);
        btn.focus({ preventScroll: true });
        onClose();
        return;
      }

      const layer = makeLayer(kept, to);
      layer.style.visibility = "hidden";
      stage.appendChild(layer);
      await load(layer, kept, to, left);
      const btn = layer.querySelector<HTMLElement>(`.dd-term[data-key="${CSS.escape(child.key)}"]`);
      if (btn && btn.offsetTop > layer.clientHeight - 90) layer.scrollTop = Math.max(0, btn.offsetTop - layer.clientHeight * 0.4);
      layer.querySelector<HTMLElement>(".dd-title")?.setAttribute("data-built", "1");
      if (reduced || !btn) {
        layer.style.visibility = "";
        from.remove();
      } else {
        await playRise({ stage, from, to: layer, words: layer, toReader: false, button: btn });
        from.remove();
      }
      current.current = layer;
      if (btn) {
        btn.classList.add("dd-pop");
        ping(stage, btn);
        btn.focus({ preventScroll: true });
      }
      busy.current = false;
    },
    [load, makeLayer, onClose, onKnown, readerRef, reduced, start],
  );

  const onStageClick = (event: React.MouseEvent) => {
    const target = event.target as Element;
    const term = target.closest<HTMLElement>(".dd-term");
    if (term) return void dive(term);
    if (target.closest("[data-expand]") && current.current && !busy.current) return void explainFully(current.current);
    const up = target.closest<HTMLElement>("[data-rise]");
    if (up) return void rise(Number(up.dataset.rise));
    if (target.closest("[data-retry]") && current.current && !busy.current) {
      const entries = pathRef.current;
      load(current.current, entries, entries.length - 1);
    }
  };
  const onStagePointer = (event: React.PointerEvent) => {
    const term = (event.target as Element).closest<HTMLElement>(".dd-term");
    if (!term) return;
    const entries = pathRef.current;
    prefetchIdea(argsFor([...entries, { key: term.dataset.key || "", label: term.dataset.label || "", title: "" }], entries.length));
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") rise(pathRef.current.length - 2);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [rise]);

  const depth = path.length - 1;

  return (
    <div className={cn("dd-overlay", landed && "is-landed")} role="dialog" aria-label={`Deep Dive: ${path[path.length - 1].title}`}>
      <nav className="dd-trail" aria-label="Your dive">
        <ol>
          {path.map((e, i) => (
            <li key={`${e.key}-${i}`}>
              <button type="button" className="dd-crumb" aria-current={i === depth ? "true" : undefined} onClick={() => i < depth && rise(i)}>
                {e.title}
              </button>
            </li>
          ))}
        </ol>
        <span className="dd-depth">Depth {depth}</span>
        <button type="button" className="dd-trail-btn" onClick={() => rise(depth - 1)} aria-label="Up one level">
          <ArrowUp size={15} strokeWidth={2} aria-hidden="true" />
          <span>Up</span>
        </button>
        <button type="button" className="dd-trail-btn dd-close" onClick={() => rise(0)} aria-label={`Back to page ${start.page}`}>
          <X size={15} strokeWidth={2} aria-hidden="true" />
          <span>Back to page {start.page}</span>
        </button>
      </nav>
      <div className="dd-main">
        <div ref={stageRef} className="dd-stage" onClick={onStageClick} onPointerOver={onStagePointer} onPointerDown={onStagePointer} />
      </div>
    </div>
  );
};

export default DeepDiveOverlay;
