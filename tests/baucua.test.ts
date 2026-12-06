import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { C2S, RoomInfo, S2C } from "../shared/protocol.ts";
import { AID_XU, BET_MS, type BauCuaView, createBauCua, payout, ROUNDS, SHAKE_MS, SHOW_MS, START_XU } from "../server/games/baucua.ts";
import type { Host } from "../server/games/types.ts";
import { Lobby } from "../server/rooms.ts";

class Bot {
  room!: RoomInfo;
  view!: BauCuaView;
  chat: string[] = [];
  errors: string[] = [];
  session: { message(m: C2S): void; close(): void };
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
  host.send({ t: "pick", game: "baucua" });
  host.send({ t: "start" });
  return { lobby, bots, host };
}

/** A game outside any room, with the dice fixed by `rolls` (faces, three per round). */
function solo(ids: string[], rolls: number[]) {
  const online = new Set(ids);
  let finished: { id: string; points: number; note?: string }[] | undefined;
  const said: string[] = [];
  const host: Host = {
    update() {},
    emit() {},
    say: (t) => void said.push(t),
    online: (id) => online.has(id),
    finish: (r) => void (finished = r),
    rng: () => ((rolls.shift() ?? 0) + 0.5) / 6,
  };
  const game = createBauCua(ids.map((id) => ({ id, name: id.toUpperCase() })), host);
  return { game, online, said, view: () => game.view(ids[0]) as BauCuaView, finished: () => finished };
}

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

describe("bầu cua rules", () => {
  it("pays a stake once per die showing the face and takes it otherwise", () => {
    expect(payout([10, 0, 0, 0, 0, 0], [0, 1, 2])).toBe(10);
    expect(payout([10, 0, 0, 0, 0, 0], [0, 0, 2])).toBe(20);
    expect(payout([10, 0, 0, 0, 0, 0], [0, 0, 0])).toBe(30);
    expect(payout([10, 0, 0, 0, 0, 0], [1, 2, 3])).toBe(-10);
    expect(payout([10, 5, 0, 0, 0, 20], [1, 1, 4])).toBe(-10 + 10 - 20);
    expect(payout([0, 0, 0, 0, 0, 0], [1, 1, 4])).toBe(0);
  });

  it("settles a round, refuses bad bets and rolls as soon as everyone is done", () => {
    const g = solo(["a", "b"], [0, 0, 3]);
    g.game.act("a", { k: "bet", f: 0, n: 30 });
    g.game.act("a", { k: "bet", f: 5, n: 20 });
    g.game.act("b", { k: "bet", f: 3, n: 50 });
    g.game.act("b", { k: "bet", f: 1, n: 50 });
    expect(() => g.game.act("b", { k: "bet", f: 1, n: 1 })).toThrow("Bạn không đủ xu.");
    for (const bad of [{ k: "bet", f: 6, n: 5 }, { k: "bet", f: 0, n: -5 }, { k: "bet", f: 0, n: 1.5 }, { k: "bet", f: "0", n: 5 }, { k: "nope" }, null]) g.game.act("a", bad);
    g.game.act("stranger", { k: "bet", f: 0, n: 5 });
    expect(g.view().bets).toEqual({ a: [30, 0, 0, 0, 0, 20], b: [0, 50, 0, 50, 0, 0] });

    g.game.act("b", { k: "clear" });
    g.game.act("b", { k: "bet", f: 3, n: 50 });
    g.game.act("a", { k: "done" });
    expect(() => g.game.act("a", { k: "bet", f: 0, n: 5 })).toThrow("Bạn đã chốt cược rồi.");
    expect(g.view().phase).toBe("bet");
    expect(g.view().done).toEqual(["a"]);
    g.game.act("b", { k: "done" });
    expect(g.view().phase).toBe("shake");
    expect(g.view().dice).toBeNull();
    expect(() => g.game.act("b", { k: "clear" })).toThrow("Đã hết giờ đặt cược.");

    vi.advanceTimersByTime(SHAKE_MS);
    const v = g.view();
    expect(v.phase).toBe("show");
    expect(v.dice).toEqual([0, 0, 3]);
    expect(v.delta).toEqual({ a: 60 - 20, b: 50 });
    expect(v.xu).toEqual({ a: START_XU + 40, b: START_XU + 50 });
    expect(g.said.at(-1)).toBe("Vòng 1: Bầu, Bầu, Cá.");

    vi.advanceTimersByTime(SHOW_MS);
    expect(g.view()).toMatchObject({ phase: "bet", round: 2, dice: null, delta: null, done: [], bets: { a: [0, 0, 0, 0, 0, 0] } });
  });

  it("gives a broke player a few xu to keep playing", () => {
    const g = solo(["a", "b"], [1, 1, 1]);
    g.game.act("a", { k: "bet", f: 0, n: START_XU });
    g.game.act("a", { k: "done" });
    g.game.act("b", { k: "done" });
    vi.advanceTimersByTime(SHAKE_MS);
    expect(g.view().xu.a).toBe(0);
    vi.advanceTimersByTime(SHOW_MS);
    expect(g.view().xu.a).toBe(AID_XU);
    expect(g.said.at(-1)).toMatch(/^A hết xu/);
  });

  it("waits the full time for players who are present and only briefly for those away", () => {
    const g = solo(["a", "b"], []);
    expect(g.view().left).toBe(BET_MS);
    g.game.act("a", { k: "done" });
    g.online.delete("b");
    g.game.presence!();
    expect(g.view().left).toBe(3000);
    vi.advanceTimersByTime(3000);
    expect(g.view().phase).toBe("shake");
    g.online.delete("a");
    vi.advanceTimersByTime(SHAKE_MS + SHOW_MS);
    expect(g.view()).toMatchObject({ phase: "bet", round: 2, left: 3000 });
  });
});

describe("bầu cua in a room", () => {
  it.each([2, 5, 8])("plays a whole game with %i players and ranks them by xu", (n) => {
    const { bots, host } = table(n);
    expect(host.room.playing).toBe(true);
    for (let round = 1; round <= ROUNDS; round++) {
      expect(host.view).toMatchObject({ phase: "bet", round, rounds: ROUNDS });
      const before = { ...host.view.xu };
      bots.forEach((b, i) => {
        // Everyone sees the same open table.
        expect(b.view).toEqual(host.view);
        const stake = Math.min(10 + 5 * i, b.view.xu[b.id]);
        b.act({ k: "bet", f: (i + round) % 6, n: stake });
        if (i % 2) b.act({ k: "done" });
      });
      // The players who did not press done are waited for until the time runs out.
      expect(host.view.phase).toBe("bet");
      vi.advanceTimersByTime(BET_MS);
      expect(host.view.phase).toBe("shake");
      vi.advanceTimersByTime(SHAKE_MS);
      const v = host.view;
      expect(v.phase).toBe("show");
      expect(v.dice).toHaveLength(3);
      for (const b of bots) {
        expect(v.delta![b.id]).toBe(payout(v.bets[b.id], v.dice!));
        expect(v.xu[b.id]).toBe(before[b.id] + v.delta![b.id]);
        expect(v.xu[b.id]).toBeGreaterThanOrEqual(0);
      }
      expect(host.room.playing).toBe(true);
      vi.advanceTimersByTime(SHOW_MS);
    }
    const v = host.view;
    expect(host.room.playing).toBe(false);
    expect(v.phase).toBe("over");
    const xus = v.result!.map((r) => v.xu[r.id]);
    // Equal xu share a rank.
    expect(v.result!.map((r) => r.points)).toEqual(xus.map((x) => xus.filter((o) => o < x).length));
    expect(xus).toEqual([...xus].sort((a, b) => b - a));
    expect(v.result![0].note).toBe(`${xus[0]} xu`);
    expect(host.room.players.reduce((s, p) => s + p.score, 0)).toBe(v.result!.reduce((s, r) => s + r.points, 0));
    host.act({ k: "bet", f: 0, n: 5 });
    expect(host.view).toEqual(v);
  });

  it("runs to the end on timers alone", () => {
    const { host } = table(3);
    vi.advanceTimersByTime(ROUNDS * (BET_MS + SHAKE_MS + SHOW_MS));
    expect(host.room.playing).toBe(false);
    expect(Object.values(host.view.xu)).toEqual([START_XU, START_XU, START_XU]);
  });

  it("does not wait for a player who dropped, and shows them the table when they come back", () => {
    const { lobby, bots, host } = table(3);
    const [, b, c] = bots;
    c.act({ k: "bet", f: 2, n: 25 });
    c.session.close();
    host.act({ k: "bet", f: 0, n: 10 });
    host.act({ k: "done" });
    expect(host.view.phase).toBe("bet");
    b.act({ k: "done" });
    expect(host.view.phase).toBe("shake");

    const back = new Bot(lobby, "P2", c.token);
    back.send({ t: "join", name: "P2", token: c.token, code: host.room.code });
    expect(back.id).toBe(c.id);
    expect(back.view).toEqual(host.view);
    expect(back.view.bets[c.id]).toEqual([0, 0, 25, 0, 0, 0]);
    back.act({ k: "bet", f: 2, n: 5 });
    expect(back.errors.at(-1)).toBe("Đã hết giờ đặt cược.");

    vi.advanceTimersByTime(SHAKE_MS);
    expect(back.view.phase).toBe("show");
    expect(back.view.xu[c.id]).toBe(START_XU + payout([0, 0, 25, 0, 0, 0], back.view.dice!));
    vi.advanceTimersByTime(SHOW_MS);
    expect(back.view).toMatchObject({ phase: "bet", round: 2, left: BET_MS });
  });
});
