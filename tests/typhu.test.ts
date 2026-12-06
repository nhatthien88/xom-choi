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
  /** Queue two dice and roll for whoever is in turn. */
  const roll = (a: number, b: number) => {
    queue.push((a - 1) / 6 + 0.01, (b - 1) / 6 + 0.01);
    game.act(view().turn, { k: "roll" });
  };
  const act = (k: string) => game.act(view().turn, { k });
  return { game, ids, view, roll, act, said, away, queue, result: () => finished };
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
    g.roll(1, 3); // p0 to Buôn Ma Thuột (4)
    let v = g.view();
    expect(v.phase).toBe("buy");
    expect(v.offer).toEqual({ sq: 4, cost: 100 });
    expect(() => g.game.act("p1", { k: "yes" })).toThrow("Chưa tới lượt bạn.");
    g.act("yes");
    v = g.view();
    expect(v.owner[4]).toBe(0);
    expect(v.players[0].cash).toBe(START_CASH - 100);
    expect(v.players[0].worth).toBe(START_CASH);
    expect(v.turn).toBe("p1");

    g.roll(1, 3); // p1 lands on it
    v = g.view();
    expect(v.players[1].cash).toBe(START_CASH - 30);
    expect(v.players[0].cash).toBe(START_CASH - 100 + 30);
    expect(v.turn).toBe("p0");
  });

  it("doubles rent for a whole colour group and lets the owner build on a second visit", () => {
    const g = solo(2);
    g.roll(5, 6); // p0 to Đà Lạt (11)
    g.act("yes");
    g.roll(1, 4); // p1 to the station (5)
    g.act("no");
    g.roll(1, 1); // p0 to Nha Trang (13), the other half of the group
    g.act("yes");
    expect(g.view().turn).toBe("p0"); // a double rolls again
    g.roll(1, 2); // p0 to Huế (16)
    g.act("no");
    g.roll(2, 4); // p1 to Đà Lạt
    let v = g.view();
    expect(v.players[1].cash).toBe(START_CASH - 2 * 50);
    expect(v.players[0].cash).toBe(START_CASH - 180 - 200 + 100);

    g.roll(6, 6); // p0 to Xuất phát
    expect(g.view().players[0].cash).toBe(START_CASH - 280 + GO_CASH);
    g.roll(5, 6); // p0 back on Đà Lạt
    v = g.view();
    expect(v.phase).toBe("build");
    expect(v.offer).toEqual({ sq: 11, cost: 90 });
    g.act("yes");
    v = g.view();
    expect(v.level[11]).toBe(1);
    expect(v.players[0].cash).toBe(START_CASH - 280 + GO_CASH - 90);
    expect(v.players[0].worth).toBe(START_CASH + GO_CASH + 100);
    g.roll(5, 6); // p1 to Phú Quốc (22)
    g.act("no");
    g.roll(1, 2); // p0 to Quán nước
    g.roll(6, 6); // p1 past Xuất phát to Cần Thơ (6)
    g.act("no");
    const before = g.view().players[1].cash;
    g.roll(2, 3); // p1 onto the house at Đà Lạt
    expect(g.view().players[1].cash).toBe(before - landRent(180, 1, true));
    expect(landRent(180, 1, true)).toBe(360);
  });

  it("sends a player to jail on the third double and lets them pay to leave", () => {
    const g = solo(2);
    g.roll(1, 1); // 2: Hà Giang
    g.act("no");
    g.roll(3, 3); // 8: Vũng Tàu
    g.act("no");
    g.roll(2, 2);
    let v = g.view();
    expect(v.players[0].pos).toBe(JAIL);
    expect(v.players[0].jail).toBe(1);
    expect(v.turn).toBe("p1");
    g.roll(1, 4); // p1 to the station
    g.act("no");

    g.roll(1, 2); // p0 fails to roll a double
    v = g.view();
    expect(v.players[0].jail).toBe(2);
    expect(v.players[0].pos).toBe(JAIL);
    g.roll(1, 5); // p1 to 11
    g.act("no");
    g.act("pay");
    v = g.view();
    expect(v.players[0].jail).toBe(0);
    expect(v.players[0].cash).toBe(START_CASH - JAIL_FINE);
    expect(v.turn).toBe("p0");
    g.roll(1, 4); // 7 -> 12, a station
    expect(g.view().offer?.sq).toBe(12);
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
    // The stub rolls 6 + 6: square 12 is a station, offered and then declined by the clock.
    expect(g.view().phase).toBe("buy");
    g.away.add("p0");
    g.game.presence!();
    vi.advanceTimersByTime(3_000);
    expect(g.view().owner[12]).toBe(-1);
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
    for (let i = 0; i < 60 && !waiting(); i++) step(bots, host.view);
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
