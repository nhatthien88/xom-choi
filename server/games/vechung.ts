import type { Ranked } from "../../shared/protocol.ts";
import { AWAY_MS, Countdown, type Factory, shuffle } from "./types.ts";
import { PROMPTS } from "./vechung-prompts.ts";

export const PICTURES = 3;
export const PROMPT_MS = 4_000;
export const DRAW_MS = 75_000;
export const RATE_MS = 15_000;
/** How long the hearts stay on show once everyone has rated. */
export const TALLY_MS = 3_000;
/** The joining animation: curtain, one slide per part, snap. */
export const revealMs = (parts: number) => 3_200 + 700 * parts;

export const COLORS = 11;
export const SIZES = 3;
export const ERASER = -1;
/** Coordinates are whole numbers from 0 to GRID inside the player's own part. */
export const GRID = 1000;
/** Numbers (two per point) in one piece of a stroke, and in one part. */
export const MAX_PIECE = 400;
export const MAX_NUMS = 40_000;
export const MAX_PIECES = 4_000;
/** Stroke pieces a player may send: a burst, refilled per second. */
export const BURST = 60;
export const PER_SEC = 30;
const BUSY_MS = 700;
const SYNC_MS = 300;

export const TAGS = ["Đáng yêu xỉu", "Hơi sai sai", "Kiệt tác"];
export const DEFAULT_HEARTS = 2;

/** One piece of a stroke: stroke id, colour index (ERASER rubs out), size index, flat x,y list. */
export interface Stroke {
  s: number;
  c: number;
  w: number;
  p: number[];
}

export interface Part {
  label: string;
  /** Vertical span inside the whole picture, 0 to 1. */
  y0: number;
  y1: number;
  /** A layer behind the others that spans the whole picture. */
  back: boolean;
  /** Where the neighbour's lines meet this part's top and bottom edge (x from 0 to 1). */
  top: number[] | null;
  bottom: number[] | null;
  by: string;
}

export interface Hung {
  prompt: string;
  /** Average hearts, 1 to 3. */
  hearts: number;
  tag: number | null;
}

/** What one player sees of a running Vẽ chung game. Strokes travel as events, never in the view. */
export interface VeChungView {
  /** Changes with every new game, so a client can drop the pictures of the last one. */
  game: number;
  order: string[];
  phase: "prompt" | "draw" | "reveal" | "rate" | "over";
  pic: number;
  pics: number;
  prompt: string;
  /** Height over width of the whole picture. */
  aspect: number;
  parts: Part[];
  /** Index of this player's part, -1 for someone watching. */
  mine: number;
  done: string[];
  /** Hearts given to the current picture; other players' show once you gave yours. */
  rated: Record<string, { hearts: number; tag: number | null }>;
  gallery: Hung[];
  score: number | null;
  title: string | null;
  /** All pictures, art[picture][part], once the game is over: the room stops passing actions on then, so a sync cannot fetch them. */
  art?: Stroke[][][];
  left: number;
  total: number;
  result?: Ranked[];
}

const NECK = [0.38, 0.62];
const WAIST = [0.34, 0.66];

export function layout(n: number): { aspect: number; parts: Omit<Part, "by">[] } {
  if (n <= 2) {
    return {
      aspect: 4 / 3,
      parts: [
        { label: "Đầu", y0: 0, y1: 0.5, back: false, top: null, bottom: NECK },
        { label: "Thân và chân", y0: 0.5, y1: 1, back: false, top: NECK, bottom: null },
      ],
    };
  }
  const parts: Omit<Part, "by">[] = [
    { label: "Đầu", y0: 0, y1: 1 / 3, back: false, top: null, bottom: NECK },
    { label: "Thân", y0: 1 / 3, y1: 2 / 3, back: false, top: NECK, bottom: WAIST },
    { label: "Chân", y0: 2 / 3, y1: 1, back: false, top: WAIST, bottom: null },
  ];
  if (n >= 4) parts.push({ label: "Cảnh nền", y0: 0, y1: 1, back: true, top: null, bottom: null });
  return { aspect: 3 / 2, parts };
}

export function titleFor(score: number, players: number): string {
  if (score >= 8.5) return players === 2 ? "Cặp họa sĩ ăn ý" : "Hội họa sĩ ăn ý";
  if (score >= 7) return "Xưởng vẽ đáng yêu";
  if (score >= 5.5) return "Họa sĩ tập sự vui tính";
  return "Trường phái khó hiểu";
}

const round1 = (x: number) => Math.round(x * 10) / 10;

/** A stroke piece exactly as the server will keep it, or null when anything is off. */
export function cleanStroke(a: any): Stroke | null {
  const p: unknown = a?.p;
  if (!Array.isArray(p) || p.length < 2 || p.length > MAX_PIECE || p.length % 2) return null;
  if (!p.every((v) => Number.isInteger(v) && v >= 0 && v <= GRID)) return null;
  if (!Number.isInteger(a.c) || a.c < ERASER || a.c >= COLORS) return null;
  if (!Number.isInteger(a.w) || a.w < 0 || a.w >= SIZES) return null;
  if (!Number.isInteger(a.s) || a.s < 0 || a.s > 1e9) return null;
  return { s: a.s, c: a.c, w: a.w, p: p as number[] };
}

export const createVeChung: Factory = (seats, host) => {
  const order = seats.map((s) => s.id);
  const n = order.length;
  const shape = layout(n);
  const game = 1 + Math.floor(host.rng() * 1e9);
  const prompts = shuffle([...PROMPTS], host.rng).slice(0, PICTURES);
  /** Part i of picture k belongs to seating[(i + k) % n], so everyone changes part with every picture. */
  const seating = shuffle([...order], host.rng);
  /** art[picture][part] */
  const art: Stroke[][][] = [];
  const gallery: Hung[] = [];
  let pic = -1;
  let phase: VeChungView["phase"] = "prompt";
  let done = new Set<string>();
  let rated: VeChungView["rated"] = {};
  let total = 0;
  let score: number | null = null;
  let result: Ranked[] | undefined;
  const clock = new Countdown();
  const bucket: Record<string, { n: number; at: number }> = {};
  const busyAt: Record<string, number> = {};
  const syncAt: Record<string, number> = {};

  const after = (ms: number, fn: () => void) => {
    total = ms;
    clock.set(ms, () => {
      fn();
      host.update();
    });
  };
  const owner = (part: number) => seating[(part + pic) % n];
  const partOf = (pid: string) => shape.parts.findIndex((_, i) => owner(i) === pid);
  const drawing = () => order.some((id) => host.online(id) && !done.has(id));
  const rating = () => order.some((id) => host.online(id) && !rated[id]);
  const nums = (segs: Stroke[]) => segs.reduce((s, g) => s + g.p.length, 0);
  const sendMine = (pid: string) => host.emit({ k: "mine", game, pic, segs: art[pic][partOf(pid)] }, { only: pid });

  function startPicture() {
    pic++;
    phase = "prompt";
    art[pic] = shape.parts.map(() => []);
    done = new Set();
    rated = {};
    after(PROMPT_MS, startDraw);
  }

  function startDraw() {
    phase = "draw";
    after(drawing() ? DRAW_MS : AWAY_MS, reveal);
  }

  function reveal() {
    phase = "reveal";
    host.emit({ k: "art", game, pic, parts: art[pic] });
    after(revealMs(shape.parts.length), startRate);
  }

  function startRate() {
    phase = "rate";
    after(rating() ? RATE_MS : AWAY_MS, hang);
  }

  function hang() {
    const hearts = order.reduce((s, id) => s + (rated[id]?.hearts ?? DEFAULT_HEARTS), 0) / n;
    const votes = TAGS.map((_, t) => order.filter((id) => rated[id]?.tag === t).length);
    const best = Math.max(...votes);
    gallery.push({ prompt: prompts[pic], hearts: round1(hearts), tag: best ? votes.indexOf(best) : null });
    if (pic + 1 < PICTURES) return startPicture();
    phase = "over";
    score = round1(gallery.reduce((s, h) => s + h.hearts, 0));
    const title = titleFor(score, n);
    result = order.map((id) => ({ id, points: Math.round(score!), note: `${score} tim` }));
    clock.clear();
    host.say(`Phòng tranh đã treo xong ${PICTURES} bức, được ${score} tim. Danh hiệu: ${title}!`, "good");
    host.finish(result, { quiet: true });
  }

  /** False when the player sends stroke pieces faster than a hand can draw. */
  function allow(pid: string) {
    const now = Date.now();
    const b = (bucket[pid] ??= { n: BURST, at: now });
    b.n = Math.min(BURST, b.n + ((now - b.at) / 1000) * PER_SEC);
    b.at = now;
    if (b.n < 1) return false;
    b.n--;
    return true;
  }

  startPicture();

  return {
    view(pid): VeChungView {
      const seated = order.includes(pid);
      return {
        game,
        order,
        phase,
        pic,
        pics: PICTURES,
        prompt: prompts[pic],
        aspect: shape.aspect,
        parts: shape.parts.map((p, i) => ({ ...p, by: owner(i) })),
        mine: seated ? partOf(pid) : -1,
        done: [...done],
        rated: phase !== "rate" || !seated || rated[pid] ? rated : {},
        gallery,
        score,
        title: score === null ? null : titleFor(score, n),
        art: phase === "over" ? art : undefined,
        left: clock.left(),
        total,
        result,
      };
    },
    act(pid, a) {
      if (a?.k === "sync") {
        const now = Date.now();
        if (now - (syncAt[pid] ?? -SYNC_MS) < SYNC_MS) return;
        syncAt[pid] = now;
        // Pictures already shown to the room; the one being drawn stays hidden.
        const shown = phase === "prompt" || phase === "draw" ? pic : pic + 1;
        for (let i = 0; i < shown; i++) host.emit({ k: "art", game, pic: i, parts: art[i] }, { only: pid });
        if (phase === "draw" && order.includes(pid)) sendMine(pid);
        return;
      }
      if (result || !order.includes(pid)) return;
      if (a?.k === "rate") {
        if (phase !== "rate") throw new Error("Chưa tới lúc thả tim.");
        if (rated[pid]) throw new Error("Bạn đã thả tim rồi.");
        if (!Number.isInteger(a.hearts) || a.hearts < 1 || a.hearts > 3) return;
        const tag = a.tag ?? null;
        if (tag !== null && (!Number.isInteger(tag) || tag < 0 || tag >= TAGS.length)) return;
        rated[pid] = { hearts: a.hearts, tag };
        if (!rating()) after(TALLY_MS, hang);
        return host.update();
      }
      if (a?.k !== "seg" && a?.k !== "undo" && a?.k !== "clear" && a?.k !== "done") return;
      if (phase !== "draw") throw new Error("Đã hết giờ vẽ.");
      const part = partOf(pid);
      if (a.k === "done") {
        if (a.on === false) done.delete(pid);
        else done.add(pid);
        if (order.every((id) => done.has(id))) {
          clock.clear();
          reveal();
        } else if (!drawing() && clock.left() > AWAY_MS) {
          // Whoever is left has dropped; they may just be reloading the page.
          after(AWAY_MS, reveal);
        }
        return host.update();
      }
      if (done.has(pid)) throw new Error("Bạn đã báo vẽ xong rồi.");
      const segs = art[pic][part];
      if (a.k === "seg") {
        const seg = cleanStroke(a);
        if (!seg) return;
        // Whatever is refused here was already painted on the sender's screen: send back what was kept.
        if (!allow(pid)) {
          sendMine(pid);
          throw new Error("Bạn vẽ nhanh quá, chậm lại chút nhé.");
        }
        if (segs.length >= MAX_PIECES || nums(segs) + seg.p.length > MAX_NUMS) {
          sendMine(pid);
          throw new Error("Phần của bạn đã quá nhiều nét, hãy xóa bớt.");
        }
        segs.push(seg);
        const now = Date.now();
        if (now - (busyAt[pid] ?? -BUSY_MS) >= BUSY_MS) {
          busyAt[pid] = now;
          // Only that someone is drawing, never what.
          host.emit({ k: "busy", id: pid }, { except: pid });
        }
        return;
      }
      if (a.k === "clear") segs.length = 0;
      else if (segs.length) {
        const s = segs[segs.length - 1].s;
        art[pic][part] = segs.filter((g) => g.s !== s);
      }
      sendMine(pid);
    },
    presence() {
      const idle = phase === "draw" ? !drawing() : phase === "rate" ? !rating() : false;
      if (!idle || clock.left() <= AWAY_MS) return;
      after(AWAY_MS, phase === "draw" ? reveal : hang);
      host.update();
    },
    dispose: () => clock.clear(),
  };
};
