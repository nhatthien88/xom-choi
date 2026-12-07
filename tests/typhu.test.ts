import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { C2S, RoomInfo, S2C } from "../shared/protocol.ts";
import { BOARD, CARDS, GO_CASH, JAIL, JAIL_FINE, landRent, ROUNDS, START_CASH, stationRent } from "../server/games/typhu-board.ts";
import { createTyPhu, type TyPhuView } from "../server/games/typhu.ts";
import type { Host } from "../server/games/types.ts";
import { Lobby } from "../server/rooms.ts";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

/** A game on its own, with the dice decided by the test. */
function solo(n: number, seed = 0) {
  let x = seed;
  const seeded = () => {
    x = (x + 0x6d2b79f5) | 0;
    let t = Math.imul(x ^ (x >>> 15), 1 | x);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const queue: number[] = [];
  const said: string[] = [];
  let finished: { id: string; points: number; note?: string }[] | null = null;
  const away = new Set<string>();
  const host: Host = {
    update() {},
    emit() {},
    say: (t) => void said.push(t),
    online: (id) => !away.has(id),
    finish: (r) => void (finished = r),
    rng: () => (queue.length ? queue.shift()! : seed ? seeded() : 0.99),
  };
  const ids = [...Array(n)].map((_, i) => `p${i}`);
  const game = createTyPhu(ids.map((id) => ({ id, name: id.toUpperCase() })), host);
  const view = () => game.view(ids[0]) as TyPhuView;
  /** Queue the die and roll for whoever is in turn. */
  const roll = (v: number) => {
    queue.push((v - 1) / 6 + 0.01);
    game.act(view().turn, { k: "roll" });
  };
  const act = (k: string) => game.act(view().turn, { k });
  /** Roll and turn down whatever is offered. */
  const walk = (...vs: number[]) => {
    for (const v of vs) {
      roll(v);
      if (view().phase !== "roll") act("no");
    }
  };
  return { game, ids, view, roll, act, walk, said, away, queue, result: () => finished };
}

describe("cờ tỷ phú rules", () => {
  it("has a board that can be walked and decks of cards that point at real squares", () => {
    expect(BOARD).toHaveLength(28);
    expect(BOARD[JAIL].kind).toBe("jail");
    const groups = new Map<number, number>();
    for (const s of BOARD) if (s.kind === "land") groups.set(s.group, (groups.get(s.group) ?? 0) + 1);
    expect([...groups.values()]).toEqual(Array(8).fill(2));
    for (const c of [...CARDS.cohoi, ...CARDS.khivan]) if (c.fx.k === "goto") expect(c.fx.sq).toBeGreaterThanOrEqual(0);
    expect(landRent(100, 0, false)).toBe(30);
    expect(landRent(400, 3, true)).toBe(2800);
    expect([1, 2, 3, 4].map(stationRent)).toEqual([50, 100, 200, 400]);
  });

  it("offers an empty land, sells it, and charges the next visitor rent", () => {
    const g = solo(2);
    g.roll(4); // p0 to Buôn Ma Thuột (4)
    let v = g.view();
    expect(v.dice).toMatchObject({ by: "p0", v: 4 });
    expect(v.phase).toBe("buy");
    expect(v.offer).toEqual({ sq: 4, cost: 100 });
    expect(() => g.game.act("p1", { k: "yes" })).toThrow("Chưa tới lượt bạn.");
    g.act("yes");
    v = g.view();
    expect(v.owner[4]).toBe(0);
    expect(v.players[0].cash).toBe(START_CASH - 100);
    expect(v.players[0].worth).toBe(START_CASH);
    expect(v.turn).toBe("p1");

    g.roll(4); // p1 lands on it
    v = g.view();
    expect(v.players[1].cash).toBe(START_CASH - 30);
    expect(v.players[0].cash).toBe(START_CASH - 100 + 30);
    expect(v.phase).toBe("buyback");
    expect(v.offer).toEqual({ sq: 4, cost: 150 });
    g.act("no");
    v = g.view();
    expect(v.owner[4]).toBe(0);
    expect(v.turn).toBe("p0");
  });

  it("lets a visitor buy a rival's land at one and a half times land and houses, but never a hotel or a station", () => {
    const g = solo(2);
    g.roll(4); // p0 buys Buôn Ma Thuột (4)
    g.act("yes");
    g.roll(4); // p1 pays rent there and buys it off p0
    let v = g.view();
    expect(v.offer).toEqual({ sq: 4, cost: 150 });
    g.act("yes");
    v = g.view();
    expect(v.owner[4]).toBe(1);
    expect(v.players[1].cash).toBe(START_CASH - 30 - 150);
    expect(v.players[0].cash).toBe(START_CASH - 100 + 30 + 150);
    expect(v.players[0].worth).toBe(START_CASH + 80);
    expect(g.said.join()).toBe("");

    const h = solo(2);
    h.roll(4);
    h.act("yes");
    const view = h.view();
    view.level[4] = 3; // as if p0 had built a hotel
    h.roll(4);
    expect(h.view().phase).toBe("roll");
    expect(h.view().owner[4]).toBe(0);

    const k = solo(2);
    k.roll(5); // p0 buys Ga Lào Cai (5)
    k.act("yes");
    k.roll(5);
    expect(k.view().phase).toBe("roll");
    expect(k.view().owner[5]).toBe(0);
  });

  it("rolls a single die and never gives another roll, not even for a 6", () => {
    const g = solo(2);
    g.walk(6); // p0 to Cần Thơ (6)
    expect(g.view().players[0].pos).toBe(6);
    expect(g.view().turn).toBe("p1");
    g.walk(6, 6); // p1 to 6, p0 to the station at 12
    expect(g.view().players.map((p) => p.pos)).toEqual([12, 6]);
    expect(g.view().turn).toBe("p1");
  });

  it("doubles rent for a whole colour group and lets the owner build on a second visit", () => {
    const g = solo(2);
    g.roll(4); // p0 to Buôn Ma Thuột (4)
    g.act("yes");
    g.walk(1); // p1 to Cà Mau
    g.roll(2); // p0 to Cần Thơ (6), the other half of the group
    g.act("yes");
    g.roll(3); // p1 to Buôn Ma Thuột
    let v = g.view();
    expect(v.players[1].cash).toBe(START_CASH - 2 * 30);
    expect(v.players[0].cash).toBe(START_CASH - 100 - 120 + 60);
    g.act("no");

    // p0 goes round the board past Xuất phát while p1 walks on quiet squares.
    for (const [a, b] of [[6, 1], [2, 2], [6, 1], [2, 1], [2, 2], [4, 1]]) g.walk(a, b);
    v = g.view();
    expect(v.players[0].pos).toBe(0);
    expect(v.players[0].cash).toBe(START_CASH - 160 + GO_CASH);
    g.roll(4); // p0 back on Buôn Ma Thuột
    v = g.view();
    expect(v.phase).toBe("build");
    expect(v.offer).toEqual({ sq: 4, cost: 50 });
    g.act("yes");
    v = g.view();
    expect(v.level[4]).toBe(1);
    expect(v.players[0].cash).toBe(START_CASH - 160 + GO_CASH - 50);
    expect(v.players[0].worth).toBe(START_CASH + 60 + GO_CASH);
    expect(landRent(100, 1, true)).toBe(200);
  });

  /** p0 walks onto Vào tù (21) while p1 walks on quiet squares. */
  function jailed() {
    const g = solo(2);
    g.walk(6, 1, 6, 1, 6, 2, 3); // p0: 6, 12, 18, 21; p1: 1, 2, 4
    const v = g.view();
    expect(v.players[0].pos).toBe(JAIL);
    expect(v.players[0].jail).toBe(1);
    expect(v.turn).toBe("p1");
    g.walk(1); // p1 to the station at 5
    return g;
  }

  it("lets a jailed player out on a 6 and keeps them in on anything else", () => {
    const g = jailed();
    g.roll(5);
    let v = g.view();
    expect(v.players[0].jail).toBe(2);
    expect(v.players[0].pos).toBe(JAIL);
    expect(v.log.at(-1)!.text).toBe("P0 không đổ được 6, ở lại trong tù.");
    g.walk(2); // p1 to 7, visiting
    expect(g.view().players[1].jail).toBe(0);
    g.roll(6);
    v = g.view();
    expect(v.players[0].jail).toBe(0);
    expect(v.players[0].pos).toBe(13);
    expect(v.offer?.sq).toBe(13);
    expect(v.log.some((l) => l.text === "P0 đổ được 6 và ra tù.")).toBe(true);
    expect(v.players[0].cash).toBe(START_CASH);
  });

  it("lets a jailed player pay to leave, and makes them pay after the third try", () => {
    let g = jailed();
    g.act("pay");
    let v = g.view();
    expect(v.players[0].jail).toBe(0);
    expect(v.players[0].cash).toBe(START_CASH - JAIL_FINE);
    expect(v.turn).toBe("p0");
    g.roll(4); // 7 -> 11
    expect(g.view().offer?.sq).toBe(11);

    g = jailed();
    g.walk(1, 1, 2, 1); // two misses for p0, p1 to 6 and 7
    expect(g.view().players[0].jail).toBe(3);
    g.roll(5); // third miss: pays and moves on
    v = g.view();
    expect(v.players[0].jail).toBe(0);
    expect(v.players[0].cash).toBe(START_CASH - JAIL_FINE);
    expect(v.players[0].pos).toBe(12);
    expect(v.offer?.sq).toBe(12);
  });

  it("sells a debtor's buildings and land at half price and removes whoever still cannot pay", () => {
    // Play seeded games with players who buy everything until one of them goes broke.
    for (let seed = 1; seed < 50; seed++) {
      const g = solo(4, seed);
      let v = g.view();
      for (let i = 0; i < 3000 && !g.result() && v.players.every((p) => !p.out); i++) {
        g.act(v.phase === "roll" ? "roll" : "yes");
        v = g.view();
      }
      const broke = v.players.findIndex((p) => p.out);
      if (broke < 0) continue;
      expect(v.players[broke].cash).toBe(0);
      expect(v.players[broke].worth).toBe(0);
      expect(v.owner).not.toContain(broke);
      expect(v.log.some((l) => l.text.includes("phải bán"))).toBe(true);
      expect(g.said.at(-1)).toBe(`P${broke} đã phá sản và bị loại.`);
      expect(v.turn).not.toBe(`p${broke}`);
      // The rest play on; the bankrupt player ends up last.
      for (let i = 0; i < 3000 && !g.result(); i++) g.act(g.view().phase === "roll" ? "roll" : "yes");
      expect(g.result()!.at(-1)).toMatchObject({ id: `p${broke}`, points: 0, note: "phá sản" });
      return;
    }
    throw new Error("no bankruptcy in 50 games");
  });

  it("rolls for a player who lets the clock run out and hurries when they are away", () => {
    const g = solo(2);
    vi.advanceTimersByTime(29_000);
    expect(g.view().dice).toBeNull();
    vi.advanceTimersByTime(1_000);
    expect(g.view().dice?.by).toBe("p0");
    // The stub rolls a 6: Cần Thơ, offered and then declined by the clock.
    expect(g.view().offer?.sq).toBe(6);
    g.away.add("p0");
    g.game.presence!();
    vi.advanceTimersByTime(3_000);
    expect(g.view().owner[6]).toBe(-1);
  });
});

class Bot {
  room!: RoomInfo;
  view!: TyPhuView;
  errors: string[] = [];
  session: { message(m: C2S): void; close(): void };
  constructor(lobby: Lobby, readonly name: string, readonly token = `token-${name}`) {
    this.session = lobby.connect({ send: (m) => this.on(m), close: () => {} });
  }
  on(m: S2C) {
    if (m.t === "room") this.room = m.room;
    else if (m.t === "state") this.view = m.view;
    else if (m.t === "err") this.errors.push(m.msg);
  }
  send(m: C2S) {
    this.session.message(m);
  }
  get id() {
    return this.room.you;
  }
}

function table(n: number) {
  const lobby = new Lobby();
  const host = new Bot(lobby, "P0");
  host.send({ t: "create", name: "P0", token: host.token });
  const bots = [host];
  for (let i = 1; i < n; i++) {
    const b = new Bot(lobby, `P${i}`);
    b.send({ t: "join", name: b.name, token: b.token, code: host.room.code });
    bots.push(b);
  }
  host.send({ t: "pick", game: "typhu" });
  host.send({ t: "start" });
  return { lobby, bots, host };
}

function step(bots: Bot[], v: TyPhuView) {
  const me = bots.find((b) => b.id === v.turn)!;
  const p = v.players[v.order.indexOf(v.turn)];
  if (v.phase !== "roll") me.send({ t: "act", a: { k: "yes" } });
  else if (p.jail && p.pass) me.send({ t: "act", a: { k: "pass" } });
  else me.send({ t: "act", a: { k: "roll" } });
}

describe("cờ tỷ phú in a room", () => {
  it.each([2, 3, 4, 5, 6])("plays a whole game with %i players", (n) => {
    const { bots, host } = table(n);
    expect(host.room.playing).toBe(true);
    let steps = 0;
    for (; steps < 5000 && host.room.playing; steps++) {
      const v = host.view;
      for (const p of v.players) expect(p.cash).toBeGreaterThanOrEqual(0);
      expect(v.round).toBeLessThanOrEqual(ROUNDS[n]);
      for (const b of bots) expect(b.view).toEqual(v);
      step(bots, v);
    }
    expect(host.room.playing).toBe(false);
    const v = host.view;
    const result = v.result!;
    expect(result.map((r) => r.points)).toEqual([...Array(n).keys()].reverse());
    expect(new Set(result.map((r) => r.id))).toEqual(new Set(v.order));
    const alive = v.players.filter((p) => !p.out);
    expect(alive.length === 1 || v.round === ROUNDS[n]).toBe(true);
    // Whoever is still in the game ranks above everyone who went bankrupt, richest first.
    const ranked = result.map((r) => v.players.find((p) => p.id === r.id)!);
    expect(ranked.slice(0, alive.length).every((p) => !p.out)).toBe(true);
    const worths = ranked.slice(0, alive.length).map((p) => p.worth);
    expect(worths).toEqual([...worths].sort((a, b) => b - a));
    expect(host.room.players.reduce((s, p) => s + p.score, 0)).toBe((n * (n - 1)) / 2);
    // Short enough for one sitting: the number of decisions stays bounded.
    expect(steps).toBeLessThan(n * ROUNDS[n] * 4);
  });

  it("shows a player who reconnects the same game and plays for them while they are gone", () => {
    const { lobby, bots, host } = table(3);
    for (let i = 0; i < 12; i++) step(bots, host.view);
    const gone = bots[1];
    gone.session.close();
    const waiting = () => host.view.turn === gone.id && host.view.phase === "roll";
    for (let i = 0; i < 60 && !waiting(); i++) {
      // Their pending offer runs out on its own.
      if (host.view.turn === gone.id) vi.advanceTimersByTime(3_000);
      else step(bots, host.view);
    }
    expect(waiting()).toBe(true);
    const rolls = host.view.dice!.n;
    vi.advanceTimersByTime(3_000);
    expect(host.view.dice!.n).toBe(rolls + 1);
    vi.advanceTimersByTime(3_000);

    const back = new Bot(lobby, "P1", gone.token);
    back.send({ t: "join", name: "P1", token: gone.token, code: host.room.code });
    expect(back.id).toBe(gone.id);
    expect({ ...back.view, left: 0 }).toEqual({ ...host.view, left: 0 });
    expect(back.view.left).toBeGreaterThan(0);
    expect(back.view.players[1].id).toBe(back.id);
  });

  it("refuses a move out of turn and a purchase nobody was offered", () => {
    const { bots, host } = table(2);
    const other = bots.find((b) => b.id !== host.view.turn)!;
    other.send({ t: "act", a: { k: "roll" } });
    expect(other.errors.at(-1)).toBe("Chưa tới lượt bạn.");
    const me = bots.find((b) => b.id === host.view.turn)!;
    me.send({ t: "act", a: { k: "yes" } });
    expect(host.view.dice).toBeNull();
    expect(host.view.owner.every((o) => o === -1)).toBe(true);
  });
});
