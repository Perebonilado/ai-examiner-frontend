/**
 * Deep Dive's "fall in" shot. The camera plunges into the tapped word, through the hole of one of
 * its letters (the "o" of "dot product"), and lands on the idea's page, which waits inside that
 * hole. Going up runs the same shot backwards.
 *
 * How it stays seamless: at the first frame, a canvas takes over drawing every word of the page
 * being left, at exactly the place and in exactly the font the browser drew it, while the page's
 * own text turns transparent (its boxes and pictures stay, and ride the same camera). From then on
 * the canvas can fly the words past at different depths and draw the giant letter crisply.
 */

const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
const easeOut = (p: number) => 1 - Math.pow(1 - p, 3);
const easeInOut = (p: number) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);
const easeOutBack = (p: number) => {
  const c1 = 0.9;
  return 1 + (c1 + 1) * Math.pow(p - 1, 3) + c1 * Math.pow(p - 1, 2);
};

export const prefersReducedMotion = () =>
  typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/* ---------- fonts and letters ---------- */

let measure: CanvasRenderingContext2D | null = null;
const ascents = new Map<string, number>();
/** Distance from the top of a line box to its baseline, as the browser lays the text out. */
const ascentOf = (font: string, size: number) => {
  let a = ascents.get(font);
  if (a == null) {
    measure = measure || document.createElement("canvas").getContext("2d");
    if (!measure) return size * 0.93;
    measure.font = font;
    const m = measure.measureText("Hg");
    a = m.fontBoundingBoxAscent ?? size * 0.93;
    ascents.set(font, a);
  }
  return a;
};

interface Counter {
  cx: number;
  cy: number;
  r: number;
}
const counters = new Map<string, Counter | null>();
/**
 * The hole in a letter: its centre and the largest circle that fits in it, in ems from the
 * letter's origin on the baseline. Found by drawing the letter and filling in from outside:
 * whatever empty space is left inside is the hole.
 */
export const counterOf = (ch: string, weight: string, family: string): Counter | null => {
  const key = `${ch}|${weight}|${family}`;
  if (counters.has(key)) return counters.get(key) ?? null;
  const F = 200, W = 380, H = 380, ox = 90, oy = 290;
  const cv = document.createElement("canvas");
  cv.width = W;
  cv.height = H;
  const c = cv.getContext("2d", { willReadFrequently: true });
  if (!c) return null;
  c.font = `${weight} ${F}px ${family}`;
  c.textBaseline = "alphabetic";
  c.fillStyle = "#000";
  c.fillText(ch, ox, oy);
  const d = c.getImageData(0, 0, W, H).data;
  const n = W * H;
  const ink = new Uint8Array(n);
  const seen = new Uint8Array(n);
  const q = new Int32Array(n);
  for (let i = 0; i < n; i++) ink[i] = d[i * 4 + 3] > 110 ? 1 : 0;
  const flood = (start: number) => {
    let sx = 0, sy = 0, cnt = 0, qh = 0, qt = 0;
    q[qt++] = start;
    seen[start] = 1;
    while (qh < qt) {
      const p = q[qh++], x = p % W, y = (p / W) | 0;
      sx += x;
      sy += y;
      cnt++;
      if (x > 0 && !seen[p - 1] && !ink[p - 1]) { seen[p - 1] = 1; q[qt++] = p - 1; }
      if (x < W - 1 && !seen[p + 1] && !ink[p + 1]) { seen[p + 1] = 1; q[qt++] = p + 1; }
      if (y > 0 && !seen[p - W] && !ink[p - W]) { seen[p - W] = 1; q[qt++] = p - W; }
      if (y < H - 1 && !seen[p + W] && !ink[p + W]) { seen[p + W] = 1; q[qt++] = p + W; }
    }
    return { cnt, x: sx / cnt, y: sy / cnt };
  };
  flood(0);
  let best: { cnt: number; x: number; y: number } | null = null;
  for (let i = 0; i < n; i++) {
    if (!seen[i] && !ink[i]) {
      const comp = flood(i);
      if (!best || comp.cnt > best.cnt) best = comp;
    }
  }
  let result: Counter | null = null;
  if (best && best.cnt >= 80) {
    let r2 = Infinity;
    const bx = Math.round(best.x), by = Math.round(best.y);
    for (let y = Math.max(0, by - 110); y < Math.min(H, by + 110); y++)
      for (let x = Math.max(0, bx - 110); x < Math.min(W, bx + 110); x++)
        if (ink[y * W + x]) {
          const dx = x - best.x, dy = y - best.y, dd = dx * dx + dy * dy;
          if (dd < r2) r2 = dd;
        }
    result = { cx: (best.x - ox) / F, cy: (best.y - oy) / F, r: Math.sqrt(r2) / F };
  }
  counters.set(key, result);
  return result;
};

/** Works out the common letter holes ahead of time, so a tap starts the dive at once. */
export const warmLetters = (el: Element) => {
  const cs = getComputedStyle(el);
  const run = () => "oadebpqg".split("").forEach((ch) => counterOf(ch, "700", cs.fontFamily));
  const idle = (window as unknown as { requestIdleCallback?: (f: () => void) => void }).requestIdleCallback;
  if (idle) idle(run);
  else setTimeout(run, 300);
};

const fontOf = (cs: CSSStyleDeclaration) => `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;

interface Aim {
  x: number;
  y: number;
  r: number;
}
/** Where the camera aims: the hole of the best letter in the tapped word, in `box`'s pixels. */
const locate = (btn: HTMLElement, box: Element): Aim => {
  const tn = Array.from(btn.childNodes).find((nd) => nd.nodeType === Node.TEXT_NODE && /\S/.test(nd.textContent || ""));
  const sb = box.getBoundingClientRect();
  const cs = getComputedStyle(btn);
  const fs = parseFloat(cs.fontSize);
  const range = document.createRange();
  if (!tn) {
    const r = btn.getBoundingClientRect();
    return { x: r.left + r.width / 2 - sb.left, y: r.top + r.height / 2 - sb.top, r: fs * 0.16 };
  }
  const label = tn.textContent || "";
  let pick = -1;
  let info: Counter | null = null;
  for (const ch of "oadebpqg") {
    const at = label.indexOf(ch);
    if (at >= 0 && (info = counterOf(ch, cs.fontWeight, cs.fontFamily))) {
      pick = at;
      break;
    }
  }
  if (pick < 0 || !info) {
    range.selectNodeContents(tn);
    const r = range.getClientRects()[0] || btn.getBoundingClientRect();
    return { x: r.left + r.width / 2 - sb.left, y: r.top + r.height / 2 - sb.top, r: fs * 0.16 };
  }
  range.setStart(tn, pick);
  range.setEnd(tn, pick + 1);
  const r = range.getClientRects()[0];
  const base = r.top + ascentOf(fontOf(cs), fs);
  return { x: r.left + info.cx * fs - sb.left, y: base + info.cy * fs - sb.top, r: Math.max(1.2, info.r * fs) };
};

interface Word {
  t: string;
  x: number;
  y: number;
  top: number;
  w: number;
  h: number;
  size: number;
  font: (size: number) => string;
  spacing: string;
  color: string;
  dive: boolean;
  k: number;
  px: number | null;
  py: number;
}

/** Every word in `root` as it is drawn right now, in `box`'s pixels. Words in boxes stay with their
 *  boxes; the rest get a depth, so they fan out as the camera speeds up. */
const captureWords = (root: Element, box: Element, diveBtn: Element | null): Word[] => {
  const sb = box.getBoundingClientRect();
  const out: Word[] = [];
  const range = document.createRange();
  const styles = new Map<Element, { size: number; font: (s: number) => string; spacing: string; color: string; boxed: boolean; dive: boolean; upper: boolean; asc: number }>();
  let seed = 11;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: (nd) => {
      const pe = nd.parentElement;
      return !pe || pe.closest("svg") || !/\S/.test(nd.textContent || "")
        ? NodeFilter.FILTER_REJECT
        : NodeFilter.FILTER_ACCEPT;
    },
  });
  for (let nd = walker.nextNode(); nd; nd = walker.nextNode()) {
    const pe = nd.parentElement as Element;
    let st = styles.get(pe);
    if (!st) {
      const cs = getComputedStyle(pe);
      const size = parseFloat(cs.fontSize);
      const weight = cs.fontWeight, family = cs.fontFamily, style = cs.fontStyle === "italic" ? "italic " : "";
      st = {
        size,
        font: (s: number) => `${style}${weight} ${s.toFixed(2)}px ${family}`,
        spacing: cs.letterSpacing,
        color: cs.color,
        boxed: !!pe.closest(".dd-boxed, .dd-up, .dd-expand, .dd-fig, .dd-answer, table, pre, code"),
        dive: !!diveBtn && pe.closest(".dd-term") === diveBtn,
        upper: cs.textTransform === "uppercase",
        asc: ascentOf(fontOf(cs), size),
      };
      styles.set(pe, st);
    }
    const text = nd.textContent || "";
    const re = /\S+/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(text))) {
      range.setStart(nd, m.index);
      range.setEnd(nd, m.index + m[0].length);
      const rs = range.getClientRects();
      if (!rs.length) continue;
      const r = rs[0];
      if (r.bottom < sb.top - 40 || r.top > sb.bottom + 40 || r.right < sb.left - 40 || r.left > sb.right + 40) continue;
      out.push({
        t: st.upper ? m[0].toUpperCase() : m[0],
        x: r.left - sb.left,
        y: r.top - sb.top + st.asc,
        top: r.top - sb.top,
        w: r.width,
        h: r.height,
        size: st.size,
        font: st.font,
        spacing: st.spacing,
        color: st.color,
        dive: st.dive,
        k: st.boxed || st.dive ? 1 : 0.8 + rnd() * 0.75,
        px: null,
        py: 0,
      });
    }
  }
  return out;
};

const diveBox = (words: Word[]) => {
  let b: { l: number; r: number; t: number; b: number } | null = null;
  for (const w of words) {
    if (!w.dive) continue;
    if (!b) b = { l: w.x, r: w.x + w.w, t: w.top, b: w.top + w.h };
    else {
      b.l = Math.min(b.l, w.x);
      b.r = Math.max(b.r, w.x + w.w);
      b.t = Math.min(b.t, w.top);
      b.b = Math.max(b.b, w.top + w.h);
    }
  }
  return b && { x: b.l - 5, y: b.t - 1, w: b.r - b.l + 10, h: b.b - b.t + 2 };
};

interface Surface {
  el: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  w: number;
  h: number;
}
const makeCanvas = (box: HTMLElement, z: number): Surface => {
  const el = document.createElement("canvas");
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = box.clientWidth, h = box.clientHeight;
  el.className = "dd-canvas";
  el.style.zIndex = String(z);
  el.width = Math.round(w * dpr);
  el.height = Math.round(h * dpr);
  const ctx = el.getContext("2d") as CanvasRenderingContext2D;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  box.appendChild(el);
  return { el, ctx, w, h };
};

const themeColors = (el: Element) => {
  const cs = getComputedStyle(el);
  const v = (n: string) => cs.getPropertyValue(n).trim();
  return { bg: v("--dd-bg") || v("--canvas"), line: v("--edge"), muted: v("--muted"), soft: v("--accent-100"), accent: v("--accent") };
};
type Colors = ReturnType<typeof themeColors>;

interface P2 {
  x: number;
  y: number;
}

/** The page being left, with a hole where the letter is. Inside the hole: the next page. */
const paintPortal = (pc: Surface, col: Colors, P: P2, R: number, alpha: number, rings: number) => {
  const c = pc.ctx;
  c.clearRect(0, 0, pc.w, pc.h);
  if (alpha <= 0.001) return;
  c.globalAlpha = alpha;
  c.fillStyle = col.bg;
  c.beginPath();
  c.rect(0, 0, pc.w, pc.h);
  if (R > 0.5) {
    c.moveTo(P.x + R, P.y);
    c.arc(P.x, P.y, R, 0, Math.PI * 2, true);
  }
  c.fill("evenodd");
  if (rings > 0.01 && R > 6) {
    c.strokeStyle = col.line;
    c.lineWidth = 1.25;
    for (let i = 1; i <= 5; i++) {
      const rr = R * Math.pow(0.76, i);
      if (rr < 3) break;
      c.globalAlpha = alpha * rings * (1 - i / 6);
      c.beginPath();
      c.arc(P.x, P.y, rr, 0, Math.PI * 2);
      c.stroke();
    }
  }
  c.globalAlpha = 1;
};

interface WordsCfg {
  hl: number;
  hlBox: { x: number; y: number; w: number; h: number } | null;
  lines: number;
  phase: number;
  reach: number;
  diveAlpha: number;
  streaks: boolean;
}
const wordAlpha = (si: number) => (si < 1.05 ? 1 : clamp01(1 - Math.log(si) / Math.log(10)));

/** The words, the streaks behind them and the rush of speed lines. */
const paintWords = (wc: Surface, col: Colors, words: Word[], o: P2, P: P2, s: number, cfg: WordsCfg) => {
  const c = wc.ctx, W = wc.w, H = wc.h;
  c.clearRect(0, 0, W, H);
  if (cfg.hl > 0.01 && cfg.hlBox) {
    const b = cfg.hlBox, hx = P.x + (b.x - o.x) * s, hy = P.y + (b.y - o.y) * s;
    c.globalAlpha = cfg.hl;
    c.fillStyle = col.soft;
    c.beginPath();
    if (c.roundRect) c.roundRect(hx, hy, b.w * s, b.h * s, 6 * s);
    else c.rect(hx, hy, b.w * s, b.h * s);
    c.fill();
  }
  if (cfg.lines > 0.01) {
    c.strokeStyle = col.muted;
    c.lineCap = "round";
    for (let i = 0; i < 46; i++) {
      const ang = i * 2.399963 + 0.3, d = (cfg.phase * (0.75 + (i % 7) * 0.1) + i * 0.137) % 1;
      const r0 = 26 + d * d * cfg.reach, len = (10 + d * 240) * cfg.lines;
      c.globalAlpha = 0.3 * cfg.lines * (1 - d * 0.55);
      c.lineWidth = 0.8 + d * 1.8;
      const ca = Math.cos(ang), sa = Math.sin(ang);
      c.beginPath();
      c.moveTo(P.x + ca * r0, P.y + sa * r0);
      c.lineTo(P.x + ca * (r0 + len), P.y + sa * (r0 + len));
      c.stroke();
    }
  }
  c.textBaseline = "alphabetic";
  // The page holds together at first; the words fan out to different depths once the camera is fast.
  const spread = clamp01((s - 1.5) / 4);
  const ctxAny = c as CanvasRenderingContext2D & { letterSpacing?: string };
  for (const w of words) {
    const si = Math.pow(s, 1 + (w.k - 1) * spread);
    const x = P.x + (w.x - o.x) * si, y = P.y + (w.y - o.y) * si, size = w.size * si;
    const a = w.dive ? cfg.diveAlpha : wordAlpha(si);
    if (a <= 0.01 || (!w.dive && (size > 760 || x > W + 80 || x + w.w * si < -80 || y - size > H + 80 || y + size * 0.3 < -80))) {
      w.px = null;
      continue;
    }
    const cx = x + (w.w * si) / 2, cy = y - size * 0.33;
    if (cfg.streaks && w.px != null && !w.dive) {
      const dx = cx - w.px, dy = cy - w.py;
      if (dx * dx + dy * dy > 9) {
        c.globalAlpha = a * 0.24;
        c.strokeStyle = w.color;
        c.lineWidth = Math.max(1, size * 0.08);
        c.lineCap = "round";
        c.beginPath();
        c.moveTo(w.px - dx * 0.6, w.py - dy * 0.6);
        c.lineTo(cx, cy);
        c.stroke();
      }
    }
    c.globalAlpha = a;
    c.fillStyle = w.color;
    c.font = w.font(size);
    if (ctxAny.letterSpacing !== undefined && w.spacing && w.spacing !== "normal") {
      ctxAny.letterSpacing = `${(parseFloat(w.spacing) * si).toFixed(2)}px`;
    } else if (ctxAny.letterSpacing !== undefined) ctxAny.letterSpacing = "0px";
    c.fillText(w.t, x, y);
    w.px = cx;
    w.py = cy;
  }
  c.globalAlpha = 1;
};

/** The new page's title arrives letter by letter, out of focus to sharp. */
export const assembleTitle = (t: HTMLElement | null) => {
  if (!t || t.dataset.built) return;
  t.dataset.built = "1";
  t.style.opacity = "";
  if (prefersReducedMotion()) return;
  const text = t.textContent || "";
  t.setAttribute("aria-label", text);
  t.textContent = "";
  const spans = text.split("").map((ch) => {
    const s = document.createElement("span");
    s.className = "dd-letter";
    s.setAttribute("aria-hidden", "true");
    s.textContent = ch;
    t.appendChild(s);
    return s;
  });
  let last: Animation | null = null;
  spans.forEach((s, i) => {
    last = s.animate(
      [
        { opacity: 0, transform: "translateY(.5em) scale(1.3)", filter: "blur(10px)" },
        { opacity: 1, transform: "none", filter: "blur(0px)" },
      ],
      { duration: 640, delay: i * 26, easing: "cubic-bezier(.2,.85,.2,1)", fill: "backwards" },
    );
  });
  (last as Animation | null)?.finished
    .then(() => {
      t.textContent = text;
      t.removeAttribute("aria-label");
    })
    .catch(() => undefined);
};

const jolt = (el: HTMLElement) => {
  if (prefersReducedMotion()) return;
  el.animate(
    [
      { transform: "translate(0,0)" },
      { transform: "translate(4px,-3px)" },
      { transform: "translate(-3px,3px)" },
      { transform: "translate(2px,1px)" },
      { transform: "translate(-1px,-1px)" },
      { transform: "translate(0,0)" },
    ],
    { duration: 260, easing: "cubic-bezier(.3,.7,.4,1)" },
  );
};

/** A ring that spreads from the word you came back to. */
export const ping = (box: HTMLElement, btn: HTMLElement) => {
  if (prefersReducedMotion()) return;
  const r = btn.getBoundingClientRect(), b = box.getBoundingClientRect();
  const ring = document.createElement("div");
  ring.className = "dd-ping";
  ring.style.left = `${r.left + r.width / 2 - b.left - 22}px`;
  ring.style.top = `${r.top + r.height / 2 - b.top - 22}px`;
  box.appendChild(ring);
  ring
    .animate([{ transform: "scale(.3)", opacity: 0.9 }, { transform: "scale(2.4)", opacity: 0 }], { duration: 620, easing: "cubic-bezier(.2,.7,.3,1)" })
    .finished.then(() => ring.remove())
    .catch(() => ring.remove());
};

const setTransform = (el: HTMLElement, tx: number, ty: number, s: number) => {
  el.style.transform = `translate(${tx.toFixed(2)}px,${ty.toFixed(2)}px) scale(${s.toFixed(4)})`;
};

export interface DiveShot {
  /** The overlay's stage: the shot is drawn here. */
  stage: HTMLElement;
  /** What is being left: a page in the stage, or the reader itself (underneath the overlay). */
  from: HTMLElement;
  /** The element that holds the words of what is being left (the Easy Read page, or `from`). */
  words: HTMLElement;
  /** True when `from` is the reader under the overlay. */
  fromReader: boolean;
  button: HTMLElement;
  /** The new page, already in the stage and hidden. */
  to: HTMLElement;
  /** Called the moment the camera passes through the letter. */
  onThrough?: () => void;
}

/** Into the word. Resolves when the new page has landed. */
export const playDive = (shot: DiveShot): Promise<void> => {
  const { stage, from, words: wordsRoot, fromReader, button, to } = shot;
  const aim = locate(button, stage);
  const aimFrom = fromReader ? locate(button, from) : aim;
  const words = captureWords(wordsRoot, stage, button);
  const hlBox = diveBox(words);
  const W = stage.clientWidth, H = stage.clientHeight;
  const C2 = { x: W / 2, y: H * 0.45 };
  const half = Math.hypot(W, H) / 2 + 24;
  const Send = Math.max(30, (half * 1.18) / aim.r);
  const lnS0 = Math.log(0.962), lnS1 = Math.log(Send);
  const col = themeColors(stage);

  to.style.zIndex = "1";
  to.style.visibility = "hidden";
  to.style.transformOrigin = `${C2.x}px ${C2.y}px`;
  const title = to.querySelector<HTMLElement>(".dd-title");
  if (title) title.style.opacity = "0";
  const portal = makeCanvas(stage, 2);
  const wc = makeCanvas(stage, 4);
  if (!fromReader) from.style.zIndex = "3";
  from.style.transformOrigin = `${aimFrom.x}px ${aimFrom.y}px`;
  from.style.willChange = "transform, opacity, filter";
  wordsRoot.classList.add("dd-handoff");

  const tA = 260, tZ = 1050, tS = 600, T = tA + tZ + tS;
  const t0 = performance.now();
  let tVis: number | null = null;
  let through = false;
  let tThrough = 0;

  return new Promise((done) => {
    const frame = (now: number) => {
      const t = now - t0;
      let s: number, pan: number, z = 0;
      if (t < tA) {
        const a = easeOut(t / tA);
        s = 1 - 0.038 * a;
        pan = 0.08 * a;
      } else {
        z = clamp01((t - tA) / tZ);
        s = Math.exp(lnS0 + (lnS1 - lnS0) * Math.pow(z, 2.6));
        pan = 0.08 + 0.92 * easeInOut(clamp01(z / 0.6));
      }
      const P = { x: aim.x + (C2.x - aim.x) * pan, y: aim.y + (C2.y - aim.y) * pan };
      const R = aim.r * s;
      // What you're leaving rides the same camera, blurring as it rushes past.
      const fade = clamp01((s - 1.25) / 1.7);
      if (fade < 1) {
        setTransform(from, P.x - aim.x, P.y - aim.y, s);
        from.style.opacity = String(1 - fade);
        from.style.filter = s > 1.15 ? `blur(${Math.min(6, (s - 1.15) * 2.6).toFixed(2)}px)` : "none";
      } else from.style.visibility = "hidden";
      if (!through && R >= half) {
        through = true;
        tThrough = t;
        jolt(stage);
        shot.onThrough?.();
      }
      // Over the reader, the page around the hole fades in as the reader fades out.
      paintPortal(portal, col, P, s > 1.06 ? R : 0, through ? 0 : fromReader ? fade : 1, clamp01(1 - (R - 50) / 170) * clamp01((s - 1.6) / 2.5));
      if (tVis == null && R > 6) tVis = t;
      if (tVis != null) {
        const np = clamp01((t - tVis) / (T - tVis)), n = 0.34 + 0.66 * easeOutBack(np);
        to.style.visibility = "visible";
        setTransform(to, P.x - C2.x, P.y - C2.y, n);
        to.style.filter = np < 1 ? `blur(${(8 * (1 - easeOut(np))).toFixed(2)}px)` : "none";
        // Only ever seen through the hole until the camera is through.
        to.style.clipPath = through ? "none" : `circle(${(R / n).toFixed(1)}px at ${C2.x}px ${C2.y}px)`;
      }
      paintWords(wc, col, words, aim, P, s, {
        hl: (t < tA ? easeOut(t / tA) : 1) * (1 - clamp01((s - 1.25) / 0.9)),
        hlBox,
        lines: through ? Math.max(0, 1 - (t - tThrough) / 280) * 0.95 : clamp01((z - 0.28) / 0.4),
        phase: z * 2.8 + (through ? (t - tThrough) / 900 : 0),
        reach: half,
        diveAlpha: through ? Math.max(0, 1 - (t - tThrough) / 140) : 1,
        streaks: z > 0.12,
      });
      if (t < T) {
        requestAnimationFrame(frame);
        return;
      }
      portal.el.remove();
      wc.el.remove();
      // The reader goes back to how it was, underneath the overlay.
      from.style.transform = "";
      from.style.opacity = "";
      from.style.filter = "";
      from.style.visibility = fromReader ? "" : "hidden";
      from.style.willChange = "";
      from.style.transformOrigin = "";
      wordsRoot.classList.remove("dd-handoff");
      to.style.transform = "";
      to.style.filter = "";
      to.style.clipPath = "";
      to.style.transformOrigin = "";
      to.style.zIndex = "";
      to.style.visibility = "";
      assembleTitle(title);
      done();
    };
    requestAnimationFrame(frame);
  });
};

export interface RiseShot {
  stage: HTMLElement;
  /** The page being left (in the stage). */
  from: HTMLElement;
  /** Where you land: a page in the stage, or the reader under the overlay. */
  to: HTMLElement;
  /** The element that holds the words where you land. */
  words: HTMLElement;
  toReader: boolean;
  /** The word you came out of, where you land. */
  button: HTMLElement;
}

/** Back out of the word. Resolves when the page you land on is back to normal. */
export const playRise = (shot: RiseShot): Promise<void> => {
  const { stage, from, to, words: wordsRoot, toReader, button } = shot;
  const aim = locate(button, stage);
  const aimTo = toReader ? locate(button, to) : aim;
  const words = captureWords(wordsRoot, stage, button);
  const W = stage.clientWidth, H = stage.clientHeight;
  const C2 = { x: W / 2, y: H * 0.45 };
  const half = Math.hypot(W, H) / 2 + 24;
  const Send = Math.max(30, (half * 1.18) / aim.r), lnS1 = Math.log(Send);
  const col = themeColors(stage);

  if (!toReader) to.style.zIndex = "3";
  to.style.transformOrigin = `${aimTo.x}px ${aimTo.y}px`;
  to.style.willChange = "transform, opacity, filter";
  to.style.visibility = "hidden";
  wordsRoot.classList.add("dd-handoff");
  from.style.zIndex = "1";
  from.style.transformOrigin = `${C2.x}px ${C2.y}px`;
  const portal = makeCanvas(stage, 2);
  const wc = makeCanvas(stage, 4);
  const tA = 170, tZ = 980, tS = 240, T = tA + tZ + tS;
  const t0 = performance.now();

  return new Promise((done) => {
    const frame = (now: number) => {
      const t = now - t0;
      let s = Send, pan = 0, z = 0;
      if (t < tA) from.style.transform = `scale(${(1 + 0.025 * easeOut(t / tA)).toFixed(4)})`;
      else {
        z = clamp01((t - tA) / tZ);
        s = Math.exp(lnS1 * Math.pow(1 - z, 2.4));
        pan = easeInOut(clamp01((z - 0.3) / 0.7));
      }
      const P = { x: C2.x + (aim.x - C2.x) * pan, y: C2.y + (aim.y - C2.y) * pan };
      const R = aim.r * s, q = clamp01(R / half);
      if (t >= tA) {
        // The page you're on shrinks away into the hole as the letter closes around it.
        const n = 0.28 + 0.745 * q;
        setTransform(from, P.x - C2.x, P.y - C2.y, n);
        from.style.filter = `blur(${(8 * (1 - q)).toFixed(2)}px)`;
        from.style.opacity = String(clamp01((R - 4) / 36));
        from.style.clipPath = R < half ? `circle(${(R / n).toFixed(1)}px at ${C2.x}px ${C2.y}px)` : "none";
      }
      const fade = clamp01((s - 1.25) / 1.7);
      if (fade < 1) {
        to.style.visibility = "visible";
        setTransform(to, P.x - aim.x, P.y - aim.y, s);
        to.style.opacity = String(1 - fade);
        to.style.filter = s > 1.15 ? `blur(${Math.min(6, (s - 1.15) * 2.6).toFixed(2)}px)` : "none";
      }
      paintPortal(portal, col, P, s > 1.06 ? R : 0, R < half * 1.02 ? (toReader ? fade : 1) : 0, clamp01(1 - (R - 50) / 170) * clamp01((s - 1.6) / 2.5));
      paintWords(wc, col, words, aim, P, s, {
        hl: 0,
        hlBox: null,
        lines: (t < tA ? t / tA : clamp01(1 - z * 1.5)) * 0.85,
        phase: (1 - z) * 2.8,
        reach: half,
        diveAlpha: R < half * 1.02 ? 1 : 0,
        streaks: z > 0.05 && z < 0.97,
      });
      if (t < T) {
        requestAnimationFrame(frame);
        return;
      }
      portal.el.remove();
      wc.el.remove();
      wordsRoot.classList.remove("dd-handoff");
      for (const el of [to, from]) {
        el.style.transform = "";
        el.style.filter = "";
        el.style.opacity = "";
        el.style.zIndex = "";
        el.style.transformOrigin = "";
        el.style.willChange = "";
        el.style.clipPath = "";
      }
      to.style.visibility = "";
      from.style.visibility = "hidden";
      done();
    };
    requestAnimationFrame(frame);
  });
};
