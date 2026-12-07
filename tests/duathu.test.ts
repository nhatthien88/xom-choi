import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { C2S, RoomInfo, S2C } from "../shared/protocol.ts";
import {
  ANIMALS,
  BOARD_MS,
  buildTrack,
  CLOSE_MS,
  COUNT_MS,
  createDuaThu,
  type DuaThuView,
  FIRE_BEATS,
  FIRE_MULT,
  GOOD_GAIN,
  GOOD_MS,
  judge,
  LEGS,
  MAX_ACTS_PER_S,
  PERFECT_GAIN,
  PERFECT_MS,
  PICK_MS,
  PICKED_MS,
  RUBBER,
  STREAK,
} from "../server/games/duathu.ts";
import { AWAY_MS, type Host } from "../server/games/types.ts";
import { Lobby } from "../server/rooms.ts";

const [PERFECT, GOOD, MISS, HOP, FALL, HOLDING] = [1, 2, 3, 4, 5, 6];

class Bot {
  room!: RoomInfo;
  view!: DuaThuView;
  chat: string[] = [];
  errors: string[] = [];
  events: any[] = [];
  session: { message(m: C2S): void; close(): void };
  /** Leg whose start time is known, that time, and the next beat to press. */
  leg = 0;
  start = 0;
  next = 0;
  release: number | null = null;
  constructor(
    readonly lobby: Lobby,
    readonly name: string,
    readonly token = `token-${name}`,
  ) {
    this.session = lobby.connect({ send: (m) => this.on(m), close: () => {} });
  }
  on(m: S2C) {
    if (m.t === "room") this.room = m.room;
    else if (m.t === "state") this.view = m.view;
    else if (m.t === "chat") this.chat.push(m.msg.text);
    else if (m.t === "err") this.errors.push(m.msg);
    else if (m.t === "ev") this.events.push(m.e);
  }
  send(m: C2S) {
    this.session.message(m);
  }
  act(a: unknown) {
    this.send({ t: "act", a });
  }
  get id() {
    return this.room.you;
  }
  /** Plays the rhythm, always `late` ms after the beat. */
  play(late: number) {
    const v = this.view;
    if (v.phase !== "race" || !v.track) return;
    if (this.leg !== v.leg) {
      this.leg = v.leg;
      this.start = Date.now() - v.at;
      this.next = 0;
      this.release = null;
    }
    const t = Date.now() - this.start;
    if (this.release !== null && t >= this.release) {
      this.act({ k: "up", t });
      this.release = null;
    }
    const at = v.track.beats[this.next];
    if (at === undefined || t < at + late) return;
    this.act({ k: "tap", t });
    const hop = v.track.hops.find((h) => h.i === this.next);
    if (hop) this.release = at + late + hop.ms + 10;
    this.next++;
  }
}

function table(n: number) {
  const lobby = new Lobby({ allGames: true });
  const host = new Bot(lobby, "P0");
  host.send({ t: "create", name: "P0", token: host.token });
  const bots = [host];
  for (let i = 1; i < n; i++) {
    const b = new Bot(lobby, `P${i}`);
    b.send({ t: "join", name: b.name, token: b.token, code: host.room.code });
    bots.push(b);
  }
  host.send({ t: "pick", game: "duathu" });
  host.send({ t: "start" });
  return { lobby, bots, host };
}

/** A game outside any room. */
function solo(ids: string[]) {
  const online = new Set(ids);
  let finished: { id: string; points: number; note?: string }[] | undefined;
  const said: string[] = [];
  const events: { e: any; only?: string }[] = [];
  let seed = 7;
  const host: Host = {
    update() {},
    emit: (e, target) => void events.push({ e, only: target?.only }),
    say: (t) => void said.push(t),
    online: (id) => online.has(id),
    finish: (r) => void (finished = r),
    rng: () => (seed = (seed * 16807) % 2147483647) / 2147483647,
  };
  const game = createDuaThu(ids.map((id) => ({ id, name: id.toUpperCase() })), host);
  const view = () => game.view(ids[0]) as DuaThuView;
  /** Moves the clock to `ms` after the start flag of the current leg. */
  const goto = (ms: number) => vi.advanceTimersByTime(ms - view().at);
  /** Picks for everyone and waits for the start flag. */
  const begin = () => {
    ids.forEach((id, i) => game.act(id, { k: "pick", a: i }));
    vi.advanceTimersByTime(PICKED_MS);
    return view().track!;
  };
  const tap = (id: string, i: number, off = 0) => {
    goto(view().track!.beats[i] + off);
    game.act(id, { k: "tap", t: view().at });
  };
  return { game, online, said, events, view, goto, begin, tap, finished: () => finished };
}

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

describe("đua thú finish order", () => {
  it("places two racers who finish on the same beat by when they pressed, not by arrival", () => {
    const g = solo(["a", "b"]);
    const t = g.begin();
    let beat = -1;
    for (let i = 0; i < t.beats.length && g.view().phase === "race" && beat < 0; i++) {
      // Both press 60 ms after the beat; b's message says so, a's says it pressed 50 ms earlier but arrives second.
      g.goto(t.beats[i] + 60);
      g.game.act("b", { k: "tap", t: g.view().at });
      g.game.act("a", { k: "tap", t: g.view().at - 50 });
      const hop = t.hops.find((h) => h.i === i);
      if (hop) {
        g.goto(t.beats[i] + 60 + hop.ms);
        g.game.act("b", { k: "up", t: g.view().at });
        g.game.act("a", { k: "up", t: g.view().at });
      }
      const r = g.view().racers;
      if (r.a.done || r.b.done) beat = i;
    }
    const r = g.view().racers;
    expect(r.a.done && r.b.done).toBeTruthy();
    expect([r.a.done, r.b.done]).toEqual([1, 2]);
  });
});

describe("đua thú tracks", () => {
  const rng = () => {
    let s = 3;
    return () => (s = (s * 16807) % 2147483647) / 2147483647;
  };

  it("judges a press by its distance from the beat", () => {
    expect(judge(0)).toBe(PERFECT);
    expect(judge(-PERFECT_MS)).toBe(PERFECT);
    expect(judge(PERFECT_MS + 1)).toBe(GOOD);
    expect(judge(-GOOD_MS)).toBe(GOOD);
    expect(judge(GOOD_MS + 1)).toBe(MISS);
  });

  it("builds legs of about 40s that speed up, with hops, a double-time stretch and a syncopated one", () => {
    const gaps = (t: { beats: number[] }) => t.beats.slice(1).map((b, i) => b - t.beats[i]);
    for (let leg = 0; leg < LEGS; leg++) {
      const t = buildTrack(leg, rng());
      const g = gaps(t);
      expect(t.beats.at(-1)).toBeGreaterThan(30_000);
      expect(t.beats.at(-1)).toBeLessThan(50_000);
      expect(t.beats).toEqual([...t.beats].sort((a, b) => a - b));
      expect(Math.min(...g)).toBeGreaterThanOrEqual(300);
      expect(t.worth).toHaveLength(t.beats.length);
      expect(t.hops.length).toBe(leg === 0 ? 2 : 3);
      for (const h of t.hops) {
        expect(t.worth[h.i]).toBe(2);
        // The hold ends well before the next beat can be pressed.
        expect(h.ms).toBeLessThan(t.beats[h.i + 1] - t.beats[h.i] - GOOD_MS);
      }
      expect(g.at(-1)!).toBeLessThan(g[0]);
      expect(t.signs.map((s) => s.k)).toEqual(leg === 0 ? [] : [leg === 1 ? "double" : "sync", "normal"]);
      // Nobody has to hop in the middle of a changed rhythm.
      if (leg > 0) for (const h of t.hops) expect(h.i < t.signs[0].i || h.i >= t.signs[1].i).toBe(true);
      // Every beat perfect gets home with room to spare; "good" only does not.
      const all = t.worth.reduce((a, w) => a + w, 0);
      expect(t.length).toBeLessThan(all * PERFECT_GAIN * 0.7);
      expect(t.length).toBeGreaterThan(all * GOOD_GAIN);
    }
    const second = buildTrack(1, rng());
    const [a, b] = second.signs.map((s) => s.i);
    expect(Math.max(...gaps(second).slice(a, b - 1))).toBeLessThan(Math.min(...gaps(second).slice(0, a - 1)) * 0.75);
  });
});

describe("đua thú rules", () => {
  it("lets each animal be taken once, ignores bad picks and chooses for those who do not", () => {
    const g = solo(["a", "b", "c"]);
    expect(g.view().phase).toBe("pick");
    expect(g.view().left).toBe(PICK_MS);
    g.game.act("a", { k: "pick", a: 3 });
    expect(() => g.game.act("b", { k: "pick", a: 3 })).toThrow("Bé này có bạn chọn rồi.");
    for (const bad of [{ k: "pick", a: -1 }, { k: "pick", a: ANIMALS.length }, { k: "pick", a: 1.5 }, { k: "pick", a: "2" }, { k: "pick" }, { k: "nope" }, null, 5, "pick"]) g.game.act("b", bad);
    g.game.act("stranger", { k: "pick", a: 0 });
    expect(g.view().animals).toEqual({ a: 3, b: null, c: null });
    g.game.act("a", { k: "pick", a: 4 });
    g.game.act("b", { k: "pick", a: 3 });
    expect(g.view().animals).toEqual({ a: 4, b: 3, c: null });

    vi.advanceTimersByTime(PICK_MS);
    const v = g.view();
    expect(v.phase).toBe("race");
    expect(v.leg).toBe(1);
    expect(v.animals.a).toBe(4);
    expect(v.animals.b).toBe(3);
    expect(new Set(Object.values(v.animals)).size).toBe(3);
    expect(v.at).toBe(-COUNT_MS);
    g.game.act("a", { k: "pick", a: 0 });
    expect(g.view().animals.a).toBe(4);
  });

  it("starts as soon as everyone has picked, and does not wait long for those away", () => {
    const g = solo(["a", "b"]);
    g.game.act("a", { k: "pick", a: 0 });
    g.game.act("b", { k: "pick", a: 1 });
    expect(g.view().left).toBe(PICKED_MS);
    vi.advanceTimersByTime(PICKED_MS);
    expect(g.view().phase).toBe("race");

    const h = solo(["a", "b"]);
    h.online.delete("b");
    h.game.act("a", { k: "pick", a: 0 });
    expect(h.view().left).toBe(PICKED_MS);
    const k = solo(["a", "b"]);
    k.online.clear();
    k.game.presence!();
    expect(k.view().left).toBe(AWAY_MS);
  });

  it("moves a racer by how well the beat was hit, one press per beat", () => {
    const g = solo(["a", "b"]);
    const t = g.begin();
    g.game.act("a", { k: "tap", t: -COUNT_MS });
    expect(g.view().racers.a.pos).toBe(0);

    g.tap("a", 0, PERFECT_MS);
    g.tap("b", 0, GOOD_MS);
    let v = g.view();
    // Level with the other one is not last: no helping hand.
    expect(v.racers.a).toMatchObject({ pos: PERFECT_GAIN, streak: 1, mark: [0, PERFECT] });
    expect(v.racers.b).toMatchObject({ pos: GOOD_GAIN, streak: 0, mark: [0, GOOD] });
    expect(g.events.at(-1)).toMatchObject({ only: "b", e: { g: "duathu", leg: 1, mark: [0, GOOD], pos: GOOD_GAIN } });

    // A second press for the same beat does nothing.
    g.game.act("a", { k: "tap", t: g.view().at });
    expect(g.view().racers.a.pos).toBe(PERFECT_GAIN);

    // Too far from the beat to be good: a stumble, and the beat is used up.
    g.tap("a", 1, -(GOOD_MS + 20));
    expect(g.view().racers.a).toMatchObject({ pos: PERFECT_GAIN, streak: 0, mark: [1, MISS] });
    g.tap("a", 1, 0);
    expect(g.view().racers.a.mark).toEqual([1, MISS]);

    // In front now, so no more help; the one behind gets it.
    g.tap("a", 2);
    g.tap("b", 2);
    v = g.view();
    expect(v.racers.a.pos).toBe(2 * PERFECT_GAIN);
    expect(v.racers.b.pos).toBe(GOOD_GAIN + PERFECT_GAIN * RUBBER);

    // A press between beats, nowhere near one, is not even a try.
    g.goto((t.beats[3] + t.beats[4]) / 2);
    g.game.act("a", { k: "tap", t: g.view().at });
    expect(g.view().racers.a.mark).toEqual([2, PERFECT]);
  });

  it("does not let a quick connection date its late presses back onto the beat", () => {
    const g = solo(["a", "b"]);
    const t = g.begin();
    g.tap("a", 0);
    // Arrives 180ms late claiming to be on time, from someone whose presses took no time before.
    g.goto(t.beats[1] + 180);
    g.game.act("a", { k: "tap", t: t.beats[1] });
    expect(g.view().racers.a.mark?.[1]).not.toBe(PERFECT);
  });

  it("does not believe a press time the network could not explain, nor a flood of presses", () => {
    const g = solo(["a", "b"]);
    const t = g.begin();
    // Claims to have pressed on the beat, but the message comes 400ms later.
    g.goto(t.beats[0] + 400);
    g.game.act("a", { k: "tap", t: t.beats[0] });
    expect(g.view().racers.a.pos).toBe(0);
    // Claims a press in the future.
    g.goto(t.beats[2] - 250);
    g.game.act("a", { k: "tap", t: t.beats[2] });
    expect(g.view().racers.a).toMatchObject({ pos: 0, mark: [2, MISS] });
    // An honest press that took 120ms to arrive counts as it was made.
    g.goto(t.beats[4] + 120);
    g.game.act("a", { k: "tap", t: t.beats[4] });
    expect(g.view().racers.a.mark).toEqual([4, PERFECT]);
    for (const bad of [{ k: "tap", t: "0" }, { k: "tap", t: NaN }, { k: "tap", t: Infinity }, { k: "tap" }]) {
      g.goto(t.beats[6] + 200);
      g.game.act("a", bad);
    }
    // Without a usable time the arrival time is what counts.
    expect(g.view().racers.a.mark).toEqual([6, MISS]);

    const pos = g.view().racers.a.pos;
    g.goto(t.beats[9] - 100);
    for (let i = 0; i < MAX_ACTS_PER_S + 10; i++) g.game.act("a", { k: "up", t: 0 });
    g.tap("a", 9);
    expect(g.view().racers.a.pos).toBe(pos);
    g.tap("a", 12);
    expect(g.view().racers.a.pos).toBeGreaterThan(pos);
  });

  it("sets a racer on fire for three beats after five perfect presses in a row", () => {
    const g = solo(["a", "b"]);
    const t = g.begin();
    const plain: number[] = [];
    // The first run of plain beats long enough for a chain and the burst after it.
    for (let i = 0; plain.length < STREAK + FIRE_BEATS; i++) {
      if (!t.hops.some((h) => h.i === i)) plain.push(i);
      else plain.length = 0;
    }
    g.tap("b", plain[0]);
    let pos = 0;
    for (let n = 0; n < STREAK; n++) {
      // Skipping a beat would break the chain, so only consecutive plain beats are used.
      expect(plain[n]).toBe(plain[0] + n);
      g.tap("a", plain[n]);
      const ahead = g.view().racers.b.pos > pos;
      pos += PERFECT_GAIN * (ahead ? RUBBER : 1);
      expect(g.view().racers.a.pos).toBeCloseTo(pos);
    }
    expect(g.view().racers.a).toMatchObject({ streak: 0, fire: FIRE_BEATS });
    for (let n = 0; n < FIRE_BEATS; n++) {
      const i = plain[0] + STREAK + n;
      const before = g.view().racers.a.pos;
      g.tap("a", i);
      const gain = g.view().racers.a.pos - before;
      expect(gain).toBeCloseTo(PERFECT_GAIN * FIRE_MULT * (g.view().racers.b.pos > before ? RUBBER : 1));
      expect(g.view().racers.a.fire).toBe(FIRE_BEATS - n - 1);
    }
  });

  it("needs a hold to clear an obstacle and rolls the racer over otherwise", () => {
    const g = solo(["a", "b", "c", "d"]);
    const t = g.begin();
    const hop = t.hops[0];
    const at = t.beats[hop.i];
    // a holds long enough, b lets go early, c never presses, d keeps holding past the beat.
    for (const id of ["a", "b", "d"]) g.tap(id, hop.i);
    expect(g.view().racers.a).toMatchObject({ pos: 0, mark: [hop.i, HOLDING] });
    g.goto(at + 100);
    g.game.act("b", { k: "up", t: at + 100 });
    expect(g.view().racers.b).toMatchObject({ pos: 0, streak: 0, mark: [hop.i, FALL] });
    g.goto(at + hop.ms);
    g.game.act("a", { k: "up", t: at + hop.ms });
    expect(g.view().racers.a).toMatchObject({ pos: PERFECT_GAIN * 2, mark: [hop.i, HOP] });
    g.game.act("a", { k: "up", t: at + hop.ms });
    expect(g.view().racers.a.pos).toBe(PERFECT_GAIN * 2);
    g.goto(at + CLOSE_MS + 1);
    const v = g.view();
    expect(v.racers.c).toMatchObject({ pos: 0, mark: [hop.i, FALL] });
    expect(v.racers.d.mark).toEqual([hop.i, HOP]);
    expect(v.racers.d.pos).toBeGreaterThan(0);

    // A late press is not let off the rest of the hold when the beat closes.
    const next = t.hops[1];
    const due = t.beats[next.i] + GOOD_MS;
    for (const id of ["a", "b"]) g.tap(id, next.i, GOOD_MS);
    g.goto(t.beats[next.i] + CLOSE_MS + 1);
    expect(g.view().racers.a.mark).toEqual([next.i, HOLDING]);
    g.game.act("a", { k: "up", t: g.view().at });
    expect(g.view().racers.a.mark).toEqual([next.i, due + next.ms - 50 > g.view().at ? FALL : HOP]);
    g.goto(t.beats[next.i + 1] + CLOSE_MS + 1);
    expect(g.view().racers.b.mark).toEqual([next.i, HOP]);
  });

  it("keeps a racer who dropped jogging, and shows the race as it is on coming back", () => {
    const g = solo(["a", "b"]);
    const t = g.begin();
    g.online.delete("b");
    g.goto(t.beats[10] + CLOSE_MS + 1);
    const b = g.view().racers.b;
    // "Good" on every second beat.
    let want = 0;
    for (let i = 0; i <= 10; i += 2) want += GOOD_GAIN * (t.hops.some((h) => h.i === i) ? 2 : 1);
    expect(b.pos).toBe(want);
    expect(g.view().racers.a.pos).toBe(0);

    g.online.add("b");
    const v = g.game.view("b") as DuaThuView;
    expect(v).toMatchObject({ phase: "race", leg: 1, at: t.beats[10] + CLOSE_MS + 1 });
    expect(v.track!.beats).toEqual(t.beats);
    expect(v.racers.b.pos).toBe(want);
    g.goto(t.beats[14] + CLOSE_MS + 1);
    expect(g.view().racers.b.pos).toBe(want);
    g.tap("b", 15);
    expect(g.view().racers.b.pos).toBeGreaterThan(want);
  });

  it("ends a leg soon after the first one is home, ranks by distance and adds the legs up", () => {
    const g = solo(["a", "b", "c"]);
    for (let leg = 1; leg <= LEGS; leg++) {
      const t = leg === 1 ? g.begin() : g.view().track!;
      expect(g.view().leg).toBe(leg);
      for (let i = 0; i < t.beats.length && g.view().phase === "race"; i++) {
        g.tap("a", i);
        if (g.view().phase !== "race") break;
        if (i % 2) g.tap("b", i, 100);
        if (t.hops.some((h) => h.i === i)) {
          g.goto(t.beats[i] + t.hops.find((h) => h.i === i)!.ms);
          g.game.act("a", { k: "up", t: g.view().at });
          g.game.act("b", { k: "up", t: g.view().at });
        }
        if (g.view().racers.a.done) {
          expect(g.view().racers.a.pos).toBe(t.length);
          g.game.act("a", { k: "tap", t: g.view().at });
          vi.advanceTimersByTime(g.view().left);
        }
      }
      const v = g.view();
      expect(v.phase).toBe("board");
      expect(v.standing!.map((s) => s.id)).toEqual(["a", "b", "c"]);
      expect(v.standing!.map((s) => s.pts)).toEqual([3, 2, 1]);
      expect(v.standing!.map((s) => s.total)).toEqual([3 * leg, 2 * leg, leg]);
      expect(v.standing![0].done).toBe(1);
      expect(v.standing![2].pos).toBe(0);
      expect(g.finished()).toBeUndefined();
      vi.advanceTimersByTime(BOARD_MS);
    }
    expect(g.view().phase).toBe("over");
    expect(g.finished()).toEqual([
      { id: "a", points: 2, note: `${3 * LEGS} điểm` },
      { id: "b", points: 1, note: `${2 * LEGS} điểm` },
      { id: "c", points: 0, note: `${LEGS} điểm` },
    ]);
    g.game.act("a", { k: "tap", t: 0 });
    g.game.dispose();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("runs out the clock when nobody plays", () => {
    const g = solo(["a", "b"]);
    g.online.clear();
    g.game.presence!();
    vi.advanceTimersByTime(AWAY_MS);
    for (let leg = 1; leg <= LEGS; leg++) {
      const v = g.view();
      expect(v).toMatchObject({ phase: "race", leg });
      vi.advanceTimersByTime(v.left);
      expect(g.view().phase).toBe("board");
      expect(g.view().racers.a.pos).toBeGreaterThan(0);
      vi.advanceTimersByTime(BOARD_MS);
    }
    expect(g.finished()).toHaveLength(2);
  });
});

describe("đua thú through the lobby", () => {
  for (const n of [2, 8]) {
    it(`plays a whole game with ${n} players`, () => {
      const { bots, host } = table(n);
      expect(host.errors).toEqual([]);
      expect(host.view.phase).toBe("pick");
      bots.forEach((b, i) => b.act({ k: "pick", a: (i + 3) % 8 }));
      expect(new Set(Object.values(host.view.animals)).size).toBe(n);

      // The later a seat, the sloppier its timing; the last one only ever manages "good".
      const late = (i: number) => (n === 2 ? i * 100 : i * 18);
      const seen = new Set<string>();
      let fire = false;
      let hopped = false;
      for (let ms = 0; ms < 200_000 && host.view.phase !== "over"; ms += 10) {
        vi.advanceTimersByTime(10);
        bots.forEach((b, i) => b.play(late(i)));
        seen.add(`${host.view.phase}${host.view.leg}`);
        fire ||= host.view.racers[host.id]?.fire > 0;
        hopped ||= host.view.racers[host.id]?.mark?.[1] === HOP;
      }
      expect([...seen]).toEqual(["pick0", "race1", "board1", "race2", "board2", "race3", "board3", "over3"]);
      expect(fire).toBe(true);
      expect(hopped).toBe(true);
      expect(host.events.some((e) => e.g === "duathu" && e.leg === 3 && e.mark[1] === PERFECT)).toBe(true);
      expect(bots.flatMap((b) => b.errors)).toEqual([]);

      const res = host.view.result!;
      expect(res).toHaveLength(n);
      expect(res[0].id).toBe(host.id);
      expect(res.at(-1)!.id).toBe(bots.at(-1)!.id);
      expect(res.map((r) => r.points)).toEqual(Array.from({ length: n }, (_, i) => n - 1 - i));
      expect(res[0].note).toBe(`${n * LEGS} điểm`);
      expect(host.room.playing).toBe(false);
      expect(host.room.players.find((p) => p.id === host.id)!.score).toBeGreaterThan(0);
      for (const b of bots) expect(b.view.result).toEqual(res);
    });
  }

  it("carries on for a player who drops, and shows the right leg on coming back", () => {
    const { lobby, bots, host } = table(2);
    const [a, b] = bots;
    a.act({ k: "pick", a: 0 });
    b.act({ k: "pick", a: 1 });
    vi.advanceTimersByTime(PICKED_MS + COUNT_MS + 3000);
    expect(a.view.phase).toBe("race");
    b.session.close();
    for (let ms = 0; ms < 60_000 && a.view.leg < 2; ms += 10) {
      vi.advanceTimersByTime(10);
      a.play(0);
    }
    expect(a.view).toMatchObject({ phase: "race", leg: 2 });
    expect(a.view.scores[b.id]).toBe(1);
    vi.advanceTimersByTime(COUNT_MS + 8000);

    const back = new Bot(lobby, "P1", b.token);
    back.send({ t: "join", name: "P1", token: b.token, code: host.room.code });
    expect(back.id).toBe(b.id);
    expect(back.view).toMatchObject({ phase: "race", leg: 2, animals: { [a.id]: 0, [b.id]: 1 } });
    expect(back.view.at).toBeGreaterThan(7000);
    expect(back.view.racers[b.id].pos).toBeGreaterThan(0);
    const pos = back.view.racers[b.id].pos;
    for (let ms = 0; ms < 5000; ms += 10) {
      vi.advanceTimersByTime(10);
      back.play(0);
    }
    expect(back.view.racers[b.id].pos).toBeGreaterThan(pos + 3 * PERFECT_GAIN);
    expect(back.errors).toEqual([]);
  });
});
