import DOMPurify from "dompurify";

/**
 * Deep Dive's full explanation: turns the model's text (simple markdown plus figure blocks) into
 * HTML, and can do it again and again while the text is still arriving.
 *
 *   ## Heading            paragraphs, "- " bullets, "1. " steps, **bold**, [[idea]] to dive into
 *   :::graph  {json}  :::      drawn here, exactly, from the maths in the json
 *   :::drawing <svg> :::       the model's own drawing, cleaned before it is shown
 */

export const ideaKey = (value: string) =>
  value
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .slice(0, 60);

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/* ---------- formulas: a small, safe reader for things like 2*x^2 - 3x + sin(x) ---------- */

type Fn = (x: number) => number;
const FUNCS: Record<string, (v: number) => number> = {
  sqrt: Math.sqrt, sin: Math.sin, cos: Math.cos, tan: Math.tan, exp: Math.exp,
  ln: Math.log, log: Math.log10, abs: Math.abs, asin: Math.asin, acos: Math.acos, atan: Math.atan,
};
const CONSTS: Record<string, number> = { pi: Math.PI, e: Math.E };

/** Reads a formula in x. Returns null if it cannot be read; never runs any code. */
export const compileFormula = (src: string): Fn | null => {
  const tokens = String(src)
    .replace(/[−–]/g, "-")
    .replace(/[×·]/g, "*")
    .replace(/²/g, "^2")
    .replace(/³/g, "^3")
    .replace(/π/g, "pi")
    .match(/\d*\.?\d+(?:e[+-]?\d+)?|[a-z]+|[-+*/^()]|\S/gi);
  if (!tokens) return null;
  let i = 0;
  const peek = () => tokens[i];
  const take = () => tokens[i++];
  type Node = (x: number) => number;
  const startsPrimary = (t?: string) => !!t && (/^[\d.]/.test(t) || /^[a-z]/i.test(t) || t === "(");
  const primary = (): Node => {
    const t = take();
    if (t === undefined) throw new Error("end");
    if (/^[\d.]/.test(t)) {
      const v = parseFloat(t);
      return () => v;
    }
    if (t === "(") {
      const e = expr();
      if (take() !== ")") throw new Error(")");
      return e;
    }
    const name = t.toLowerCase();
    if (name === "x") return (x) => x;
    if (name in CONSTS) {
      const v = CONSTS[name];
      return () => v;
    }
    if (name in FUNCS) {
      const f = FUNCS[name];
      if (peek() !== "(") throw new Error("(");
      const arg = primary();
      return (x) => f(arg(x));
    }
    throw new Error(`unknown ${t}`);
  };
  const power = (): Node => {
    const base = primary();
    if (peek() === "^") {
      take();
      const ex = unary();
      return (x) => Math.pow(base(x), ex(x));
    }
    return base;
  };
  const unary = (): Node => {
    if (peek() === "-") {
      take();
      const v = unary();
      return (x) => -v(x);
    }
    if (peek() === "+") {
      take();
      return unary();
    }
    return power();
  };
  const term = (): Node => {
    let left = unary();
    for (;;) {
      const t = peek();
      if (t === "*" || t === "/") {
        take();
        const right = unary(), l = left;
        left = t === "*" ? (x) => l(x) * right(x) : (x) => l(x) / right(x);
      } else if (startsPrimary(t)) {
        const right = power(), l = left; // 2x, 3(x + 1)
        left = (x) => l(x) * right(x);
      } else return left;
    }
  };
  const expr = (): Node => {
    let left = term();
    while (peek() === "+" || peek() === "-") {
      const op = take(), right = term(), l = left;
      left = op === "+" ? (x) => l(x) + right(x) : (x) => l(x) - right(x);
    }
    return left;
  };
  try {
    const f = expr();
    if (i !== tokens.length) return null;
    return (x) => {
      const v = f(x);
      return Number.isFinite(v) ? v : NaN;
    };
  } catch {
    return null;
  }
};

/* ---------- graphs and number lines: drawn here from the maths, so they are always exact ---------- */

const COLOURS: Record<string, string> = { violet: "a", teal: "t", amber: "m", green: "g", red: "r", grey: "k", gray: "k" };
const ORDER = ["a", "t", "m", "g", "r"];
type XY = [number, number];
interface Styled {
  label?: string;
  color?: string;
  dashed?: boolean;
}
export interface GraphSpec {
  title?: string;
  x?: XY;
  y?: XY;
  curves?: (Styled & { fn: string })[];
  /** The tangent to a curve at x = at: worked out here, never by hand. */
  tangents?: (Styled & { fn: string; at: number })[];
  /** The straight line through a curve at x = from and x = to. */
  secants?: (Styled & { fn: string; from: number; to: number })[];
  /** Shaded between a curve and the x-axis. */
  areas?: (Styled & { fn: string; from: number; to: number })[];
  /** A run-and-rise step: on a curve (fn, from x, to x) or between two points. */
  rise_run?: { fn?: string; from: number | XY; to: number | XY }[];
  segments?: (Styled & { from: XY; to: XY })[];
  arrows?: (Styled & { from: XY; to: XY })[];
  vlines?: (Styled & { x: number })[];
  hlines?: (Styled & { y: number })[];
  /** A point at given coordinates, or on a curve at a given x. */
  points?: (Styled & { at?: XY; on?: string; x?: number })[];
  labels?: { at: XY; text: string; color?: string }[];
  caption?: string;
}

const niceStep = (span: number, target = 8) => {
  const raw = span / target, mag = Math.pow(10, Math.floor(Math.log10(raw))), f = raw / mag;
  return (f < 1.5 ? 1 : f < 3.5 ? 2 : f < 7.5 ? 5 : 10) * mag;
};
const fmt = (v: number) => (Math.abs(v) < 1e-9 ? "0" : String(+v.toFixed(3)).replace("-", "−"));
const num = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const isXY = (p: unknown): p is XY => Array.isArray(p) && p.length === 2 && num(p[0]) && num(p[1]);
const colour = (name: string | undefined, fallback: string) => COLOURS[name || ""] || fallback;
const slopeAt = (f: Fn, a: number) => {
  const h = 1e-4;
  return (f(a + h) - f(a - h)) / (2 * h);
};

/** Draws a graph exactly from its maths, in the app's colours. */
export const renderGraph = (spec: GraphSpec): string | null => {
  const xr = isXY(spec.x) && spec.x[1] > spec.x[0] ? spec.x : null;
  const yr = isXY(spec.y) && spec.y[1] > spec.y[0] ? spec.y : null;
  if (!xr || !yr) return null;
  const W = 540, H = 340, L = 46, R = 18, T = 16, B = 34;
  const sx = (x: number) => L + ((x - xr[0]) / (xr[1] - xr[0])) * (W - L - R);
  const sy = (y: number) => H - B - ((y - yr[0]) / (yr[1] - yr[0])) * (H - T - B);
  const P = (x: number, y: number) => `${sx(x).toFixed(1)} ${sy(y).toFixed(1)}`;
  const inside = (x: number, y: number) => x >= xr[0] && x <= xr[1] && y >= yr[0] && y <= yr[1];
  const clip = `ddclip${Math.random().toString(36).slice(2, 8)}`;
  const legend: { c: string; label: string; dashed?: boolean }[] = [];
  const marks: string[] = []; // points and labels, drawn last so lines never cover them
  let s = `<svg class="dd-graph" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(spec.title || "Graph")}"><defs><clipPath id="${clip}"><rect x="${L}" y="${T}" width="${W - L - R}" height="${H - T - B}"/></clipPath></defs>`;
  const xs = niceStep(xr[1] - xr[0]), ys = niceStep(yr[1] - yr[0]);
  for (let v = Math.ceil(xr[0] / xs) * xs; v <= xr[1] + 1e-9; v += xs) {
    s += `<line class="g-grid${Math.abs(v) < 1e-9 ? " g-axis" : ""}" x1="${sx(v)}" y1="${T}" x2="${sx(v)}" y2="${H - B}"/>`;
    s += `<text class="g-tick" x="${sx(v)}" y="${H - B + 18}" text-anchor="middle">${fmt(v)}</text>`;
  }
  for (let v = Math.ceil(yr[0] / ys) * ys; v <= yr[1] + 1e-9; v += ys) {
    s += `<line class="g-grid${Math.abs(v) < 1e-9 ? " g-axis" : ""}" x1="${L}" y1="${sy(v)}" x2="${W - R}" y2="${sy(v)}"/>`;
    s += `<text class="g-tick" x="${L - 8}" y="${sy(v) + 4}" text-anchor="end">${fmt(v)}</text>`;
  }
  const label = (x: number, y: number, text: string, c = "k", anchor: "start" | "middle" | "end" = "start") =>
    marks.push(`<text class="g-label t-${c}" x="${x.toFixed(1)}" y="${y.toFixed(1)}" text-anchor="${anchor}">${esc(text.slice(0, 30))}</text>`);
  const dot = (x: number, y: number, c: string, text?: string) => {
    if (!inside(x, y)) return;
    const px = sx(x), py = sy(y);
    marks.push(`<circle class="g-point c-${c}" cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="5"/>`);
    if (text) {
      const left = px > W - 150, below = py < T + 26;
      label(left ? px - 9 : px + 9, below ? py + 20 : py - 10, text, "k", left ? "end" : "start");
    }
  };
  /** A whole straight line across the graph: y = y0 + m (x − x0). */
  const fullLine = (x0: number, y0: number, m: number, c: string, dashed?: boolean) =>
    `<path class="g-curve c-${c}${dashed ? " g-dashed" : ""}" d="M${P(xr[0], y0 + m * (xr[0] - x0))} L${P(xr[1], y0 + m * (xr[1] - x0))}"/>`;
  const curvePath = (f: Fn, a = xr[0], b = xr[1]) => {
    let d = "", pen = false;
    const n = 320;
    for (let k = 0; k <= n; k++) {
      const x = a + ((b - a) * k) / n, y = f(x);
      if (!Number.isFinite(y) || y > yr[1] + (yr[1] - yr[0]) * 3 || y < yr[0] - (yr[1] - yr[0]) * 3) {
        pen = false;
        continue;
      }
      d += `${pen ? "L" : "M"}${P(x, y)}`;
      pen = true;
    }
    return d;
  };
  s += `<g clip-path="url(#${clip})">`;
  let auto = 0;
  const nextColour = () => ORDER[auto++ % ORDER.length];

  (spec.areas || []).slice(0, 3).forEach((a) => {
    const f = compileFormula(a.fn);
    if (!f || !num(a.from) || !num(a.to)) return;
    const c = colour(a.color, "a"), base = Math.min(Math.max(0, yr[0]), yr[1]);
    let d = `M${P(a.from, base)}`;
    for (let k = 0; k <= 160; k++) {
      const x = a.from + ((a.to - a.from) * k) / 160, y = f(x);
      if (Number.isFinite(y)) d += ` L${P(x, y)}`;
    }
    s += `<path class="g-area c-${c}" d="${d} L${P(a.to, base)} Z"/>`;
    if (a.label) legend.push({ c, label: a.label });
  });
  (spec.vlines || []).slice(0, 4).forEach((v) => {
    if (!num(v.x)) return;
    const c = colour(v.color, "k");
    s += `<line class="g-seg c-${c}${v.dashed !== false ? " g-dashed" : ""}" x1="${sx(v.x)}" y1="${T}" x2="${sx(v.x)}" y2="${H - B}"/>`;
    if (v.label) label(sx(v.x) + 6, T + 14, v.label, c);
  });
  (spec.hlines || []).slice(0, 4).forEach((v) => {
    if (!num(v.y)) return;
    const c = colour(v.color, "k");
    s += `<line class="g-seg c-${c}${v.dashed !== false ? " g-dashed" : ""}" x1="${L}" y1="${sy(v.y)}" x2="${W - R}" y2="${sy(v.y)}"/>`;
    if (v.label) label(W - R - 6, sy(v.y) - 7, v.label, c, "end");
  });
  (spec.curves || []).slice(0, 4).forEach((cv) => {
    const f = compileFormula(cv.fn);
    if (!f) return;
    const c = colour(cv.color, nextColour());
    const d = curvePath(f);
    if (d) s += `<path class="g-curve c-${c}${cv.dashed ? " g-dashed" : ""}" d="${d}"/>`;
    if (cv.label) legend.push({ c, label: cv.label, dashed: cv.dashed });
  });
  (spec.secants || []).slice(0, 4).forEach((sc) => {
    const f = compileFormula(sc.fn);
    if (!f || !num(sc.from) || !num(sc.to) || sc.from === sc.to) return;
    const y1 = f(sc.from), y2 = f(sc.to);
    if (!Number.isFinite(y1) || !Number.isFinite(y2)) return;
    const c = colour(sc.color, "m"), m = (y2 - y1) / (sc.to - sc.from);
    s += fullLine(sc.from, y1, m, c, sc.dashed);
    dot(sc.from, y1, c);
    dot(sc.to, y2, c);
    legend.push({ c, label: sc.label || `secant, slope ${fmt(m)}`, dashed: sc.dashed });
  });
  (spec.tangents || []).slice(0, 3).forEach((tg) => {
    const f = compileFormula(tg.fn);
    if (!f || !num(tg.at)) return;
    const y0 = f(tg.at), m = slopeAt(f, tg.at);
    if (!Number.isFinite(y0) || !Number.isFinite(m)) return;
    const c = colour(tg.color, "t");
    s += fullLine(tg.at, y0, m, c, tg.dashed);
    dot(tg.at, y0, c);
    legend.push({ c, label: tg.label || `tangent at x = ${fmt(tg.at)}, slope ${fmt(m)}`, dashed: tg.dashed });
  });
  (spec.rise_run || []).slice(0, 3).forEach((rr) => {
    let a: XY | null = null, b: XY | null = null;
    if (rr.fn && num(rr.from) && num(rr.to)) {
      const f = compileFormula(rr.fn);
      if (f) {
        a = [rr.from, f(rr.from)];
        b = [rr.to, f(rr.to)];
      }
    } else if (isXY(rr.from) && isXY(rr.to)) {
      a = rr.from;
      b = rr.to;
    }
    if (!a || !b || !Number.isFinite(a[1]) || !Number.isFinite(b[1])) return;
    s += `<line class="g-seg c-m" x1="${sx(a[0])}" y1="${sy(a[1])}" x2="${sx(b[0])}" y2="${sy(a[1])}"/>`;
    s += `<line class="g-seg c-g" x1="${sx(b[0])}" y1="${sy(a[1])}" x2="${sx(b[0])}" y2="${sy(b[1])}"/>`;
    const below = sy(a[1]) + 20 < H - B;
    label((sx(a[0]) + sx(b[0])) / 2, below ? sy(a[1]) + 19 : sy(a[1]) - 8, `run ${fmt(b[0] - a[0])}`, "m", "middle");
    label(sx(b[0]) + 8, (sy(a[1]) + sy(b[1])) / 2 + 4, `rise ${fmt(b[1] - a[1])}`, "g");
  });
  (spec.segments || []).slice(0, 8).forEach((g) => {
    if (!isXY(g.from) || !isXY(g.to)) return;
    const c = colour(g.color, "m");
    s += `<line class="g-seg c-${c}${g.dashed ? " g-dashed" : ""}" x1="${sx(g.from[0])}" y1="${sy(g.from[1])}" x2="${sx(g.to[0])}" y2="${sy(g.to[1])}"/>`;
    if (g.label) {
      const mx = (sx(g.from[0]) + sx(g.to[0])) / 2, my = (sy(g.from[1]) + sy(g.to[1])) / 2;
      const vertical = Math.abs(sx(g.from[0]) - sx(g.to[0])) < Math.abs(sy(g.from[1]) - sy(g.to[1]));
      label(vertical ? mx + 8 : mx, vertical ? my + 4 : my + 18, g.label, c, vertical ? "start" : "middle");
    }
  });
  (spec.arrows || []).slice(0, 6).forEach((ar) => {
    if (!isXY(ar.from) || !isXY(ar.to)) return;
    const c = colour(ar.color, "k");
    const x1 = sx(ar.from[0]), y1 = sy(ar.from[1]), x2 = sx(ar.to[0]), y2 = sy(ar.to[1]);
    const ang = Math.atan2(y2 - y1, x2 - x1), hx = x2 - 11 * Math.cos(ang), hy = y2 - 11 * Math.sin(ang);
    s += `<line class="g-seg c-${c}" x1="${x1}" y1="${y1}" x2="${hx.toFixed(1)}" y2="${hy.toFixed(1)}"/>`;
    s += `<path class="g-head c-${c}" d="M${x2.toFixed(1)} ${y2.toFixed(1)} L${(hx + 5 * Math.sin(ang)).toFixed(1)} ${(hy - 5 * Math.cos(ang)).toFixed(1)} L${(hx - 5 * Math.sin(ang)).toFixed(1)} ${(hy + 5 * Math.cos(ang)).toFixed(1)} Z"/>`;
    if (ar.label) label(x1 + (x1 <= x2 ? -6 : 6), y1 + 4, ar.label, c, x1 <= x2 ? "end" : "start");
  });
  s += "</g>";
  (spec.points || []).slice(0, 8).forEach((p) => {
    let at: XY | null = isXY(p.at) ? p.at : null;
    if (!at && p.on && num(p.x)) {
      const f = compileFormula(p.on);
      if (f) at = [p.x, f(p.x)];
    }
    if (at && Number.isFinite(at[1])) dot(at[0], at[1], colour(p.color, "k"), p.label);
  });
  (spec.labels || []).slice(0, 6).forEach((lb) => {
    if (isXY(lb.at) && lb.text && inside(lb.at[0], lb.at[1])) label(sx(lb.at[0]), sy(lb.at[1]), lb.text, colour(lb.color, "k"));
  });
  s += marks.join("") + "</svg>";
  const keyHtml = legend.length
    ? `<div class="dd-legend">${legend.map((l) => `<span><i class="sw c-${l.c}${l.dashed ? " dashed" : ""}"></i>${esc(l.label.slice(0, 40))}</span>`).join("")}</div>`
    : "";
  return (spec.title ? `<div class="dd-fig-title">${esc(spec.title)}</div>` : "") + keyHtml + s;
};

export interface NumberLineSpec {
  title?: string;
  from: number;
  to: number;
  step?: number;
  points?: { at: number; label?: string; color?: string }[];
  jumps?: { from: number; to: number; label?: string; color?: string }[];
  ranges?: { from: number; to: number; label?: string; color?: string }[];
  caption?: string;
}

/** A number line, exactly to scale, with points, jumps along it and stretches of it. */
export const renderNumberLine = (spec: NumberLineSpec): string | null => {
  if (!num(spec.from) || !num(spec.to) || spec.to <= spec.from) return null;
  const W = 540, H = 170, L = 26, R = 26, Y = 112;
  const span = spec.to - spec.from;
  let step = num(spec.step) && spec.step > 0 ? spec.step : niceStep(span, 10);
  if (span / step > 40) step = niceStep(span, 20);
  const sx = (v: number) => L + ((v - spec.from) / span) * (W - L - R);
  let s = `<svg class="dd-graph" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(spec.title || "Number line")}">`;
  (spec.ranges || []).slice(0, 3).forEach((r) => {
    if (!num(r.from) || !num(r.to)) return;
    const c = colour(r.color, "a");
    s += `<line class="g-range c-${c}" x1="${sx(Math.max(spec.from, r.from))}" y1="${Y}" x2="${sx(Math.min(spec.to, r.to))}" y2="${Y}"/>`;
    if (r.label) s += `<text class="g-label t-${c}" x="${(sx(r.from) + sx(r.to)) / 2}" y="${Y - 14}" text-anchor="middle">${esc(r.label.slice(0, 30))}</text>`;
  });
  s += `<line class="g-axis" x1="${L - 10}" y1="${Y}" x2="${W - R + 10}" y2="${Y}"/>`;
  for (let v = Math.ceil(spec.from / step) * step; v <= spec.to + 1e-9; v += step) {
    const zero = Math.abs(v) < 1e-9;
    s += `<line class="g-axis" x1="${sx(v)}" y1="${Y - (zero ? 10 : 6)}" x2="${sx(v)}" y2="${Y + (zero ? 10 : 6)}"/>`;
    s += `<text class="g-tick${zero ? " g-zero" : ""}" x="${sx(v)}" y="${Y + 26}" text-anchor="middle">${fmt(v)}</text>`;
  }
  (spec.jumps || []).slice(0, 4).forEach((j, i) => {
    if (!num(j.from) || !num(j.to)) return;
    const c = colour(j.color, ORDER[(i + 2) % ORDER.length]);
    const x1 = sx(j.from), x2 = sx(j.to), mid = (x1 + x2) / 2, h = Math.min(70, 18 + Math.abs(x2 - x1) * 0.35);
    s += `<path class="g-curve c-${c}" d="M${x1} ${Y - 8} Q${mid} ${Y - 8 - h * 2} ${x2} ${Y - 8}"/>`;
    const dir = x2 > x1 ? -1 : 1;
    s += `<path class="g-head c-${c}" d="M${x2} ${Y - 7} l${dir * 9} -8 l${dir * 2} 10 z"/>`;
    if (j.label) s += `<text class="g-label t-${c}" x="${mid}" y="${Y - 14 - h}" text-anchor="middle">${esc(j.label.slice(0, 30))}</text>`;
  });
  (spec.points || []).slice(0, 8).forEach((p) => {
    if (!num(p.at) || p.at < spec.from || p.at > spec.to) return;
    const c = colour(p.color, "a");
    s += `<circle class="g-point c-${c}" cx="${sx(p.at)}" cy="${Y}" r="6"/>`;
    if (p.label) s += `<text class="g-label" x="${sx(p.at)}" y="${Y + 46}" text-anchor="middle">${esc(p.label.slice(0, 24))}</text>`;
  });
  s += "</svg>";
  return (spec.title ? `<div class="dd-fig-title">${esc(spec.title)}</div>` : "") + s;
};

/* ---------- drawings ---------- */

/** The model's drawing, with anything but plain shapes and text taken out. */
export const cleanDrawing = (svg: string): string | null => {
  if (typeof window === "undefined" || !/<svg[\s>]/i.test(svg)) return null;
  const clean = DOMPurify.sanitize(svg, {
    USE_PROFILES: { svg: true },
    FORBID_TAGS: ["image", "a", "foreignObject", "style", "script", "use", "animate", "animateMotion", "animateTransform", "set", "filter", "feImage", "pattern", "mask", "iframe"],
    FORBID_ATTR: ["style", "href", "xlink:href", "filter", "mask", "class", "id", "onload", "onclick"],
  });
  if (!/<svg[\s>]/i.test(clean)) return null;
  return clean.replace(/<svg\b([^>]*)>/i, (_m, attrs: string) => `<svg${attrs.replace(/\s(width|height)="[^"]*"/gi, "")} class="dd-drawing" role="img">`);
};

/* ---------- the text ---------- */

export interface RenderOptions {
  /** Ideas that cannot be opened from here (this one, and those above it on the path). */
  exclude: Set<string>;
  known: Set<string>;
  /** Figures already drawn, by their source, so they are not redrawn on every update. */
  cache: Map<string, string>;
  /** Drawings made separately and sent when ready, by number: the SVG, or null if it failed. */
  drawings?: Record<string, string | null>;
  /** Ideas to link at their first mention even when the lesson did not mark them (the ideas the
   *  short explanation found underneath this one). */
  ideas?: { label: string; key: string }[];
}

const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const board = (inner: string, caption?: string, extra = "") =>
  `<figure class="dd-fig dd-board${extra}">${inner}${caption ? `<figcaption>${esc(caption)}</figcaption>` : ""}</figure>`;

const ideaButton = (label: string, key: string, o: RenderOptions) => {
  const k = o.known.has(key);
  return `<button type="button" class="dd-term${k ? " is-known" : ""}" data-key="${esc(key)}" data-label="${label}" aria-label="${label} (${k ? "opened before" : "dive in"})">${label}</button>`;
};

/** One line of the lesson as HTML. `linked` holds the ideas already linked in this lesson, so each
 *  is linked once, at its first mention. */
const inline = (text: string, o: RenderOptions, linked: Set<string>, autoLink = true) => {
  let html = esc(text)
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/\[\[([^\]]{1,60})\]\]/g, (_m, label: string) => {
      const key = ideaKey(label);
      if (!key || o.exclude.has(key) || linked.has(key)) return label;
      linked.add(key);
      return ideaButton(label, key, o);
    });
  if (!autoLink || !o.ideas?.length) return html;
  for (const idea of o.ideas) {
    if (linked.has(idea.key) || o.exclude.has(idea.key)) continue;
    const re = new RegExp(`(^|[^\\p{L}\\p{N}])(${idea.label.trim().split(/\s+/).map((w) => escapeRegExp(esc(w))).join("\\s+")})(?=$|[^\\p{L}\\p{N}])`, "iu");
    // Only in plain text: never inside a tag or a button already made.
    const parts = html.split(/(<[^>]+>)/);
    let inButton = 0, done = false;
    for (let i = 0; i < parts.length && !done; i++) {
      const part = parts[i];
      if (part.startsWith("<")) {
        if (/^<button/i.test(part)) inButton++;
        else if (/^<\/button/i.test(part)) inButton--;
        continue;
      }
      if (inButton) continue;
      const m = re.exec(part);
      if (!m) continue;
      const at = m.index + m[1].length;
      parts[i] = part.slice(0, at) + ideaButton(m[2], idea.key, o) + part.slice(at + m[2].length);
      linked.add(idea.key);
      done = true;
    }
    html = parts.join("");
  }
  return html;
};

/** The whole explanation so far as HTML. `done` says whether the text is complete. */
export const renderExplain = (text: string, done: boolean, o: RenderOptions) => {
  const lines = text.replace(/\r/g, "").split("\n");
  const linked = new Set<string>();
  const out: string[] = [];
  let para: string[] = [];
  let list: { tag: "ul" | "ol"; items: string[]; start?: number } | null = null;
  const flushPara = () => {
    if (!para.length) return;
    const t = para.join(" ").trim();
    para = [];
    if (/^answer:/i.test(t)) out.push(`<details class="dd-answer"><summary>Show the answer</summary><p>${inline(t.replace(/^answer:\s*/i, ""), o, linked)}</p></details>`);
    else out.push(/^quick question:/i.test(t) ? `<p class="dd-ask"><strong>Quick question</strong> ${inline(t.replace(/^quick question:\s*/i, ""), o, linked)}</p>` : `<p>${inline(t, o, linked)}</p>`);
  };
  const flushList = () => {
    if (!list) return;
    out.push(`<${list.tag}${list.start && list.start !== 1 ? ` start="${list.start}"` : ""}>${list.items.map((it) => `<li>${inline(it, o, linked)}</li>`).join("")}</${list.tag}>`);
    list = null;
  };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    // A drawing made separately: ":::figure 2" (one line), filled in when it arrives.
    const placed = line.match(/^:::\s*figure\s+(\d+)\s*(?::::)?\s*$/i);
    if (placed) {
      flushPara();
      flushList();
      const svg = o.drawings?.[placed[1]];
      if (svg) {
        const cacheKey = `drawn:${placed[1]}:${svg.length}`;
        let html = o.cache.get(cacheKey);
        if (html === undefined) {
          const d = cleanDrawing(svg);
          html = d ? board(d, undefined, " dd-fig-drawing") : "";
          o.cache.set(cacheKey, html);
        }
        if (html) out.push(html);
      } else if (svg === undefined) out.push('<div class="dd-fig dd-board dd-fig-wait" role="status">Drawing it on the board…</div>');
      else out.push('<div class="dd-fig dd-board dd-fig-missing">This drawing couldn\'t be made right now.</div>');
      if (lines[i + 1] && /^:::\s*$/.test(lines[i + 1])) i++;
      continue;
    }
    const fence = line.match(/^:::\s*(graph|drawing|numberline)\s*$/i);
    if (fence) {
      flushPara();
      flushList();
      const kind = fence[1].toLowerCase();
      const body: string[] = [];
      let closed = false;
      for (i = i + 1; i < lines.length; i++) {
        if (/^:::\s*$/.test(lines[i])) {
          closed = true;
          break;
        }
        body.push(lines[i]);
      }
      const src = body.join("\n").trim();
      if (!closed) {
        if (!done) out.push('<div class="dd-fig dd-board dd-fig-wait" role="status">Drawing it on the board…</div>');
        break;
      }
      const cacheKey = `${kind}:${src}`;
      let html = o.cache.get(cacheKey);
      if (html === undefined) {
        html = "";
        if (kind === "graph" || kind === "numberline") {
          try {
            const spec = JSON.parse(src);
            const g = kind === "graph" ? renderGraph(spec as GraphSpec) : renderNumberLine(spec as NumberLineSpec);
            if (g) html = board(g, spec.caption);
          } catch {
            html = "";
          }
        } else {
          const d = cleanDrawing(src);
          if (d) html = board(d, undefined, " dd-fig-drawing");
        }
        o.cache.set(cacheKey, html);
      }
      if (html) out.push(html);
      continue;
    }
    const heading = line.match(/^#{1,4}\s+(.*)$/);
    const bullet = line.match(/^\s*[-*•]\s+(.*)$/);
    const numbered = line.match(/^\s*(\d+)[.)]\s+(.*)$/);
    if (heading) {
      flushPara();
      flushList();
      out.push(`<h3>${inline(heading[1], o, linked, false)}</h3>`);
    } else if (bullet || numbered) {
      flushPara();
      const tag = bullet ? "ul" : "ol";
      if (!list || list.tag !== tag) {
        flushList();
        list = { tag, items: [], start: numbered ? Number(numbered[1]) : undefined };
      }
      list.items.push(bullet ? bullet[1] : (numbered as RegExpMatchArray)[2]);
    } else if (!line.trim()) {
      flushPara();
      flushList();
    } else {
      flushList();
      para.push(line.trim());
    }
  }
  flushPara();
  flushList();
  return out.join("");
};
