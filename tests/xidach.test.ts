import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { C2S, RoomInfo, S2C } from "../shared/protocol.ts";
import { AID_CHIPS, BET_MS, compare, createXiDach, DEALER_MS, kind, PLAY_MS, points, settle, SHOW_MS, START_CHIPS, type XiDachView } from "../server/games/xidach.ts";
import type { Host } from "../server/games/types.ts";
import { Lobby } from "../server/rooms.ts";

// "As" = ace of spades, "10h" = ten of hearts. Ranks A..K = 0..12, suits s c d h.
const R = ["A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"];
const card = (s: string) => R.indexOf(s.slice(0, -1)) * 4 + "scdh".indexOf(s.slice(-1));
const h = (s: string) => s.split(" ").map(card);

class Bot {
  room!: RoomInfo;
  view!: XiDachView;
  errors: string[] = [];
  session: { message(m: C2S): void; close(): void };
  constructor(readonly lobby: Lobby, readonly name: string, readonly token = `token-${name}`) {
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
  act(a: unknown) {
    this.send({ t: "act", a });
  }
  get id() {
    return this.room.you;
  }
  get seat() {
    return this.view.seats.find((s) => s.id === this.id)!;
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
  host.send({ t: "pick", game: "xidach" });
  host.send({ t: "start" });
  return { bots, host };
}


/** An rng that makes the deal hand out `top` first (in pop order), then the rest of the deck. */
function rigged(top: number[]) {
  const want = [...Array(52).keys()].filter((c) => !top.includes(c)).concat([...top].reverse());
  const a = [...Array(52).keys()];
  const rolls: number[] = [];
  for (let i = 51; i > 0; i--) {
    const j = a.indexOf(want[i]);
    rolls.push((j + 0.5) / (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return () => rolls.shift() ?? 0.9999;
}

function rig(ids: string[], top: string) {
  const host: Host = { update() {}, emit() {}, say() {}, online: () => true, finish() {}, rng: rigged(h(top)) };
  const g = createXiDach(ids.map((id) => ({ id, name: id })), host);
  const bet = (id: string, n: number) => {
    g.act(id, { k: "bet", n });
    g.act(id, { k: "ready" });
  };
  return { g, bet, v: (id = ids[0]) => g.view(id) as XiDachView };
}

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

describe("xì dách rules", () => {
  it("counts aces 1/10/11 with 2 cards, 1/10 with 3, 1 with 4–5", () => {
    expect(points(h("As 9h"))).toBe(20);
    expect(points(h("As 5h"))).toBe(16);
    expect(points(h("As Kh"))).toBe(21);
    expect(points(h("As Ah"))).toBe(21);
    expect(points(h("As 5h 6d"))).toBe(21);
    expect(points(h("As 5h 9d"))).toBe(15);
    expect(points(h("As 2h 3d 4c"))).toBe(10);
    expect(points(h("Kh Qd 5s"))).toBe(25);
  });

  it("names the hands", () => {
    expect(kind(h("As Ah"))).toBe("xiban");
    expect(kind(h("Js Ah"))).toBe("xidach");
    expect(kind(h("10s Ah"))).toBe("xidach");
    expect(kind(h("9s Ah"))).toBe("normal");
    expect(kind(h("2s 3h 4d 5c 6s"))).toBe("ngulinh");
    expect(kind(h("2s 3h 4d 5c Ks"))).toBe("quac");
    expect(kind(h("Ks 5h"))).toBe("non");
    expect(kind(h("Ks 9h 5d"))).toBe("quac");
  });

  it("compares hands against the dealer and pays specials double", () => {
    expect(compare(h("As Ah"), h("Js Ah"))).toBe(1);
    expect(compare(h("Js Ah"), h("Qs Ad"))).toBe(0);
    expect(compare(h("2s 3h 4d 5c 6s"), h("Ks Qh"))).toBe(1);
    expect(compare(h("2s 3h 4d 5c 6s"), h("2h 3s 4c 5d 7s"))).toBe(1);
    expect(compare(h("Ks 9h"), h("Ks 8h"))).toBe(1);
    expect(compare(h("Ks 8h"), h("Kd 8d"))).toBe(0);
    expect(compare(h("Ks 8h 9d"), h("Kd Qd 5s"))).toBe(0);
    expect(compare(h("Ks 8h 9d"), h("Kd 7d"))).toBe(-1);
    expect(compare(h("Ks 7h"), h("Kd Qd 5s"))).toBe(1);
    expect(settle(h("Js Ah"), h("Ks 7h"), 50)).toBe(100);
    expect(settle(h("Ks 7h"), h("Js Ah"), 50)).toBe(-100);
    expect(settle(h("Ks 9h"), h("Ks 7h"), 50)).toBe(50);
    expect(settle(h("Ks 6h"), h("Ks 7h"), 50)).toBe(-50);
  });
});

describe("xì dách game", () => {
  it("plays a fixed deck: no non standing, bets settle on a flip", () => {
    // An rng near 1 leaves the deck unshuffled, so cards come off the top: K♥ K♦ K♣ K♠ Q♥ …
    const host: Host = { update() {}, emit() {}, say() {}, online: () => true, finish() {}, rng: () => 0.9999 };
    const g = createXiDach([{ id: "a", name: "A" }, { id: "b", name: "B" }], host);
    const v = () => g.view("b") as XiDachView;
    expect(v()).toMatchObject({ phase: "bet", dealer: "a", round: 1, rounds: 4 });
    expect(() => g.act("a", { k: "bet", n: 10 })).toThrow("Nhà cái không đặt cược.");
    expect(() => g.act("b", { k: "bet", n: 2000 })).toThrow("Bạn không đủ chip.");
    g.act("b", { k: "bet", n: 100 });
    g.act("b", { k: "ready" });
    expect(v()).toMatchObject({ phase: "play", turn: "b" });
    expect(v().seats[1].cards).toEqual([card("Kh"), card("Kc")]);
    // b cannot see the dealer's cards yet.
    expect(v().seats[0].cards).toEqual([null, null]);
    expect(() => g.act("a", { k: "hit" })).toThrow("Chưa tới lượt bạn.");
    g.act("b", { k: "stand" });
    expect(v()).toMatchObject({ phase: "dealer", turn: "a" });
    expect(() => g.act("b", { k: "reveal", id: "b" })).toThrow("Chỉ nhà cái mới được lật bài.");
    g.act("a", { k: "reveal", id: "b" });
    expect(v().phase).toBe("show");
    expect(v().seats[0].cards).toEqual([card("Kd"), card("Ks")]);
    expect(v().seats[1].delta).toBe(0);
    vi.advanceTimersByTime(SHOW_MS);
    expect(v()).toMatchObject({ phase: "bet", dealer: "b", round: 2 });
  });

  it("never takes more chips than a loser holds", () => {
    // Unshuffled deck: b, c and the dealer a all hold 20; a hits a queen, goes bust and cannot cover both bets.
    const host: Host = { update() {}, emit() {}, say() {}, online: () => true, finish() {}, rng: () => 0.9999 };
    const g = createXiDach(["a", "b", "c"].map((id) => ({ id, name: id })), host);
    const v = () => g.view("a") as XiDachView;
    g.act("b", { k: "bet", n: 1000 });
    g.act("b", { k: "ready" });
    g.act("c", { k: "bet", n: 1000 });
    g.act("c", { k: "ready" });
    g.act("b", { k: "stand" });
    g.act("c", { k: "stand" });
    g.act("a", { k: "hit" });
    expect(v().phase).toBe("show");
    expect(v().chips).toEqual({ a: 0, b: 2000, c: 1000 });
    expect(Object.values(v().chips).reduce((s, c) => s + c, 0)).toBe(3 * START_CHIPS);
  });

  it("ends a player's turn on a bust and keeps the cards face down", () => {
    // Deal order b, c, a: b K Q, c 9 8, dealer 10 9; b then draws a 5.
    const { g, bet, v } = rig(["a", "b", "c"], "Kc 9c 10c Qc 8c 9d 5c");
    bet("b", 10);
    bet("c", 10);
    expect(v().turn).toBe("b");
    g.act("b", { k: "hit" });
    expect(v("b").seats[1]).toMatchObject({ kind: "quac", points: 25, stood: true });
    expect(v()).toMatchObject({ phase: "play", turn: "c" });
    expect(v("c").seats[1].cards).toEqual([null, null, null]);
    g.act("c", { k: "stand" });
    g.act("a", { k: "reveal", all: true });
    expect(v().seats[1].delta).toBe(-10);
  });

  it("pays a xì bàn at the deal only when the dealer flips, losers first", () => {
    // b xì bàn, c K 7, dealer K 9.
    const { g, bet, v } = rig(["a", "b", "c"], "As Kc Kd Ah 7c 9d");
    v().chips.a = 30;
    bet("b", 20);
    bet("c", 20);
    expect(v("c").seats[1]).toMatchObject({ kind: "xiban", stood: true, done: false });
    expect(v("c").seats[1].cards).toEqual(h("As Ah"));
    expect(v()).toMatchObject({ phase: "play", turn: "c" });
    g.act("c", { k: "stand" });
    g.act("a", { k: "reveal", all: true });
    expect(v().seats.map((s) => s.delta)).toEqual([-20, 40, -20]);
    expect(v().chips).toMatchObject({ a: 10, b: 1040, c: 980 });
  });

  it("collects from losers first when the dealer has xì dách", () => {
    // b xì bàn beats the dealer's xì dách, c K 7 loses double.
    const { bet, v } = rig(["a", "b", "c"], "As Kc Ad Ah 7c Kd");
    v().chips.a = 10;
    bet("b", 20);
    bet("c", 20);
    expect(v().phase).toBe("show");
    expect(v().seats.map((s) => s.delta)).toEqual([0, 40, -40]);
    expect(v().chips.a).toBe(10);
  });

  it("tops up anyone below the minimum bet", () => {
    const { g, bet, v } = rig(["a", "b"], "Kc Kd Qc Qd");
    bet("b", 10);
    g.act("b", { k: "stand" });
    g.act("a", { k: "reveal", all: true });
    v().chips.a = 5;
    vi.advanceTimersByTime(SHOW_MS);
    expect(v()).toMatchObject({ round: 2, phase: "bet" });
    expect(v().chips.a).toBe(AID_CHIPS);
  });

  it("hides face-down cards, rotates the dealer, keeps chips balanced and ends", () => {
    const { bots, host } = table(4);
    for (let round = 1; round <= 8; round++) {
      const dealer = host.view.dealer;
      expect(dealer).toBe(host.view.order[(round - 1) % 4]);
      for (const b of bots) if (b.id !== dealer) {
        b.act({ k: "bet", n: 10 });
        b.act({ k: "ready" });
      }
      for (let guard = 0; guard < 40 && (host.view.phase === "play" || host.view.phase === "dealer"); guard++) {
        const turn = bots.find((b) => b.id === host.view.turn)!;
        for (const b of bots) {
          for (const s of b.view.seats) {
            if (s.id === b.id || s.done) continue;
            if (s.id === dealer && b.view.seats.some((o) => o.done && o.id !== dealer && o.kind !== "xiban" && o.kind !== "xidach")) continue;
            // Xì bàn / xì dách at the deal lie open for everyone.
            if (s.kind === "xiban" || s.kind === "xidach") continue;
            expect(s.cards.every((c) => c === null)).toBe(true);
            expect(s.kind).toBeUndefined();
          }
        }
        const me = turn.seat;
        const pts = me.points!;
        if (pts < 16 && me.cards.length < 5) {
          if (turn.id !== dealer) {
            turn.act({ k: "stand" });
            expect(turn.errors.at(-1)).toMatch("non");
          }
          turn.act({ k: "hit" });
        } else if (turn.id === dealer) {
          const first = turn.view.seats.find((s) => s.id !== dealer && !s.done);
          if (first) turn.act({ k: "reveal", id: first.id });
          if (turn.view.phase === "dealer") turn.act({ k: "reveal", all: true });
        } else turn.act({ k: "stand" });
      }
      const v = host.view;
      expect(v.phase).toBe("show");
      expect(v.seats.every((s) => s.cards.every((c) => c !== null))).toBe(true);
      expect(v.seats.reduce((s, x) => s + (x.delta ?? 0), 0)).toBe(0);
      expect(Object.values(v.chips).reduce((s, c) => s + c, 0)).toBe(4 * START_CHIPS);
      vi.advanceTimersByTime(SHOW_MS);
    }
    expect(host.room.playing).toBe(false);
    expect(host.view.phase).toBe("over");
    expect(host.view.result).toHaveLength(4);
  });

  it("runs to the end on timers alone", () => {
    const { host } = table(3);
    vi.advanceTimersByTime(6 * (BET_MS + 2 * PLAY_MS + DEALER_MS + SHOW_MS));
    expect(host.room.playing).toBe(false);
    expect(Object.values(host.view.chips).reduce((s, c) => s + c, 0)).toBe(3 * START_CHIPS);
  });
});
