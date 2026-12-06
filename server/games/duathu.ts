import type { Ranked } from "../../shared/protocol.ts";
import { AWAY_MS, Countdown, type Factory, shuffle } from "./types.ts";

export const ANIMALS = ["Thỏ", "Mèo", "Vịt", "Gấu", "Cáo", "Ếch", "Heo", "Cún"];
export const LEGS = 3;
export const PICK_MS = 10_000;
/** Once everyone present has chosen, the race starts after this short pause. */
export const PICKED_MS = 1_500;
export const COUNT_MS = 3_000;
export const BOARD_MS = 5_000;
/** How long the others may keep running after the first racer crosses the line. */
export const GRACE_MS = 6_000;
/** Pause between the last racer finishing and the standings. */
export const CHEER_MS = 1_500;

export const PERFECT_MS = 75;
export const GOOD_MS = 150;
/** A press further than this from every beat is not judged at all. */
export const REACH_MS = 300;
/** How far back a press may claim to have happened before it reached the server. */
export const MAX_LAG_MS = 200;
/** How much one player's delay may wander above the least they have shown. */
export const JITTER_MS = 80;
/** A beat stops taking presses this long after it sounded. */
export const CLOSE_MS = GOOD_MS + MAX_LAG_MS;
export const HOLD_SLACK_MS = 50;
export const PERFECT_GAIN = 10;
export const GOOD_GAIN = 5;
export const STREAK = 5;
export const FIRE_BEATS = 3;
export const FIRE_MULT = 1.5;
/** The racer in last place gets this much more out of a perfect press. */
export const RUBBER = 1.25;
/** Presses and releases taken from one player per second. */
export const MAX_ACTS_PER_S = 14;

/** Start and end beat length of each leg, in ms. */
const TEMPO = [[620, 540], [580, 500], [540, 450]];
const SLOTS = 68;

/** What happened to a racer on a beat. */
export const PERFECT = 1;
export const GOOD = 2;
export const MISS = 3;
/** Jumped the obstacle. */
export const HOP = 4;
/** Tripped over the obstacle. */
export const FALL = 5;
/** Pressed on an obstacle beat and still holding. */
export const HOLDING = 6;
type Grade = typeof PERFECT | typeof GOOD;

export interface Hop {
  /** Beat index. */
  i: number;
  /** How long the button must stay down. */
  ms: number;
  /** 0 mud, 1 log. */
  k: number;
}

export interface Sign {
  /** The beat at which the rhythm changes. */
  i: number;
  k: "double" | "sync" | "normal";
}

export interface Track {
  /** When each beat sounds, in ms after the start flag. */
  beats: number[];
  /** How much ground a beat is worth, relative to a plain one. */
  worth: number[];
  hops: Hop[];
  signs: Sign[];
  length: number;
}

/** The beats of one leg: they speed up, leg 2 has a double-time stretch, leg 3 a syncopated one. */
export function buildTrack(leg: number, rng: () => number): Track {
  const [from, to] = TEMPO[leg];
  const special: [number, number] | null = leg === 1 ? [26, 34] : leg === 2 ? [24, 40] : null;
  const free: number[] = [];
  for (let s = 6; s <= SLOTS - 6; s++) if (!special || s < special[0] - 3 || s >= special[1] + 2) free.push(s);
  const hopSlots: number[] = [];
  for (const s of shuffle(free, rng)) {
    if (hopSlots.length < (leg === 0 ? 2 : 3) && hopSlots.every((h) => Math.abs(h - s) >= 8)) hopSlots.push(s);
  }

  const t: Track = { beats: [], worth: [], hops: [], signs: [], length: 0 };
  const beat = (at: number, worth: number) => {
    t.beats.push(Math.round(at));
    t.worth.push(worth);
  };
  let at = from;
  for (let s = 0; s < SLOTS; s++) {
    const b = Math.round(from + ((to - from) * s) / (SLOTS - 1));
    if (hopSlots.includes(s)) {
      // A hop takes two slots: press on the beat, keep holding through the rest.
      t.hops.push({ i: t.beats.length, ms: Math.round(b * 0.55), k: rng() < 0.5 ? 0 : 1 });
      beat(at, 2);
      at += 2 * b;
      s++;
    } else if (special && s >= special[0] && s < special[1]) {
      if (s === special[0]) t.signs.push({ i: t.beats.length, k: leg === 1 ? "double" : "sync" });
      if (leg === 1) {
        const h = Math.max(300, b / 2);
        beat(at, 0.6);
        beat(at + h, 0.6);
        at += 2 * h;
      } else {
        // 3-3-2 over four slots.
        beat(at, 1.3);
        beat(at + 1.5 * b, 1.3);
        beat(at + 3 * b, 1.3);
        at += 4 * b;
        s += 3;
      }
      if (s === special[1] - 1) t.signs.push({ i: t.beats.length, k: "normal" });
    } else {
      beat(at, 1);
      at += b;
    }
  }
  t.length = Math.round(0.62 * PERFECT_GAIN * t.worth.reduce((a, w) => a + w, 0));
  return t;
}

/** How a press `off` ms away from the beat is judged. */
export function judge(off: number): Grade | typeof MISS {
  const d = Math.abs(off);
  return d <= PERFECT_MS ? PERFECT : d <= GOOD_MS ? GOOD : MISS;
}

/** The beat nearest to `t`. */
export function nearest(beats: number[], t: number): number {
  let best = 0;
  for (let i = 1; i < beats.length; i++) if (Math.abs(beats[i] - t) < Math.abs(beats[best] - t)) best = i;
  return best;
}

export interface Racer {
  pos: number;
  /** Perfect presses in a row towards the next burst. */
  streak: number;
  /** Beats of burst left. */
  fire: number;
  /** The last thing that happened to this racer: [beat, PERFECT…HOLDING]. */
  mark: [number, number] | null;
  /** Finishing place in this leg, 0 while still running. */
  done: number;
}

export interface Standing {
  id: string;
  /** Points for this leg. */
  pts: number;
  total: number;
  pos: number;
  done: number;
}

/** What one player sees of a running Đua thú game. Nothing is hidden: everyone sees the same race. */
export interface DuaThuView {
  phase: "pick" | "race" | "board" | "over";
  order: string[];
  /** Index into ANIMALS per player, null until chosen. */
  animals: Record<string, number | null>;
  leg: number;
  legs: number;
  /** Ms since the start flag of this leg when this view was made; negative during the countdown. */
  at: number;
  track: Omit<Track, "worth"> | null;
  /** Judging windows in ms: perfect, good, and how far from a beat a press still counts as a try. */
  windows: [number, number, number];
  racers: Record<string, Racer>;
  /** Result of the leg just run, best first. */
  standing: Standing[] | null;
  scores: Record<string, number>;
  left: number;
  total: number;
  result?: Ranked[];
}

interface Run extends Racer {
  /** Last beat this racer has used up. */
  last: number;
  hold: { i: number; t: number; g: Grade } | null;
  /** When the press that crossed the line was made. */
  doneAt: number;
  acts: number[];
}

export const createDuaThu: Factory = (seats, host) => {
  const order = seats.map((s) => s.id);
  const animals: Record<string, number | null> = Object.fromEntries(order.map((id) => [id, null]));
  const scores: Record<string, number> = Object.fromEntries(order.map((id) => [id, 0]));
  /** Least delay each player's presses have arrived with. */
  const lag: Record<string, number> = {};
  /** Share of all three tracks covered, to break ties. */
  const ground: Record<string, number> = Object.fromEntries(order.map((id) => [id, 0]));
  let phase: DuaThuView["phase"] = "pick";
  let leg = 0;
  let track: Track | null = null;
  let start = 0;
  let runs: Record<string, Run> = {};
  let finished = 0;
  let closed = -1;
  let standing: Standing[] | null = null;
  let total = 0;
  let result: Ranked[] | undefined;
  const clock = new Countdown();
  let ticker: ReturnType<typeof setTimeout> | null = null;

  const after = (ms: number, fn: () => void) => {
    total = ms;
    clock.set(ms, () => {
      fn();
      host.update();
    });
  };
  const stopTicker = () => {
    if (ticker) clearTimeout(ticker);
    ticker = null;
  };

  function settlePick() {
    const waiting = order.some((id) => host.online(id) && animals[id] === null);
    const wait = order.some(host.online) ? PICKED_MS : AWAY_MS;
    if (!waiting && clock.left() > wait) after(wait, startLeg);
  }

  function startLeg() {
    if (phase === "pick") {
      const spare = shuffle(ANIMALS.map((_, i) => i).filter((i) => !order.some((id) => animals[id] === i)), host.rng);
      for (const id of order) animals[id] ??= spare.pop()!;
    }
    leg++;
    phase = "race";
    track = buildTrack(leg - 1, host.rng);
    start = Date.now() + COUNT_MS;
    runs = Object.fromEntries(order.map((id) => [id, { pos: 0, streak: 0, fire: 0, mark: null, done: 0, doneAt: 0, last: -1, hold: null, acts: [] }]));
    finished = 0;
    closed = -1;
    standing = null;
    after(COUNT_MS + track.beats.at(-1)! + CLOSE_MS + 50, endLeg);
    tick();
  }

  function tick() {
    stopTicker();
    const next = closed + 1;
    if (!track || phase !== "race" || next >= track.beats.length) return;
    ticker = setTimeout(() => {
      ticker = null;
      close(next);
      host.update();
      tick();
    }, Math.max(0, start + track.beats[next] + CLOSE_MS - Date.now()));
  }

  const hopAt = (i: number) => track!.hops.find((h) => h.i === i);

  /** Beats up to `i` went by without a press. */
  function skipTo(r: Run, i: number) {
    for (let b = r.last + 1; b <= i; b++) {
      r.streak = 0;
      if (r.fire > 0) r.fire--;
      if (hopAt(b)) r.mark = [b, FALL];
    }
    r.last = Math.max(r.last, i);
  }

  function award(id: string, i: number, g: Grade, mark: number, t: number) {
    const r = runs[id];
    let d = (g === PERFECT ? PERFECT_GAIN : GOOD_GAIN) * track!.worth[i];
    if (g === PERFECT && order.every((o) => o === id || runs[o].pos > r.pos)) d *= RUBBER;
    if (r.fire > 0) {
      d *= FIRE_MULT;
      r.fire--;
    } else if (g === PERFECT) {
      if (++r.streak >= STREAK) {
        r.streak = 0;
        r.fire = FIRE_BEATS;
      }
    } else r.streak = 0;
    r.mark = [i, mark];
    r.pos = Math.min(track!.length, r.pos + d);
    if (r.pos < track!.length) return;
    finished++;
    r.doneAt = t;
    // Places go by when the press was made, not by whose message got here first.
    const home = order.filter((o) => runs[o].doneAt || o === id).sort((a, b) => runs[a].doneAt - runs[b].doneAt);
    home.forEach((o, n) => (runs[o].done = n + 1));
    if (finished === order.length) after(CHEER_MS, endLeg);
    else if (finished === 1 && clock.left() > GRACE_MS) after(GRACE_MS, endLeg);
  }

  function fail(r: Run, i: number, mark: number) {
    r.streak = 0;
    if (r.fire > 0) r.fire--;
    r.mark = [i, mark];
  }

  function close(i: number) {
    closed = i;
    for (const id of order) {
      const r = runs[id];
      if (r.done) continue;
      if (r.hold) {
        // Still holding when the beat closes; a late press has to last into the next beat to be long enough.
        const { i: at, t, g } = r.hold;
        if (at === i && start + t + hopAt(at)!.ms - HOLD_SLACK_MS > Date.now()) continue;
        r.hold = null;
        award(id, at, g, HOP, t);
      } else if (!host.online(id) && r.last < i && i % 2 === 0) {
        // Someone who dropped keeps jogging so the lane is not empty.
        skipTo(r, i - 1);
        r.last = i;
        award(id, i, GOOD, hopAt(i) ? HOP : GOOD, track!.beats[i]);
      } else skipTo(r, i);
    }
  }

  function endLeg() {
    if (phase !== "race" || !track) return;
    stopTicker();
    const len = track.length;
    // A hold that already lasted long enough counts even though its beat never got to close.
    for (const id of order) {
      const h = runs[id].hold;
      if (!h || runs[id].done) continue;
      runs[id].hold = null;
      if (start + h.t + hopAt(h.i)!.ms - HOLD_SLACK_MS <= Date.now()) award(id, h.i, h.g, HOP, h.t);
    }
    const by = [...order].sort((a, b) => (runs[a].done || 99) - (runs[b].done || 99) || runs[b].pos - runs[a].pos);
    by.forEach((id, i) => {
      scores[id] += by.length - i;
      ground[id] += runs[id].pos / len;
      runs[id].hold = null;
    });
    standing = by.map((id, i) => ({ id, pts: by.length - i, total: scores[id], pos: runs[id].pos, done: runs[id].done }));
    phase = "board";
    host.say(`Chặng ${leg}: ${name(by[0])} về nhất.`);
    after(BOARD_MS, leg >= LEGS ? finish : startLeg);
  }

  const name = (id: string) => seats.find((s) => s.id === id)!.name;

  function finish() {
    phase = "over";
    const by = [...order].sort((a, b) => scores[b] - scores[a] || ground[b] - ground[a]);
    result = by.map((id, i) => ({ id, points: by.length - 1 - i, note: `${scores[id]} điểm` }));
    clock.clear();
    host.finish(result);
  }

  /** When the player says the press happened, kept within what the network could explain. */
  function when(id: string, a: any): number {
    const now = Date.now() - start;
    const t = typeof a.t === "number" && Number.isFinite(a.t) ? a.t : now;
    const claimed = Math.min(MAX_LAG_MS, Math.max(0, now - t));
    // A real connection is about as slow every time, so a press cannot be dated back much further than the quickest one was.
    lag[id] = Math.min(lag[id] ?? claimed, claimed);
    return now - Math.min(claimed, lag[id] + JITTER_MS);
  }

  function press(id: string, a: any) {
    const r = runs[id];
    const t = when(id, a);
    const i = nearest(track!.beats, t);
    const off = t - track!.beats[i];
    if (Math.abs(off) > REACH_MS || i <= r.last || i <= closed) return;
    // One press per beat: whatever comes first uses the beat up.
    if (r.hold) fail(r, r.hold.i, FALL);
    r.hold = null;
    skipTo(r, i - 1);
    r.last = i;
    const g = judge(off);
    const hop = hopAt(i);
    if (g === MISS) fail(r, i, hop ? FALL : MISS);
    else if (hop) {
      r.hold = { i, t, g };
      r.mark = [i, HOLDING];
    } else award(id, i, g, g, t);
  }

  function release(id: string, a: any) {
    const r = runs[id];
    if (!r.hold) return;
    const { i, t, g } = r.hold;
    r.hold = null;
    if (when(id, a) - t < hopAt(i)!.ms - HOLD_SLACK_MS) fail(r, i, FALL);
    else award(id, i, g, HOP, t);
  }

  after(PICK_MS, startLeg);
  settlePick();

  return {
    view(): DuaThuView {
      const racers: Record<string, Racer> = {};
      for (const id of order) {
        const r = runs[id];
        if (r) racers[id] = { pos: r.pos, streak: r.streak, fire: r.fire, mark: r.mark, done: r.done };
      }
      return {
        phase,
        order,
        animals,
        leg,
        legs: LEGS,
        at: phase === "race" ? Date.now() - start : 0,
        track: track && { beats: track.beats, hops: track.hops, signs: track.signs, length: track.length },
        windows: [PERFECT_MS, GOOD_MS, REACH_MS],
        racers,
        standing,
        scores,
        left: clock.left(),
        total,
        result,
      };
    },
    act(pid, a) {
      if (result || !order.includes(pid) || !a || typeof a !== "object") return;
      if (a.k === "pick") {
        if (phase !== "pick") return;
        if (!Number.isInteger(a.a) || a.a < 0 || a.a >= ANIMALS.length) return;
        if (order.some((id) => id !== pid && animals[id] === a.a)) throw new Error("Bé này có bạn chọn rồi.");
        animals[pid] = a.a;
        settlePick();
        host.update();
        return;
      }
      if (a.k !== "tap" && a.k !== "up") return;
      const r = runs[pid];
      if (phase !== "race" || !r || r.done) return;
      const now = Date.now();
      r.acts = r.acts.filter((x) => now - x < 1000);
      if (r.acts.length >= MAX_ACTS_PER_S) return;
      r.acts.push(now);
      const before = r.mark;
      if (a.k === "tap") press(pid, a);
      else release(pid, a);
      // Only the presser needs to know at once; the others see it with the next beat.
      if (r.mark !== before) host.emit({ g: "duathu", leg, mark: r.mark, pos: r.pos, streak: r.streak, fire: r.fire, done: r.done }, { only: pid });
      if (phase !== "race" || r.done) host.update();
    },
    presence() {
      if (phase === "pick") {
        const left = clock.left();
        settlePick();
        if (clock.left() !== left) host.update();
      }
    },
    dispose() {
      clock.clear();
      stopTicker();
    },
  };
};
