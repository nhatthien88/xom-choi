import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { C2S, RoomInfo, S2C } from "../shared/protocol.ts";
import { hanged, leaders, type MaSoiView, NIGHT_MIN_MS, NIGHT_MS, DAY_MS, VOTE_MS, type Role, rolesFor, winnerOf } from "../server/games/masoi.ts";
import { AWAY_MS } from "../server/games/types.ts";
import { Lobby } from "../server/rooms.ts";

class Bot {
  room!: RoomInfo;
  view!: MaSoiView;
  chat: string[] = [];
  errors: string[] = [];
  states = 0;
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
    else if (m.t === "state") {
      this.view = m.view;
      this.states++;
    }
    else if (m.t === "chat") this.chat.push(m.msg.text);
    else if (m.t === "history") this.chat = m.msgs.map((x) => x.text);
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
  get role(): Role {
    return this.view.roles[this.id];
  }
  get living() {
    return this.view.alive.includes(this.id);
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
  host.send({ t: "pick", game: "masoi" });
  host.send({ t: "start" });
  const by = (r: Role) => bots.filter((b) => b.role === r);
  return { lobby, bots, host, by };
}

/** Nobody alive may be told a role they have no right to know. */
function expectNoLeak(bots: Bot[]) {
  for (const b of bots) {
    const v = b.view;
    if (v.phase === "over") continue;
    for (const id of Object.keys(v.roles)) {
      const dead = !v.alive.includes(id);
      const pack = b.role === "wolf" && v.roles[id] === "wolf";
      expect(dead || id === b.id || pack).toBe(true);
    }
    if (b.role !== "seer") expect(v.checks).toBeUndefined();
    if (b.role !== "guard") expect(v.lastGuard).toBeUndefined();
    if (b.role !== "wolf") expect(v.night?.pack).toBeUndefined();
    if (b.role === "villager" || !b.living) expect(v.night).toBeUndefined();
  }
}

function nightPicks(bots: Bot[]) {
  for (const b of bots) if (b.view.night && !b.view.night.pick) b.act({ k: "pick", id: b.view.night.targets[0] });
}

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

describe("ma sói rules", () => {
  it("deals one wolf up to six players and two from seven", () => {
    for (let n = 5; n <= 8; n++) {
      const r = rolesFor(n);
      expect(r).toHaveLength(n);
      expect(r.filter((x) => x === "wolf")).toHaveLength(n >= 7 ? 2 : 1);
      expect(r.filter((x) => x === "seer")).toHaveLength(1);
      expect(r.filter((x) => x === "guard")).toHaveLength(1);
    }
  });

  it("knows who has won", () => {
    expect(winnerOf(["wolf", "seer", "villager"])).toBeNull();
    expect(winnerOf(["wolf", "villager"])).toBe("wolf");
    expect(winnerOf(["wolf", "wolf", "seer", "guard"])).toBe("wolf");
    expect(winnerOf(["seer", "villager"])).toBe("village");
  });

  it("hangs only a single leader who beats the skip votes", () => {
    expect(hanged(["a", "a", "b"])).toBe("a");
    expect(hanged(["a", "b"])).toBeNull();
    expect(hanged(["a", "", ""])).toBeNull();
    expect(hanged(["a", ""])).toBeNull();
    expect(hanged([])).toBeNull();
    expect(leaders(["a", "b", "b", "a", "c"]).sort()).toEqual(["a", "b"]);
  });
});

describe("ma sói in a room", () => {
  it("needs five players", () => {
    const { host } = table(4);
    expect(host.room.playing).toBe(false);
    expect(host.errors.at(-1)).toMatch(/ít nhất 5/);
  });

  it.each([5, 6, 7, 8])("plays a whole game with %i players without leaking roles", (n) => {
    const { bots, host } = table(n);
    expect(host.view.deal.wolf).toBe(n >= 7 ? 2 : 1);
    expect(bots.map((b) => b.role).sort()).toEqual(rolesFor(n).sort());
    let rounds = 0;
    while (host.room.playing && rounds++ < 50) {
      expect(host.view.phase).toBe("night");
      expectNoLeak(bots);
      nightPicks(bots);
      expectNoLeak(bots);
      vi.advanceTimersByTime(NIGHT_MIN_MS);
      if (!host.room.playing) break;
      expect(host.view.phase).toBe("day");
      expectNoLeak(bots);
      const alive = bots.filter((b) => b.living);
      alive.forEach((b) => b.act({ k: "ready" }));
      expect(host.view.phase).toBe("vote");
      // Everyone votes for the first living player, who votes for the second.
      alive.forEach((b) => b.act({ k: "vote", id: b === alive[0] ? alive[1].id : alive[0].id }));
      expect(host.view.alive).not.toContain(alive[0].id);
      expect(host.view.roles[alive[0].id]).toBe(alive[0].role);
      const last = host.view.log.at(-1)!;
      expect(last.k === "vote" && last.dead).toBe(alive[0].id);
    }
    expect(host.room.playing).toBe(false);
    const v = host.view;
    expect(v.phase).toBe("over");
    expect(Object.keys(v.roles)).toHaveLength(n);
    const wolvesLeft = v.alive.filter((id) => v.roles[id] === "wolf").length;
    expect(v.winner).toBe(wolvesLeft ? "wolf" : "village");
    for (const r of v.result!) expect(r.points).toBe((v.roles[r.id] === "wolf") === (v.winner === "wolf") ? 2 : 0);
    expect(v.result!).toHaveLength(n);
    expect(v.result![0].points).toBe(2);
    expect(host.room.players.reduce((s, p) => s + p.score, 0)).toBe(2 * v.result!.filter((r) => r.points).length);
    expect(host.chat.some((t) => /^Phe (Sói|Dân làng) thắng!/.test(t))).toBe(true);
  });

  it("runs to the end on timers alone", () => {
    const { host } = table(6);
    for (let i = 0; i < 60 && host.room.playing; i++) vi.advanceTimersByTime(NIGHT_MS + DAY_MS + VOTE_MS);
    expect(host.room.playing).toBe(false);
    // Nobody voted, so only the wolf ever killed.
    expect(host.view.winner).toBe("wolf");
  });

  it("lets the wolves see each other and settles their bite", () => {
    const { bots, by } = table(8);
    const [w1, w2] = by("wolf");
    expect(Object.keys(w1.view.roles).sort()).toEqual([w1.id, w2.id].sort());
    expect(w1.view.night!.targets).not.toContain(w2.id);
    const prey = by("villager")[0];
    w1.act({ k: "pick", id: w2.id });
    expect(w1.errors.at(-1)).toBe("Không chọn được người này.");
    w1.act({ k: "pick", id: prey.id });
    expect(w2.view.night!.pack).toEqual({ [w1.id]: prey.id, [w2.id]: null });
    w2.act({ k: "pick", id: prey.id });
    const guard = by("guard")[0];
    guard.act({ k: "pick", id: guard.id });
    by("seer")[0].act({ k: "pick", id: w1.id });
    vi.advanceTimersByTime(NIGHT_MIN_MS);
    expect(bots[0].view.phase).toBe("day");
    expect(bots[0].view.alive).not.toContain(prey.id);
    expect(bots[0].view.log).toEqual([{ k: "night", day: 1, dead: prey.id }]);
    expect(bots[0].chat.at(-2)).toBe(`Trời sáng. Đêm qua ${prey.name} bị sói cắn. ${prey.name} là Dân làng.`);
  });

  it("tells only the seer what was seen, and lets the guard save a life but not the same one twice", () => {
    const { bots, by, host } = table(5);
    const [wolf] = by("wolf");
    const [seer] = by("seer");
    const [guard] = by("guard");
    const [prey] = by("villager");
    seer.act({ k: "pick", id: wolf.id });
    expect(seer.view.checks).toEqual([{ id: wolf.id, wolf: true }]);
    expect(seer.view.roles[wolf.id]).toBeUndefined();
    seer.act({ k: "pick", id: prey.id });
    expect(seer.errors.at(-1)).toBe("Đêm nay bạn đã soi rồi.");
    prey.act({ k: "pick", id: wolf.id });
    expect(prey.view.night).toBeUndefined();
    guard.act({ k: "pick", id: prey.id });
    wolf.act({ k: "pick", id: prey.id });
    vi.advanceTimersByTime(NIGHT_MIN_MS);
    expect(host.view.phase).toBe("day");
    expect(host.view.alive).toHaveLength(5);
    expect(host.chat).toContain("Trời sáng. Đêm qua không ai chết.");
    expectNoLeak(bots);

    bots.forEach((b) => b.act({ k: "ready" }));
    bots.forEach((b) => b.act({ k: "vote", id: "" }));
    expect(host.view.phase).toBe("night");
    expect(host.view.day).toBe(2);
    expect(host.view.alive).toHaveLength(5);
    expect(guard.view.lastGuard).toBe(prey.id);
    expect(guard.view.night!.targets).not.toContain(prey.id);
    expect(seer.view.night!.targets).not.toContain(wolf.id);
    guard.act({ k: "pick", id: prey.id });
    expect(guard.errors.at(-1)).toBe("Không chọn được người này.");
  });

  it("keeps the dead and the night quiet, and stops the dead from voting", () => {
    const { bots, by, host } = table(5);
    const [wolf] = by("wolf");
    const [guard] = by("guard");
    const [prey] = by("villager");
    prey.send({ t: "chat", text: "ai là sói?" });
    expect(prey.errors.at(-1)).toMatch(/Đêm rồi/);
    expect(host.chat).not.toContain("ai là sói?");
    wolf.act({ k: "pick", id: prey.id });
    guard.act({ k: "pick", id: guard.id });
    vi.advanceTimersByTime(NIGHT_MS);
    expect(host.view.phase).toBe("day");
    expect(prey.living).toBe(false);
    prey.send({ t: "chat", text: "sói là nó đó" });
    expect(prey.errors.at(-1)).toMatch(/đã bị loại/);
    expect(host.chat).not.toContain("sói là nó đó");
    guard.send({ t: "chat", text: "tôi nghi lắm" });
    expect(host.chat.at(-1)).toBe("tôi nghi lắm");
    prey.act({ k: "ready" });
    expect(prey.errors.at(-1)).toBe("Bạn đã bị loại, chỉ còn được xem.");
    // The dead see only what everyone sees.
    expect(Object.keys(prey.view.roles)).toEqual([prey.id]);

    const alive = bots.filter((b) => b.living);
    alive.forEach((b) => b.act({ k: "ready" }));
    expect(host.view.phase).toBe("vote");
    prey.act({ k: "vote", id: wolf.id });
    expect(host.view.votes[prey.id]).toBeUndefined();
    guard.act({ k: "vote", id: guard.id });
    expect(guard.errors.at(-1)).toBe("Không bỏ phiếu cho người này được.");
    guard.act({ k: "vote", id: prey.id });
    expect(guard.errors.at(-1)).toBe("Không bỏ phiếu cho người này được.");
    guard.act({ k: "vote", id: wolf.id });
    guard.act({ k: "vote", id: "" });
    expect(host.view.votes).toEqual({ [guard.id]: "" });
  });

  it("does not wait for players who are away and shows the right state on return", () => {
    const { lobby, bots, by, host } = table(5);
    const [wolf] = by("wolf");
    const [seer] = by("seer");
    const [guard] = by("guard");
    const prey = by("villager").find((b) => b !== host) ?? by("villager")[0];
    wolf.act({ k: "pick", id: prey.id });
    guard.act({ k: "pick", id: guard.id });
    seer.session.close();
    vi.advanceTimersByTime(NIGHT_MIN_MS);
    const watcher = bots.find((b) => b !== seer)!;
    expect(watcher.view.phase).toBe("day");

    const back = new Bot(lobby, seer.name, seer.token);
    back.send({ t: "join", name: seer.name, token: seer.token, code: watcher.room.code });
    expect(back.id).toBe(seer.id);
    expect(back.view.phase).toBe("day");
    expect(back.role).toBe("seer");
    // The server looked at someone for the seer.
    expect(back.view.checks).toHaveLength(1);
    expect(back.view.alive).not.toContain(prey.id);

    // The wolf drops out during the day: the others don't have to wait for it.
    wolf.session.close();
    for (const b of [back, guard, ...by("villager")]) if (b.living) b.act({ k: "ready" });
    expect(back.view.phase).toBe("day");
    vi.advanceTimersByTime(AWAY_MS);
    expect(back.view.phase).toBe("vote");
    for (const b of [back, guard, ...by("villager")]) if (b.living) b.act({ k: "vote", id: wolf.id });
    vi.advanceTimersByTime(AWAY_MS);
    expect(back.view.phase).toBe("over");
    expect(back.view.winner).toBe("village");
  });

  it("tells nobody else when someone chooses in the night", () => {
    const { by } = table(5);
    const villager = by("villager")[0];
    const wolf = by("wolf")[0];
    const before = villager.states;
    wolf.act({ k: "pick", id: villager.id });
    expect(villager.states).toBe(before);
    expect(wolf.view.night!.pick).toBe(villager.id);
  });

  it("keeps watchers quiet until the round is over", () => {
    const { lobby, host } = table(5);
    const watcher = new Bot(lobby, "Xem");
    watcher.send({ t: "join", name: "Xem", token: watcher.token, code: host.room.code });
    watcher.send({ t: "chat", text: "sói là P1" });
    expect(watcher.errors).toEqual(["Ván đang chạy, khán giả chỉ được xem."]);
  });

  it("shows the shorter night to everyone who chooses once all choices are in", () => {
    const { bots } = table(5);
    const choosers = bots.filter((b) => b.view.night).sort((a, b) => Number(b.role === "wolf") - Number(a.role === "wolf"));
    const wolf = choosers[0];
    const last = choosers.at(-1)!;
    expect(last.role).not.toBe("wolf");
    for (const b of choosers) if (b !== last) b.act({ k: "pick", id: b.view.night!.targets[0] });
    const seen = wolf.states;
    last.act({ k: "pick", id: last.view.night!.targets[0] });
    expect(wolf.states).toBe(seen + 1);
    expect(wolf.view.left).toBeLessThanOrEqual(6_000);
  });
});
