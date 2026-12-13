import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { C2S, RoomInfo, S2C } from "../shared/protocol.ts";
import { ACCUSE_MS, FINAL_MS, type GianView, passes, POINTS, SETUP_MS, spyCount } from "../server/games/gian.ts";
import { PLACES } from "../server/games/gian-places.ts";
import { Lobby } from "../server/rooms.ts";

class Bot {
  room!: RoomInfo;
  view!: GianView;
  errors: string[] = [];
  raw: string[] = [];
  session: { message(m: C2S): void; close(): void };
  constructor(readonly lobby: Lobby, readonly name: string, readonly token = `token-${name}-gian`) {
    this.session = lobby.connect({ send: (m) => this.on(m), close: () => {} });
  }
  on(m: S2C) {
    if (m.t === "room") this.room = m.room;
    else if (m.t === "state") {
      this.view = m.view;
      this.raw.push(JSON.stringify(m.view));
    } else if (m.t === "err") this.errors.push(m.msg);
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
  get spy() {
    return this.view.me?.spy === true;
  }
  get score() {
    return this.room.players.find((p) => p.id === this.id)!.score;
  }
}

function table(n: number, opts: { spies?: number; minutes?: number } = {}) {
  const lobby = new Lobby();
  const host = new Bot(lobby, "P0");
  host.send({ t: "create", name: "P0", token: host.token });
  const bots = [host];
  for (let i = 1; i < n; i++) {
    const b = new Bot(lobby, `P${i}`);
    b.send({ t: "join", name: b.name, token: b.token, code: host.room.code });
    bots.push(b);
  }
  host.send({ t: "pick", game: "gian" });
  host.send({ t: "start" });
  if (opts.spies) host.act({ k: "set", spies: opts.spies });
  if (opts.minutes) host.act({ k: "set", minutes: opts.minutes });
  host.act({ k: "begin" });
  const spies = () => bots.filter((b) => b.spy);
  const town = () => bots.filter((b) => !b.spy);
  return { lobby, bots, host, spies, town };
}

/** Spies never learn the place, and nobody learns who the spies are before the end. */
function expectNoLeak(bots: Bot[]) {
  const spyIds = bots.filter((b) => b.spy).map((b) => b.id);
  for (const b of bots) {
    if (b.view.phase === "over") continue;
    expect(b.view.spyIds).toBeUndefined();
    expect(b.view.roles).toBeUndefined();
    if (b.spy) {
      expect(b.view.place).toBeUndefined();
      for (const s of b.raw) for (const p of PLACES) expect(s.includes(`"${p.roles[0]}"`)).toBe(false);
    } else expect(b.view.place).toBeTypeOf("number");
    if (!b.spy && spyIds.length) expect(JSON.stringify(b.view)).not.toContain(`"spy":true`);
  }
}

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

describe("gián điệp rules", () => {
  it("has about thirty places with enough roles", () => {
    expect(PLACES.length).toBeGreaterThanOrEqual(30);
    for (const p of PLACES) expect(p.roles.length).toBeGreaterThanOrEqual(7);
    expect(new Set(PLACES.map((p) => p.name)).size).toBe(PLACES.length);
  });
  it("allows two spies only from seven players", () => {
    expect(spyCount(6, 2)).toBe(1);
    expect(spyCount(7, 2)).toBe(2);
    expect(spyCount(8, 1)).toBe(1);
  });
  it("needs more than half", () => {
    expect(passes(2, 4)).toBe(false);
    expect(passes(3, 4)).toBe(true);
    expect(passes(2, 3)).toBe(true);
  });
});

describe("gián điệp in a room", () => {
  it("needs three players", () => {
    const lobby = new Lobby();
    const host = new Bot(lobby, "P0");
    host.send({ t: "create", name: "P0", token: host.token });
    new Bot(lobby, "P1").send({ t: "join", name: "P1", token: "token-P1-gian", code: host.room.code });
    host.send({ t: "pick", game: "gian" });
    host.send({ t: "start" });
    expect(host.room.playing).toBe(false);
  });

  it("lets only the host set up, and two spies only with seven", () => {
    const lobby = new Lobby();
    const host = new Bot(lobby, "P0");
    host.send({ t: "create", name: "P0", token: host.token });
    const bots = [host];
    for (let i = 1; i < 4; i++) {
      const b = new Bot(lobby, `P${i}`);
      b.send({ t: "join", name: b.name, token: b.token, code: host.room.code });
      bots.push(b);
    }
    host.send({ t: "pick", game: "gian" });
    host.send({ t: "start" });
    expect(host.view.phase).toBe("setup");
    bots[1].act({ k: "begin" });
    expect(bots[1].errors.at(-1)).toMatch(/chủ phòng/);
    host.act({ k: "set", spies: 2 });
    expect(host.errors.at(-1)).toMatch(/7 người/);
    host.act({ k: "set", minutes: 8 });
    expect(host.view.minutes).toBe(8);
    host.act({ k: "begin" });
    expect(host.view.phase).toBe("play");
    expect(host.view.left).toBeGreaterThan(7 * 60_000);
  });

  it("starts on its own if the host never deals", () => {
    const { bots } = table(3);
    expect(bots[0].view.phase).toBe("play");
    const lobby = new Lobby();
    const h = new Bot(lobby, "H");
    h.send({ t: "create", name: "H", token: h.token });
    for (const n of ["A", "B"]) {
      const b = new Bot(lobby, n);
      b.send({ t: "join", name: n, token: b.token, code: h.room.code });
    }
    h.send({ t: "pick", game: "gian" });
    h.send({ t: "start" });
    vi.advanceTimersByTime(SETUP_MS);
    expect(h.view.phase).toBe("play");
  });

  it.each([3, 6, 7, 8])("deals cards to %i players without leaking", (n) => {
    const { bots, spies, town } = table(n, { spies: 2 });
    expect(spies()).toHaveLength(n >= 7 ? 2 : 1);
    const places = new Set(town().map((b) => b.view.place));
    expect(places.size).toBe(1);
    for (const b of town()) expect(PLACES[b.view.place!].roles).toContain((b.view.me as { role: string }).role);
    expectNoLeak(bots);
  });

  it("tracks who asks whom and forbids asking straight back", () => {
    const { bots, host } = table(4);
    const first = bots.find((b) => b.id === host.view.ask.from)!;
    const other = bots.find((b) => b !== first)!;
    const third = bots.find((b) => b !== first && b !== other)!;
    third.act({ k: "ask", id: first.id });
    expect(third.errors.at(-1)).toMatch(/lượt/);
    first.act({ k: "ask", id: other.id });
    expect(host.view.ask).toEqual({ from: first.id, to: other.id });
    other.act({ k: "ask", id: first.id });
    expect(other.errors.at(-1)).toMatch(/ngược lại/);
    other.act({ k: "ask", id: third.id });
    expect(host.view.ask).toEqual({ from: other.id, to: third.id });
    expect(host.view.asks).toHaveLength(2);
    third.session.close();
    first.act({ k: "ask", id: other.id });
    expect(host.view.ask).toEqual({ from: first.id, to: other.id });
  });

  it("catches the spy with a majority vote and scores the accuser", () => {
    const { bots, spies, town } = table(5);
    const spy = spies()[0];
    const [accuser, ...rest] = town();
    accuser.act({ k: "accuse", id: spy.id });
    expect(bots[0].view.phase).toBe("accuse");
    expectNoLeak(bots);
    spy.act({ k: "vote", yes: false });
    expect(spy.errors.at(-1)).toMatch(/bị tố cáo/);
    rest[0].act({ k: "vote", yes: true });
    expect(bots[0].view.phase).toBe("accuse");
    rest[1].act({ k: "vote", yes: true });
    expect(bots[0].view.phase).toBe("over");
    expect(bots[0].view.winner).toBe("town");
    expect(bots[0].view.spyIds).toEqual([spy.id]);
    expect(accuser.score).toBe(POINTS.accuser);
    expect(rest[0].score).toBe(POINTS.town);
    expect(spy.score).toBe(0);
  });

  it("resumes the clock when an accusation fails, and each player accuses once", () => {
    const { bots, town } = table(5);
    const [a, b, c, d] = town();
    vi.advanceTimersByTime(60_000);
    a.act({ k: "accuse", id: b.id });
    const paused = bots[0].view.paused!;
    c.act({ k: "vote", yes: true });
    expect(bots[0].view.phase).toBe("accuse");
    vi.advanceTimersByTime(ACCUSE_MS);
    expect(bots[0].view.phase).toBe("play");
    expect(Math.abs(bots[0].view.left - paused)).toBeLessThan(50);
    a.act({ k: "accuse", id: c.id });
    expect(a.errors.at(-1)).toMatch(/một lần/);
  });

  it("caps how much failed accusations can stretch the clock", () => {
    const { bots } = table(8);
    vi.advanceTimersByTime(bots[0].view.left - 1_000);
    let elapsed = 0;
    for (const [i, b] of bots.entries()) {
      b.act({ k: "accuse", id: bots[(i + 1) % bots.length].id });
      expect(bots[0].view.phase).toBe("accuse");
      vi.advanceTimersByTime(ACCUSE_MS);
      elapsed += ACCUSE_MS;
      expect(bots[0].view.phase).toBe("play");
      expect(bots[0].view.left).toBeLessThanOrEqual(5_000);
    }
    vi.advanceTimersByTime(5_000);
    elapsed += 5_000;
    expect(bots[0].view.phase).toBe("final");
    expect(elapsed).toBeLessThanOrEqual(8 * (5_000 + ACCUSE_MS));
  });

  it("rejects ballots that are not true or false", () => {
    const { bots, town } = table(5);
    const [a, b, c] = town();
    a.act({ k: "accuse", id: b.id });
    c.act({ k: "vote", yes: "yes" });
    expect(c.errors.at(-1)).toMatch(/Phiếu không hợp lệ/);
    expect(bots[0].view.vote!.no).not.toContain(c.id);
    expect(bots[0].view.vote!.yes).not.toContain(c.id);
  });

  it("gives the spies the win when the wrong person is revealed", () => {
    const { bots, spies, town } = table(4);
    const [a, b, c] = town();
    a.act({ k: "accuse", id: b.id });
    c.act({ k: "vote", yes: true });
    spies()[0].act({ k: "vote", yes: true });
    expect(bots[0].view.winner).toBe("spy");
    expect(spies()[0].score).toBe(POINTS.spy);
  });

  it("lets the spy guess the place to win at once", () => {
    const { bots, spies, town } = table(4);
    town()[0].act({ k: "guess", place: 0 });
    expect(town()[0].errors.at(-1)).toMatch(/Chỉ gián điệp/);
    const place = town()[0].view.place!;
    spies()[0].act({ k: "guess", place });
    expect(bots[0].view.winner).toBe("spy");
    expect(spies()[0].score).toBe(POINTS.spyGuess);
  });

  it("loses on a wrong guess", () => {
    const { bots, spies, town } = table(4);
    const place = (town()[0].view.place! + 1) % PLACES.length;
    spies()[0].act({ k: "guess", place });
    expect(bots[0].view.winner).toBe("town");
    expect(town()[0].score).toBe(POINTS.town);
  });

  it("runs a final vote when time is up and adds scores over rounds", () => {
    const { bots, host, spies, town } = table(4, { minutes: 5 });
    vi.advanceTimersByTime(5 * 60_000);
    expect(host.view.phase).toBe("final");
    const spy = spies()[0];
    for (const b of town()) b.act({ k: "vote", id: spy.id });
    expect(host.view.phase).toBe("final");
    spy.act({ k: "vote", id: town()[0].id });
    expect(host.view.winner).toBe("town");
    const before = bots.map((b) => b.score);
    host.send({ t: "start" });
    host.act({ k: "begin" });
    vi.advanceTimersByTime(6 * 60_000 + FINAL_MS);
    expect(host.view.winner).toBe("spy");
    for (const b of spies()) expect(b.score).toBe(before[bots.indexOf(b)] + POINTS.spy);
  });

  it("keeps watchers from the place and from chatting", () => {
    const { lobby, host } = table(3);
    const w = new Bot(lobby, "W");
    w.send({ t: "join", name: "W", token: w.token, code: host.room.code });
    expect(w.view.place).toBeUndefined();
    expect(w.view.me).toBeUndefined();
    w.send({ t: "chat", text: "địa điểm là gì?" });
    expect(w.errors.at(-1)).toMatch(/khán giả/);
  });
});
