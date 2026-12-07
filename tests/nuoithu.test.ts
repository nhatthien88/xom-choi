import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { C2S, RoomInfo, S2C } from "../shared/protocol.ts";
import {
  BOWL_SPEED,
  CATCH_MS,
  CHOOSE_MS,
  DAYS,
  EGG_MS,
  ENDINGS,
  HATCH_MS,
  MEMORY_MS,
  MEMORY_PEEK_MS,
  MINI_END_MS,
  MINI_VUI,
  type NuoiThuView,
  PAIRS,
  PLAY_BASE_MS,
  PLAY_STEP_MS,
  type Pick,
  START,
  type Stats,
  TICK_MS,
  cleanPetName,
  createNuoiThu,
  endingOf,
  needsOf,
  pickWant,
  resolve,
} from "../server/games/nuoithu.ts";
import { AWAY_MS, type Host } from "../server/games/types.ts";
import { Lobby } from "../server/rooms.ts";

class Bot {
  room!: RoomInfo;
  view!: NuoiThuView;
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
  const lobby = new Lobby({ allGames: true });
  const host = new Bot(lobby, "P0");
  host.send({ t: "create", name: "P0", token: host.token });
  const bots = [host];
  for (let i = 1; i < n; i++) {
    const b = new Bot(lobby, `P${i}`);
    b.send({ t: "join", name: b.name, token: b.token, code: host.room.code });
    bots.push(b);
  }
  host.send({ t: "pick", game: "nuoithu" });
  host.send({ t: "start" });
  return { lobby, bots, host };
}

/** A game outside any room. `rolls` feeds the random numbers; after that every roll is 0.5, which means no random events. */
function solo(ids: string[], rolls: number[] = []) {
  const online = new Set(ids);
  let finished: { id: string; points: number; note?: string }[] | undefined;
  let quiet = false;
  const said: string[] = [];
  const host: Host = {
    update() {},
    emit() {},
    say: (t) => void said.push(t),
    online: (id) => online.has(id),
    finish: (r, o) => {
      finished = r;
      quiet = !!o?.quiet;
    },
    rng: () => rolls.shift() ?? 0.5,
  };
  const game = createNuoiThu(ids.map((id) => ({ id, name: id.toUpperCase() })), host);
  const view = (id = ids[0]) => game.view(id) as NuoiThuView;
  /** Everyone strokes the pet until `stop` holds. */
  const until = (stop: (v: NuoiThuView) => boolean) => {
    for (let i = 0; i < 20_000 && !stop(view()); i++) {
      if (view().phase === "choose" && online.size) for (const id of online) game.act(id, { k: "pick", a: "pet" });
      else vi.advanceTimersByTime(100);
    }
    expect(stop(view())).toBe(true);
  };
  const hatch = () => {
    for (const id of ids) game.act(id, { k: "egg", i: 0 });
    vi.advanceTimersByTime(HATCH_MS);
  };
  return { game, online, said, view, until, hatch, finished: () => finished, quiet: () => quiet };
}

const S = (no: number, sach: number, vui: number, khoe: number): Stats => ({ no, sach, vui, khoe });

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

describe("nuôi thú chung rules", () => {
  it("rewards two different jobs the pet both needs", () => {
    const out = resolve(S(40, 40, 80, 80), { a: "feed", food: "ca" }, null, [{ a: "feed", food: "ca" }, { a: "bath" }]);
    expect(out.tags).toEqual(["chiaviec"]);
    expect(out.bond).toBe(2);
    // Fed its favourite (+26, +8) and bathed (+30), then +4 on everything for the teamwork.
    expect(out.after).toEqual(S(40 + 26 + 8 + 4, 40 + 30 + 4, 80 + 6 + 4, 80 + 4));
    expect(out.notes[0]).toMatch(/^Chia việc khéo/);
  });

  it("rewards everyone giving exactly what the pet asks for", () => {
    const out = resolve(S(40, 70, 50, 70), { a: "feed", food: "banh" }, null, [{ a: "feed", food: "banh" }, { a: "feed", food: "banh" }]);
    expect(out.tags).toEqual(["hieube"]);
    expect(out.bond).toBe(2);
    expect(out.after).toEqual(S(40 + 39, 70, 60, 70));
    expect(resolve(S(70, 30, 50, 70), { a: "bath" }, null, [{ a: "bath" }, { a: "bath" }]).tags).toEqual(["hieube"]);
  });

  it("wastes doubled care the pet did not ask for", () => {
    const fed = resolve(S(50, 50, 50, 50), { a: "bath" }, null, [{ a: "feed", food: "ca" }, { a: "feed", food: "carot" }]);
    expect(fed.tags).toEqual(["langphi"]);
    expect(fed.overfed).toBe(true);
    expect(fed.bond).toBe(0);
    expect(fed.after).toEqual(S(76, 50, 50, 40));
    expect(fed.notes).toContain("Bé no quá nên đau bụng.");

    // Asked for fish: two feeds with one wrong dish is still one feed too many.
    const mixed = resolve(S(50, 50, 50, 50), { a: "feed", food: "ca" }, null, [{ a: "feed", food: "ca" }, { a: "feed", food: "banh" }]);
    expect(mixed.tags).toEqual(["langphi"]);
    expect(mixed.wantMet).toBe(true);
    expect(mixed.bond).toBe(0);

    const bathed = resolve(S(50, 50, 50, 50), { a: "feed", food: "ca" }, null, [{ a: "bath" }, { a: "bath" }]);
    expect(bathed.after).toEqual(S(50, 80, 40, 50));
    expect(bathed.notes).toContain("Tắm nhiều quá, bé dỗi.");
  });

  it("turns care the pet is already full of into trouble", () => {
    const out = resolve(S(95, 50, 50, 50), { a: "bath" }, null, [{ a: "feed", food: "ca" }, { a: "bath" }]);
    expect(out.tags).toEqual(["langphi"]);
    expect(out.after).toEqual(S(95, 80, 56, 40));
    expect(out.bond).toBe(0);
    // What it asks for is never too much.
    expect(resolve(S(95, 50, 50, 50), { a: "feed", food: "ca" }, null, [{ a: "feed", food: "ca" }, { a: "pet" }]).tags).toEqual([]);
  });

  it("gives a light effect to stroking and never counts it as waste", () => {
    const out = resolve(S(50, 50, 50, 50), { a: "play" }, null, [{ a: "pet" }, { a: "pet" }, { a: "pet" }]);
    expect(out.after).toEqual(S(53, 53, 65, 53));
    expect(out.tags).toEqual([]);
    expect(out.bond).toBe(0);
    expect(out.shown).toEqual(["pet"]);
  });

  it("lets events change what works", () => {
    expect(resolve(S(50, 50, 50, 40), { a: "sleep" }, "om", [{ a: "play" }, { a: "sleep" }]).after).toEqual(S(50, 50, 56, 40 - 6 + 42));
    expect(resolve(S(50, 50, 50, 50), { a: "play" }, "nang", [{ a: "play" }, { a: "pet" }]).after.vui).toBe(50 + 38 + 6 + 5);
    expect(pickWant(START, "om", () => 0)).toEqual({ a: "sleep" });
    expect(pickWant(START, "mua", () => 0)).toEqual({ a: "bath" });
    expect(pickWant(START, "nang", () => 0)).toEqual({ a: "play" });
    expect(pickWant(START, "sinhnhat", () => 0)).toEqual({ a: "feed", food: "banh" });
  });

  it("asks mostly for what is lowest and lists what is needed", () => {
    expect(pickWant(S(80, 20, 60, 70), null, () => 0.1)).toEqual({ a: "bath" });
    expect(pickWant(S(80, 20, 60, 70), null, () => 0.9)).toEqual({ a: "play" });
    expect(pickWant(S(10, 20, 60, 70), null, () => 0.999)).toEqual({ a: "bath" });
    expect(pickWant(S(10, 20, 60, 70), null, () => 0)).toEqual({ a: "feed", food: "ca" });
    expect(needsOf(S(80, 20, 60, 70), null)).toEqual(["bath", "play"]);
    expect(needsOf(S(80, 20, 60, 70), { a: "sleep" })).toEqual(["bath", "play", "sleep"]);
    expect(needsOf(S(80, 20, 60, 70), { a: "sleep" }, "om")).toEqual(["bath", "sleep"]);
  });

  it("names five endings and none of them is a dead pet", () => {
    expect(endingOf(90, 80, 0)).toBe("hanhphuc");
    expect(endingOf(75, 60, 0)).toBe("ngoan");
    expect(endingOf(75, 60, 4)).toBe("mummim");
    expect(endingOf(55, 30, 1)).toBe("canthuong");
    expect(endingOf(20, 0, 9)).toBe("hangxom");
    expect(endingOf(0, 0, 0)).toBe("hangxom");
    expect(Object.keys(ENDINGS)).toHaveLength(5);
    expect(new Set(Object.values(ENDINGS).map((e) => e.points)).size).toBe(5);
    expect(ENDINGS.hangxom.title).toBe("Bé dỗi sang chơi nhà hàng xóm");
  });

  it("cleans the pet name", () => {
    expect(cleanPetName("  Bé   Bông  ")).toBe("Bé Bông");
    expect(cleanPetName("Một cái tên rất là dài")).toBe("Một cái tên");
    expect([...cleanPetName("ắắắắắắắắắắắắắắắắ")]).toHaveLength(12);
    expect(cleanPetName("<b>Miu\u0000\n</b>")).toBe("bMiu/b");
    for (const bad of ["", "   ", 12, null, undefined, { a: 1 }]) expect(cleanPetName(bad)).toBe("");
  });
});

describe("nuôi thú chung game", () => {
  it("hatches the egg with the most votes as soon as everyone present has voted", () => {
    const g = solo(["a", "b", "c"]);
    expect(g.view()).toMatchObject({ phase: "egg", left: EGG_MS, species: null });
    g.game.act("a", { k: "egg", i: 2 });
    g.game.act("b", { k: "egg", i: 0 });
    g.game.act("b", { k: "egg", i: 2 });
    for (const bad of [{ k: "egg", i: 3 }, { k: "egg", i: -1 }, { k: "egg", i: 1.5 }, { k: "egg", i: "1" }, { k: "egg" }, { k: 5 }, null, "egg"]) g.game.act("c", bad);
    g.game.act("stranger", { k: "egg", i: 1 });
    expect(g.view()).toMatchObject({ phase: "egg", votes: { a: 2, b: 2 } });
    g.game.act("c", { k: "egg", i: 0 });
    expect(g.view()).toMatchObject({ phase: "hatch", species: "khunglong", name: "Bí Ngô", left: HATCH_MS });
    expect(g.said.at(-1)).toBe("Trứng nở ra một bé khủng long con!");
    vi.advanceTimersByTime(HATCH_MS);
    expect(g.view()).toMatchObject({ phase: "choose", day: 1, slot: 0, stage: 0, stats: START, left: CHOOSE_MS, want: { a: "feed", food: "carot" }, event: null });
  });

  it("breaks a tied vote at random and picks for a room that did not vote", () => {
    const tie = solo(["a", "b"], [0.9]);
    tie.game.act("a", { k: "egg", i: 0 });
    tie.game.act("b", { k: "egg", i: 1 });
    expect(tie.view().species).toBe("tho");
    const idle = solo(["a", "b"], [0.99]);
    vi.advanceTimersByTime(EGG_MS);
    expect(idle.view()).toMatchObject({ phase: "hatch", species: "khunglong" });
  });

  it("takes a name of at most 12 characters, on the first day only", () => {
    const g = solo(["a", "b"]);
    g.game.act("a", { k: "name", name: "  Cục   Bông Gòn Nhỏ Xíu " });
    expect(g.view().name).toBe("Cục Bông Gòn");
    for (const bad of [{ k: "name" }, { k: "name", name: 7 }, { k: "name", name: "   " }]) g.game.act("a", bad);
    expect(g.view().name).toBe("Cục Bông Gòn");
    g.hatch();
    // The name chosen before hatching is kept instead of the species' default.
    expect(g.view()).toMatchObject({ name: "Cục Bông Gòn", canRename: true });
    for (let i = 0; i < 5; i++) g.game.act("a", { k: "name", name: `Miu ${i}` });
    expect(g.view().name).toBe("Miu 4");
    expect(() => g.game.act("a", { k: "name", name: "Nữa" })).toThrow("Bạn đổi tên bé nhiều quá rồi.");
    g.until((v) => v.day === 2);
    expect(g.view().canRename).toBe(false);
    expect(() => g.game.act("b", { k: "name", name: "Khác" })).toThrow("Bé đã quen tên rồi, không đổi được nữa.");
    expect(g.view().name).toBe("Miu 4");
  });

  it("keeps choices secret, locks them, and opens them all at once", () => {
    const g = solo(["a", "b"]);
    g.hatch();
    g.game.act("a", { k: "pick", a: "feed", food: "carot" });
    expect(g.view("a")).toMatchObject({ mine: { a: "feed", food: "carot" }, picked: ["a"], reveal: null });
    expect(g.view("b")).toMatchObject({ mine: null, picked: ["a"], reveal: null, phase: "choose" });
    expect(g.view("watcher").mine).toBeNull();
    expect(() => g.game.act("a", { k: "pick", a: "bath" })).toThrow("Bạn đã chốt việc cho buổi này rồi.");
    for (const bad of [{ k: "pick", a: "dance" }, { k: "pick", a: "feed" }, { k: "pick", a: "feed", food: "pizza" }, { k: "pick" }, { k: "pick", a: ["bath"] }]) g.game.act("b", bad);
    expect(g.view().phase).toBe("choose");

    g.game.act("b", { k: "pick", a: "bath", food: "ca" });
    const v = g.view("b");
    expect(v.phase).toBe("play");
    expect(v.reveal).toMatchObject({ picks: { a: { a: "feed", food: "carot" }, b: { a: "bath" } }, before: START, shown: ["feed", "bath"], tags: ["chiaviec"], bond: 2 });
    expect(v.stats).toEqual(resolve(START, { a: "feed", food: "carot" }, null, [{ a: "feed", food: "carot" }, { a: "bath" }]).after);
    expect(v.bond).toBe(2);
    expect(v.left).toBe(PLAY_BASE_MS + 2 * PLAY_STEP_MS);
    expect(() => g.game.act("a", { k: "pick", a: "pet" })).toThrow("Chưa tới lúc chọn việc.");

    const after = { ...v.stats };
    vi.advanceTimersByTime(v.left);
    // Every stat sinks a little before the next turn.
    expect(g.view()).toMatchObject({ phase: "choose", day: 1, slot: 1, picked: [], reveal: null, stats: S(after.no - 14, after.sach - 11, after.vui - 13, after.khoe - 12) });
  });

  it("counts a player who does not decide, or who is away, as stroking the pet", () => {
    const g = solo(["a", "b"]);
    g.hatch();
    g.game.act("a", { k: "pick", a: "bath" });
    vi.advanceTimersByTime(CHOOSE_MS - 1);
    expect(g.view().phase).toBe("choose");
    vi.advanceTimersByTime(1);
    expect(g.view()).toMatchObject({ phase: "play", reveal: { picks: { a: { a: "bath" }, b: { a: "pet" } } } });

    vi.advanceTimersByTime(g.view().left);
    g.game.act("a", { k: "pick", a: "sleep" });
    g.online.delete("b");
    g.game.presence!();
    // Nobody present is still deciding, so the turn runs at once.
    expect(g.view()).toMatchObject({ phase: "play", slot: 1, reveal: { picks: { a: { a: "sleep" }, b: { a: "pet" } } } });

    g.online.delete("a");
    vi.advanceTimersByTime(g.view().left);
    expect(g.view()).toMatchObject({ phase: "choose", slot: 2, left: AWAY_MS });
    g.online.add("b");
    g.game.presence!();
    expect(g.view("b")).toMatchObject({ phase: "choose", day: 1, slot: 2, mine: null });
    g.game.act("b", { k: "pick", a: "pet" });
    expect(g.view().phase).toBe("play");
  });

  it("scores the catching game on the server from where the bowls really are", () => {
    const g = solo(["a", "b"]);
    g.hatch();
    g.until((v) => v.phase === "mini");
    let v = g.view();
    expect(v).toMatchObject({ day: 2, slot: 1, left: CATCH_MS, mini: { kind: "catch", items: [], score: 0 } });
    if (v.mini?.kind !== "catch") throw new Error("expected the catching game");
    expect(v.mini.bowls.a.x).toBeCloseTo(1 / 3);
    const vui = v.stats.vui;

    // Nothing a client claims about the score or the items is listened to.
    for (const bad of [{ k: "score", n: 999 }, { k: "catch", id: 0 }, { k: "bowl", x: 2 }, { k: "bowl", x: -0.1 }, { k: "bowl", x: "0.5" }, { k: "bowl", x: NaN }, { k: "bowl" }]) g.game.act("a", bad);
    g.game.act("stranger", { k: "bowl", x: 0.5 });
    vi.advanceTimersByTime(TICK_MS);
    expect((g.view().mini as any).bowls.a).toEqual({ x: 1 / 3, to: 1 / 3 });

    // A bowl slides to where it is aimed; it cannot jump there.
    g.game.act("a", { k: "bowl", x: 1 });
    vi.advanceTimersByTime(TICK_MS);
    expect((g.view().mini as any).bowls.a.x).toBeCloseTo(1 / 3 + (BOWL_SPEED * TICK_MS) / 1000);
    // Every item falls at x = 0.5 here: a waits under them, b stays away.
    g.game.act("a", { k: "bowl", x: 0.5 });
    g.game.act("b", { k: "bowl", x: 0.95 });
    vi.advanceTimersByTime(1000);
    v = g.view();
    if (v.mini?.kind !== "catch") throw new Error("expected the catching game");
    // Items are only told to the clients once they start to fall.
    expect(v.mini.items.length).toBeGreaterThan(0);
    expect(v.mini.items.length).toBeLessThan(v.mini.goal);
    const { now } = v.mini;
    expect(v.mini.items.every((it) => it.t <= now && it.by === undefined)).toBe(true);

    vi.advanceTimersByTime(CATCH_MS);
    v = g.view();
    if (v.mini?.kind !== "catch") throw new Error("expected the catching game");
    expect(v.phase).toBe("miniend");
    expect(v.mini.items.every((it) => it.by === "a")).toBe(true);
    expect(v.mini).toMatchObject({ score: v.mini.goal, gain: MINI_VUI });
    expect(v.mini.goal).toBeGreaterThan(20);
    expect(v.stats.vui).toBe(Math.min(100, vui + MINI_VUI));
    g.game.act("a", { k: "bowl", x: 0 });
    vi.advanceTimersByTime(MINI_END_MS);
    expect(g.view()).toMatchObject({ phase: "choose", day: 2, slot: 2, mini: null });
  });

  it("catches nothing with bowls left in the wrong place, and drops a flood of messages", () => {
    const g = solo(["a", "b"]);
    g.hatch();
    g.until((v) => v.phase === "mini");
    vi.advanceTimersByTime(1000);
    for (let i = 0; i < 100; i++) g.game.act("a", { k: "bowl", x: i / 1000 });
    expect((g.view().mini as any).bowls.a.to).toBe(39 / 1000);
    g.game.act("b", { k: "bowl", x: 1 });
    vi.advanceTimersByTime(CATCH_MS);
    const v = g.view();
    expect(v.mini).toMatchObject({ kind: "catch", score: 0, gain: 0 });
    expect((v.mini as any).items.every((it: any) => it.by === null)).toBe(true);
  });

  it("runs the matching game in turns and only shows the cards that are face up", () => {
    const g = solo(["a", "b"]);
    g.hatch();
    g.until((v) => v.phase === "mini" && v.day === 4);
    const mini = () => {
      const m = g.view().mini;
      if (m?.kind !== "memory") throw new Error("expected the matching game");
      return m;
    };
    expect(g.view().left).toBe(MEMORY_MS);
    expect(mini().cards).toEqual(Array(PAIRS * 2).fill(null));
    const first = mini().turn;
    const other = first === "a" ? "b" : "a";
    expect(() => g.game.act(other, { k: "flip", i: 0 })).toThrow("Chưa tới lượt bạn lật thẻ.");
    for (const bad of [{ k: "flip", i: -1 }, { k: "flip", i: 12 }, { k: "flip", i: 0.5 }, { k: "flip", i: "0" }, { k: "flip" }]) g.game.act(first, bad);
    expect(mini().open).toEqual([]);

    g.game.act(first, { k: "flip", i: 0 });
    g.game.act(first, { k: "flip", i: 0 });
    expect(mini().open).toEqual([0]);
    // Both players see the same single face.
    expect((g.view(other).mini as any).cards.filter((c: unknown) => c !== null)).toHaveLength(1);

    const known: Record<number, number> = {};
    let mismatches = 0;
    for (let guard = 0; guard < 200 && g.view().phase === "mini"; guard++) {
      const m = mini();
      m.cards.forEach((c, i) => c !== null && (known[i] = c));
      const down = m.cards.map((c, i) => (c === null ? i : -1)).filter((i) => i >= 0);
      const pick =
        m.open.length === 1
          ? (down.find((i) => known[i] === known[m.open[0]]) ?? down.find((i) => known[i] === undefined) ?? down[0])
          : (down.find((i) => known[i] !== undefined && down.some((j) => j !== i && known[j] === known[i])) ?? down.find((i) => known[i] === undefined) ?? down[0]);
      const turn = m.turn;
      const pairs = m.pairs;
      const wasOpen = m.open.length;
      g.game.act(turn, { k: "flip", i: pick });
      if (g.view().phase !== "mini") break;
      const now = mini();
      if (now.open.length === 2) {
        // A wrong pair stays up for a moment, nobody can flip, then the turn passes.
        mismatches++;
        g.game.act(turn, { k: "flip", i: down.find((i) => !now.open.includes(i)) });
        expect(mini().open).toHaveLength(2);
        now.open.forEach((i) => (known[i] = now.cards[i]!));
        vi.advanceTimersByTime(MEMORY_PEEK_MS);
        expect(mini()).toMatchObject({ open: [], pairs, turn: turn === "a" ? "b" : "a" });
      } else if (wasOpen === 1) {
        expect(now).toMatchObject({ pairs: pairs + 1, turn });
        expect(now.matched[pick]).toBe(turn);
      }
    }
    expect(mismatches).toBeGreaterThan(0);
    const v = g.view();
    expect(v.phase).toBe("miniend");
    expect(v.mini).toMatchObject({ kind: "memory", pairs: PAIRS, gain: MINI_VUI });
    expect(v.left).toBe(MINI_END_MS);
  });

  it("passes the turn of the matching game when a player stalls or is away", () => {
    const g = solo(["a", "b"]);
    g.hatch();
    g.until((v) => v.phase === "mini" && v.day === 4);
    const turn = () => (g.view().mini as any).turn as string;
    const first = turn();
    const other = first === "a" ? "b" : "a";
    g.game.act(first, { k: "flip", i: 3 });
    vi.advanceTimersByTime(6000);
    expect(g.view().mini).toMatchObject({ turn: other, open: [] });
    g.online.delete(other);
    g.game.presence!();
    expect(turn()).toBe(first);
    vi.advanceTimersByTime(g.view().left);
    expect(g.view()).toMatchObject({ phase: "miniend", mini: { pairs: 0, gain: 0 } });
  });

  it("ends well cared for after six days with the same points for everyone", () => {
    const g = solo(["a", "b"]);
    g.hatch();
    const stages: number[] = [];
    for (let i = 0; i < 20_000 && !g.finished(); i++) {
      const v = g.view();
      if (v.phase === "choose") {
        const others = v.needs.filter((a) => a !== v.want!.a);
        g.game.act("a", { k: "pick", ...v.want });
        g.game.act("b", { k: "pick", ...(others.length ? { a: others[0], food: "ca" } : v.want) });
      } else {
        if (v.phase === "grow") stages[v.stage] = v.day;
        vi.advanceTimersByTime(100);
      }
    }
    const v = g.view();
    expect(v).toMatchObject({ phase: "over", day: DAYS, slot: 2, stage: 2, ending: { id: "hanhphuc", points: 5 } });
    expect(v.photos).toEqual([1, stages[1], stages[2]]);
    expect(stages[1]).toBeLessThan(stages[2]);
    expect(g.finished()).toEqual(["a", "b"].map((id) => ({ id, points: 5, note: "Bé hạnh phúc nhất xóm" })));
    // Nobody wins a game played together.
    expect(g.quiet()).toBe(true);
    expect(g.said.at(-1)).toBe("Bí Ngô: Bé hạnh phúc nhất xóm. Cả nhà cùng được +5 điểm.".replace("Bí Ngô", v.name));
    g.game.act("a", { k: "pick", a: "pet" });
    expect(g.view()).toEqual(v);
  });

  it("rests the pet overnight by ten points, even from exhaustion", () => {
    const g = solo(["a", "b"]);
    g.hatch();
    let evening = 0;
    g.until((v) => {
      if (v.day === 1 && v.phase === "play") evening = v.stats.khoe;
      return v.day === 2;
    });
    expect(g.view().stats.khoe).toBe(evening + 10);
    g.until((v) => v.day === 5 && v.slot === 2 && v.phase === "play");
    // Less than one turn's tiring is left.
    expect(g.view().stats.khoe).toBeLessThan(12);
    const tired = g.view().stats.khoe;
    g.until((v) => v.day === 6);
    expect(g.view().stats.khoe).toBe(tired + 10);
  });

  it("celebrates a birthday on the fourth morning", () => {
    const g = solo(["a", "b"]);
    g.hatch();
    g.until((v) => v.day === 4 && v.phase === "choose");
    expect(g.view()).toMatchObject({ slot: 0, event: "sinhnhat", want: { a: "feed", food: "banh" } });
    expect(g.said).toContain("Hôm nay là sinh nhật bé! Bé thèm bánh ngọt.");
  });
});

describe("nuôi thú chung in a room", () => {
  /** Bots that talk it over: one does what the pet asks, the others take what else it needs. */
  function playOut(bots: Bot[]) {
    const host = bots[0];
    const known: Record<number, number> = {};
    const phases = new Set<string>();
    for (let guard = 0; guard < 40_000 && host.room.playing; guard++) {
      const v = host.view;
      phases.add(v.phase);
      for (const b of bots) {
        // Everyone sees the same room; only the own locked choice differs.
        expect({ ...b.view, mine: null, canRename: true }).toEqual({ ...v, mine: null, canRename: true });
      }
      if (v.phase === "egg") {
        bots.forEach((b) => b.act({ k: "egg", i: 1 }));
      } else if (v.phase === "choose" && !v.picked.length) {
        const others = v.needs.filter((a) => a !== v.want!.a);
        bots.forEach((b, i) => {
          const pick: Pick = i === 0 ? v.want! : others[i - 1] ? { a: others[i - 1], food: "ca" } : { a: "pet" };
          b.act({ k: "pick", ...pick });
          if (i < bots.length - 1) {
            expect(b.view.mine).toMatchObject({ a: pick.a });
            expect(bots[i + 1].view.mine).toBeNull();
            expect(bots[i + 1].view.reveal).toBeNull();
          }
        });
        expect(host.view.phase).toBe("play");
      } else if (v.phase === "mini" && v.mini?.kind === "catch") {
        const falling = v.mini.items.filter((it) => it.by === undefined && !it.bad);
        bots.forEach((b, i) => falling[i] && b.act({ k: "bowl", x: falling[i].x }));
        vi.advanceTimersByTime(100);
      } else if (v.phase === "mini" && v.mini?.kind === "memory") {
        const m = v.mini;
        m.cards.forEach((c, i) => c !== null && (known[i] = c));
        if (m.open.length === 2) {
          vi.advanceTimersByTime(100);
          continue;
        }
        const down = m.cards.map((c, i) => (c === null ? i : -1)).filter((i) => i >= 0);
        const pick =
          m.open.length === 1
            ? (down.find((i) => known[i] === known[m.open[0]]) ?? down.find((i) => known[i] === undefined) ?? down[0])
            : (down.find((i) => known[i] !== undefined && down.some((j) => j !== i && known[j] === known[i])) ?? down.find((i) => known[i] === undefined) ?? down[0]);
        bots.find((b) => b.id === m.turn)!.act({ k: "flip", i: pick });
      } else {
        vi.advanceTimersByTime(100);
      }
    }
    return phases;
  }

  it.each([2, 4])("plays a whole game with %i players to a shared ending", (n) => {
    const { bots, host } = table(n);
    expect(host.room.playing).toBe(true);
    const phases = playOut(bots);
    const v = host.view;
    expect(host.room.playing).toBe(false);
    expect([...phases].sort()).toEqual(expect.arrayContaining(["choose", "egg", "grow", "hatch", "mini", "miniend", "play"]));
    expect(v).toMatchObject({ phase: "over", day: DAYS, species: "tho", name: "Bông" });
    expect(v.stage).toBeGreaterThanOrEqual(1);
    expect(v.photos).toHaveLength(v.stage + 1);
    expect(["hanhphuc", "ngoan", "mummim"]).toContain(v.ending!.id);
    const pts = ENDINGS[v.ending!.id].points;
    expect(v.result).toEqual(bots.map((b) => ({ id: b.id, points: pts, note: v.ending!.title })));
    expect(host.room.players.map((p) => p.score)).toEqual(Array(n).fill(pts));
    expect(host.chat.some((t) => t.includes("thắng ván này"))).toBe(false);
    expect(host.chat.at(-1)).toBe(`Bông: ${v.ending!.title}. Cả nhà cùng được +${pts} điểm.`);
    for (const k of ["no", "sach", "vui", "khoe"] as const) {
      expect(v.stats[k]).toBeGreaterThanOrEqual(0);
      expect(v.stats[k]).toBeLessThanOrEqual(100);
    }
    host.act({ k: "pick", a: "pet" });
    expect(host.view).toEqual(v);
  });

  it("lets only the host name the pet, and whoever takes over as host", () => {
    const { lobby, bots, host } = table(2);
    const [, b] = bots;
    expect(host.view.canRename).toBe(true);
    expect(b.view.canRename).toBe(false);
    b.act({ k: "name", name: "Của Mây" });
    expect(b.errors.at(-1)).toBe("Chỉ chủ phòng mới đặt tên cho bé.");
    host.act({ k: "name", name: "Mochi" });
    expect(b.view.name).toBe("Mochi");

    host.session.close();
    expect(b.room.host).toBe(b.id);
    b.act({ k: "name", name: "Bánh Bao" });
    expect(b.view.name).toBe("Bánh Bao");
    const back = new Bot(lobby, "P0", host.token);
    back.send({ t: "join", name: "P0", token: host.token, code: b.room.code });
    back.act({ k: "name", name: "Lại Mochi" });
    expect(back.errors.at(-1)).toBe("Chỉ chủ phòng mới đặt tên cho bé.");
    expect(back.view).toMatchObject({ name: "Bánh Bao", canRename: false });
  });

  it("runs to the end on timers alone, and a neglected pet only goes to the neighbours", () => {
    const { host } = table(2);
    vi.advanceTimersByTime(20 * 60_000);
    expect(host.room.playing).toBe(false);
    expect(host.view).toMatchObject({ phase: "over", ending: { id: "hangxom", points: 1 } });
    expect(host.room.players.map((p) => p.score)).toEqual([1, 1]);
  });

  it("does not wait for a player who dropped, and shows them the same day when they come back", () => {
    const { lobby, bots, host } = table(2);
    const [, b] = bots;
    bots.forEach((x) => x.act({ k: "egg", i: 0 }));
    vi.advanceTimersByTime(HATCH_MS);
    host.act({ k: "pick", ...host.view.want });
    b.act({ k: "pick", a: "pet" });
    vi.advanceTimersByTime(host.view.left);
    expect(host.view).toMatchObject({ phase: "choose", day: 1, slot: 1 });

    b.act({ k: "pick", a: "bath" });
    b.session.close();
    expect(host.view.phase).toBe("choose");
    host.act({ k: "pick", a: "sleep" });
    expect(host.view).toMatchObject({ phase: "play", reveal: { picks: { [b.id]: { a: "bath" }, [host.id]: { a: "sleep" } } } });
    vi.advanceTimersByTime(host.view.left);
    // Away for a whole turn: the host is not kept waiting and the absent player strokes the pet.
    host.act({ k: "pick", a: "feed", food: "ca" });
    expect(host.view).toMatchObject({ phase: "play", slot: 2, reveal: { picks: { [b.id]: { a: "pet" } } } });
    vi.advanceTimersByTime(host.view.left);
    expect(host.view).toMatchObject({ phase: "choose", day: 2, slot: 0 });

    const back = new Bot(lobby, "P1", b.token);
    back.send({ t: "join", name: "P1", token: b.token, code: host.room.code });
    expect(back.id).toBe(b.id);
    expect(back.view).toEqual({ ...host.view, canRename: back.view.canRename });
    expect(back.view).toMatchObject({ day: 2, slot: 0, stats: host.view.stats, name: "Miu", mine: null });
    host.act({ k: "pick", a: "pet" });
    expect(host.view.phase).toBe("choose");
    expect(back.view.picked).toEqual([host.id]);
    back.act({ k: "pick", a: "pet" });
    expect(back.view.phase).toBe("play");
  });
});
