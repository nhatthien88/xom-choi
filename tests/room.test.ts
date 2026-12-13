import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type C2S, type CaNguaView, type DrawView, GAMES, type GameId, type GianhDatView, type RoomInfo, type S2C, type TienLenView } from "../shared/protocol.ts";
import { classify } from "../server/games/tienlen.ts";
import { Lobby } from "../server/rooms.ts";

class Bot {
  room!: RoomInfo;
  view: any;
  chat: string[] = [];
  errors: string[] = [];
  left = false;
  evs: any[] = [];
  session: { message(m: C2S): void; close(): void };
  constructor(
    lobby: Lobby,
    readonly name: string,
    readonly token = `token-${name}`,
  ) {
    this.session = lobby.connect({ send: (m) => this.on(m), close: () => {} });
  }
  on(m: S2C) {
    if (m.t === "room") this.room = m.room;
    else if (m.t === "state") this.view = m.view;
    else if (m.t === "chat") this.chat.push(m.msg.text);
    else if (m.t === "history") this.chat = m.msgs.map((x) => x.text);
    else if (m.t === "err") this.errors.push(m.msg);
    else if (m.t === "left") this.left = true;
    else if (m.t === "ev") this.evs.push(m.e);
  }
  send(m: C2S) {
    this.session.message(m);
  }
  get id() {
    return this.room.you;
  }
}

function table(n: number, game: GameId) {
  const lobby = new Lobby({ allGames: true });
  const host = new Bot(lobby, "P0");
  host.send({ t: "create", name: "P0", token: host.token });
  const bots = [host];
  for (let i = 1; i < n; i++) {
    const b = new Bot(lobby, `P${i}`);
    b.send({ t: "join", name: b.name, token: b.token, code: host.room.code.toLowerCase() });
    bots.push(b);
  }
  host.send({ t: "pick", game });
  host.send({ t: "start" });
  return { lobby, bots, host };
}

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

describe("room", () => {
  it("creates, joins, chats and keeps the seat on reconnect", () => {
    const lobby = new Lobby();
    const a = new Bot(lobby, "An");
    a.send({ t: "create", name: " An ", token: a.token });
    expect(a.room.code).toMatch(/^[A-Z2-9]{6}$/);
    const b = new Bot(lobby, "Bình");
    b.send({ t: "join", name: "Bình", token: b.token, code: a.room.code });
    expect(a.room.players.map((p) => p.name)).toEqual(["An", "Bình"]);
    expect(a.room.host).toBe(a.id);
    b.send({ t: "chat", text: "chào cả nhà" });
    expect(a.chat.at(-1)).toBe("chào cả nhà");

    b.session.close();
    expect(a.room.players[1].online).toBe(false);
    const b2 = new Bot(lobby, "Bình", b.token);
    b2.send({ t: "join", name: "Bình", token: b.token, code: a.room.code });
    expect(b2.id).toBe(b.id);
    expect(a.room.players).toHaveLength(2);
    expect(a.room.players[1].online).toBe(true);
    expect(b2.chat).toContain("chào cả nhà");
  });

  it("refuses an unknown room and a game without enough players", () => {
    const lobby = new Lobby();
    const a = new Bot(lobby, "An");
    a.send({ t: "join", name: "An", token: a.token, code: "ZZZZ" });
    expect(a.errors).toEqual(["Không tìm thấy phòng này."]);
    a.send({ t: "create", name: "An", token: a.token });
    a.send({ t: "pick", game: "tienlen" });
    a.send({ t: "start" });
    expect(a.room.playing).toBe(false);
    expect(a.errors.at(-1)).toMatch(/ít nhất 2/);
  });

  it("only lets the host pick and start, and passes the host on when it leaves", () => {
    const lobby = new Lobby();
    const a = new Bot(lobby, "An");
    a.send({ t: "create", name: "An", token: a.token });
    const b = new Bot(lobby, "Bình");
    b.send({ t: "join", name: "Bình", token: b.token, code: a.room.code });
    b.send({ t: "pick", game: "cangua" });
    b.send({ t: "start" });
    expect(b.room.game).toBe("draw");
    expect(b.room.playing).toBe(false);
    a.send({ t: "leave" });
    expect(a.left).toBe(true);
    expect(b.room.host).toBe(b.id);
    expect(b.room.players).toHaveLength(1);
  });

  it("removes a room five minutes after everyone is gone", () => {
    const lobby = new Lobby();
    const a = new Bot(lobby, "An");
    a.send({ t: "create", name: "An", token: a.token });
    a.session.close();
    vi.advanceTimersByTime(4 * 60_000);
    expect(lobby.rooms.size).toBe(1);
    vi.advanceTimersByTime(2 * 60_000);
    expect(lobby.rooms.size).toBe(0);
  });
});

describe("whole games", () => {
  it.each([2, 3, 4])("tiến lên with %i players ends with a full ranking", (n) => {
    const { bots, host } = table(n, "tienlen");
    for (let step = 0; step < 2000 && host.room.playing; step++) {
      // Real players take a moment between moves; only the clock moves, no turn timer fires.
      vi.setSystemTime(Date.now() + 100);
      const v: TienLenView = host.view;
      const me = bots.find((b) => b.id === v.turn)!;
      const mine: TienLenView = me.view;
      expect(mine.hand).toHaveLength(mine.counts[me.id]);
      if (mine.pile) {
        // Try every single card, else pass.
        const before = mine.counts[me.id];
        for (const c of mine.hand) {
          me.send({ t: "act", a: { k: "play", cards: [c] } });
          if ((me.view as TienLenView).counts[me.id] < before) break;
        }
        if ((me.view as TienLenView).counts[me.id] === before) me.send({ t: "act", a: { k: "pass" } });
      } else {
        const lead = mine.mustInclude ?? mine.hand[0];
        me.send({ t: "act", a: { k: "play", cards: [lead] } });
        expect(classify([lead])?.type).toBe("single");
      }
    }
    expect(host.room.playing).toBe(false);
    const v: TienLenView = host.view;
    expect(v.result!.map((r) => r.points)).toEqual([...Array(n).keys()].reverse());
    expect(host.room.players.reduce((s, p) => s + p.score, 0)).toBe((n * (n - 1)) / 2);
  });

  it("tiến lên hides other hands and plays for a player who is away", () => {
    const { bots, host } = table(3, "tienlen");
    const v: TienLenView = host.view;
    const idle = bots.find((b) => b.id === v.turn)!;
    const other = bots.find((b) => b !== idle)!;
    expect((other.view as TienLenView).mustInclude).toBeNull();
    other.send({ t: "act", a: { k: "pass" } });
    expect(other.errors.at(-1)).toBe("Chưa tới lượt bạn.");
    vi.advanceTimersByTime(30_000);
    expect((host.view as TienLenView).turn).not.toBe(idle.id);
    expect((host.view as TienLenView).counts[idle.id]).toBe(12);
  });

  it.each([2, 3, 4])("cá ngựa with %i players ends", (n) => {
    const { bots, host } = table(n, "cangua");
    for (let step = 0; step < 200_000 && host.room.playing; step++) {
      // Real players take a moment between moves; only the clock moves, no turn timer fires.
      vi.setSystemTime(Date.now() + 100);
      const v: CaNguaView = host.view;
      const me = bots.find((b) => b.id === v.turn)!;
      me.send({ t: "act", a: v.phase === "roll" ? { k: "roll" } : { k: "move", h: v.legal[0] } });
    }
    expect(host.room.playing).toBe(false);
    const v: CaNguaView = host.view;
    const winner = v.order.indexOf(v.result![0].id);
    expect(v.horses[winner]).toEqual([56, 56, 56, 56]);
  });

  it.each([2, 4, 6])("giành đất with %i players fills the board", (n) => {
    const { bots, host } = table(n, "gianhdat");
    for (let step = 0; step < 500 && host.room.playing; step++) {
      const v: GianhDatView = host.view;
      const me = bots.find((b) => b.id === v.turn)!;
      const [q, r] = v.cells.find((c) => c[2] === -1)!;
      me.send({ t: "act", a: { k: "place", q, r } });
    }
    const v: GianhDatView = host.view;
    expect(host.room.playing).toBe(false);
    expect(v.cells.some((c) => c[2] === -1)).toBe(false);
    expect(v.counts.reduce((a, b) => a + b, 0)).toBe(v.cells.filter((c) => c[2] >= 0).length);
    const best = Math.max(...v.counts);
    expect(v.counts[v.order.indexOf(v.result![0].id)]).toBe(best);
  });

  it("vẽ đoán: only the drawer sees the word, a right guess scores and stays out of chat", () => {
    const { bots, host } = table(3, "draw");
    let v: DrawView = host.view;
    const drawer = bots.find((b) => b.id === v.drawer)!;
    const [g1, g2] = bots.filter((b) => b !== drawer);
    expect((g1.view as DrawView).choices).toBeUndefined();
    const word = (drawer.view as DrawView).choices![0];
    drawer.send({ t: "act", a: { k: "choose", word } });
    expect((g1.view as DrawView).word).toBeUndefined();
    expect((g1.view as DrawView).hint).toBe(word.replace(/[^ ]/g, "_"));

    drawer.send({ t: "chat", text: `đáp án là ${word}` });
    expect(g1.chat.join("|")).not.toContain(word);

    g1.send({ t: "chat", text: "sai rồi" });
    expect(g2.chat.at(-1)).toBe("sai rồi");
    g1.send({ t: "chat", text: word.toUpperCase() });
    expect(g2.chat.at(-1)).toBe("P" + bots.indexOf(g1) + " đã đoán đúng!");
    expect((g1.view as DrawView).word).toBe(word);
    expect((g1.view as DrawView).scores[g1.id]).toBe(100);

    g2.send({ t: "chat", text: word });
    v = host.view;
    expect(v.phase).toBe("reveal");
    expect(v.scores[drawer.id]).toBe(40);
    vi.advanceTimersByTime(5000);
    v = host.view;
    expect(v.phase).toBe("choose");
    expect(v.drawer).not.toBe(drawer.id);
  });

  it("vẽ đoán: runs to the end on timers alone", () => {
    const { host } = table(2, "draw");
    vi.advanceTimersByTime(6 * (15_000 + 80_000 + 5_000) + 1000);
    expect(host.room.playing).toBe(false);
    expect((host.view as DrawView).phase).toBe("over");
  });

  it("the host can end a game and go back to the lobby", () => {
    const { bots, host } = table(2, "gianhdat");
    bots[1].send({ t: "end" });
    expect(host.room.playing).toBe(true);
    host.send({ t: "end" });
    expect(host.room.playing).toBe(false);
    expect(host.room.seats).toEqual([]);
  });
});

describe("room: Võ đài", () => {
  it("dừng ván từ thanh trên vẫn cộng điểm trận đã thắng", () => {
    const { bots, host } = table(3, "vodai");
    vi.advanceTimersByTime(25_000);
    expect(host.view.phase).not.toBe("pick");
    bots[1].session.close();
    vi.advanceTimersByTime(12_000);
    expect(host.view.players.find((p: any) => p.id === host.id).wins).toBe(1);
    host.send({ t: "end" });
    expect(host.room.playing).toBe(false);
    expect(host.room.players.find((p) => p.id === host.id)!.score).toBe(1);
  });
});

describe("room edge cases", () => {
  const join = (lobby: Lobby, name: string, code: string, token?: string) => {
    const b = new Bot(lobby, name, token);
    b.send({ t: "join", name, token: b.token, code });
    return b;
  };

  it("keeps the score of a player who is away when the round ends", () => {
    const { lobby, bots, host } = table(2, "gianhdat");
    const away = bots[1];
    away.session.close();
    for (let i = 0; i < 400 && host.room.playing; i++) vi.advanceTimersByTime(30_000);
    expect(host.room.playing).toBe(false);
    const before = host.room.players.find((p) => p.id === away.id)!;
    const back = join(lobby, "P1", host.room.code, away.token);
    expect(back.id).toBe(away.id);
    expect(back.room.players.find((p) => p.id === away.id)!.score).toBe(before.score);
  });

  it("keeps the score of a player who is still away when the next round starts", () => {
    const { lobby, bots, host } = table(3, "gianhdat");
    const away = bots[2];
    away.session.close();
    for (let i = 0; i < 400 && host.room.playing; i++) vi.advanceTimersByTime(30_000);
    const before = host.room.players.find((p) => p.id === away.id)!.score;
    host.send({ t: "pick", game: "tienlen" });
    host.send({ t: "start" });
    expect(host.room.playing).toBe(true);
    const back = join(lobby, "P2", host.room.code, away.token);
    expect(back.id).toBe(away.id);
    expect(back.room.players.find((p) => p.id === away.id)!.score).toBe(before);
  });

  it("shows the new host what only the host may do in the running game", () => {
    const { bots, host } = table(2, "nuoithu");
    expect(host.view.canRename).toBe(true);
    expect(bots[1].view.canRename).toBe(false);
    host.session.close();
    expect(bots[1].room.host).toBe(bots[1].id);
    expect(bots[1].view.canRename).toBe(true);
  });

  it("gives the room to whoever comes into a room everyone left", () => {
    const lobby = new Lobby();
    const a = new Bot(lobby, "An");
    a.send({ t: "create", name: "An", token: a.token });
    a.session.close();
    const b = join(lobby, "Bình", a.room.code);
    // A stranger who just found the code does not get the room straight away.
    expect(b.room.host).toBe(a.id);
    b.session.close();
    const again = join(lobby, "Bình", a.room.code, b.token);
    expect(again.room.host).toBe(a.id);
    vi.advanceTimersByTime(61_000);
    again.send({ t: "chat", text: "có ai không" });
    expect(again.room.host).toBe(again.id);
  });

  it("lets a newcomer take the place of someone who went away from a full lobby", () => {
    const lobby = new Lobby();
    const bots = [new Bot(lobby, "P0")];
    bots[0].send({ t: "create", name: "P0", token: bots[0].token });
    const code = bots[0].room.code;
    for (let i = 1; i < 8; i++) bots.push(join(lobby, `P${i}`, code));
    expect(join(lobby, "Thừa", code).errors).toEqual(["Phòng đã đủ người."]);
    bots[7].session.close();
    expect(join(lobby, "Vội", code).errors).toEqual(["Phòng đã đủ người."]);
    vi.advanceTimersByTime(121_000);
    const late = join(lobby, "Muộn", code);
    expect(late.errors).toEqual([]);
    expect(late.room.players.map((p) => p.name)).not.toContain("P7");
  });

  it("keeps names apart and drops hidden characters", () => {
    const lobby = new Lobby();
    const a = new Bot(lobby, "An");
    a.send({ t: "create", name: "An", token: a.token });
    const b = join(lobby, "an", a.room.code);
    const c = join(lobby, "B\u202eình\u200b", a.room.code);
    const d = join(lobby, "Bi\u200d\u0300nh", a.room.code);
    expect(a.room.players.map((p) => p.name)).toEqual(["An", "an 2", "Bình", "Bình 2"]);
    expect(d.errors).toEqual([]);
    expect(b.errors).toEqual([]);
    expect(c.errors).toEqual([]);
  });

  it("does not let a watcher give the drawing away", () => {
    const { lobby, bots, host } = table(2, "draw");
    const drawer = bots.find((b) => (b.view as DrawView).choices)!;
    const word = (drawer.view as DrawView).choices![0];
    drawer.send({ t: "act", a: { k: "choose", word } });
    const watcher = join(lobby, "Xem", host.room.code);
    watcher.send({ t: "chat", text: `là ${word} đó` });
    watcher.send({ t: "chat", text: "vẽ đẹp ghê" });
    watcher.send({ t: "chat", text: `${word}xyz hả` });
    const guesser = bots.find((b) => b !== drawer)!;
    expect(guesser.chat).not.toContain(`là ${word} đó`);
    expect(guesser.chat).toContain("vẽ đẹp ghê");
    expect(guesser.chat).toContain(`${word}xyz hả`);
  });

  it("sends the older tab home when the same browser joins twice", () => {
    const lobby = new Lobby();
    const a = new Bot(lobby, "An");
    a.send({ t: "create", name: "An", token: a.token });
    const again = join(lobby, "An", a.room.code, a.token);
    expect(a.left).toBe(true);
    expect(again.id).toBe(a.id);
  });

  it("stops repeated wrong room codes and survives malformed fields", () => {
    const lobby = new Lobby();
    const a = new Bot(lobby, "An");
    a.send({ t: "create", name: "An", token: a.token });
    const bad = new Bot(lobby, "X");
    expect(() => bad.send({ t: "join", name: { toString: 1 }, token: { toString: 1 }, code: { toString: 1 } } as any)).not.toThrow();
    for (let i = 0; i < 10; i++) join(lobby, "Khách", "ZZZ" + (i % 8 + 2));
    const blocked = join(lobby, "Khách", a.room.code);
    expect(blocked.errors[0]).toMatch(/thử nhiều quá/);
    vi.advanceTimersByTime(61_000);
    expect(join(lobby, "Khách", a.room.code).errors).toEqual([]);
  });
});

describe("hardening", () => {
  const join = (lobby: Lobby, name: string, code: string, token?: string) => {
    const b = new Bot(lobby, name, token);
    b.send({ t: "join", name, token: b.token, code });
    return b;
  };

  it("refuses to pick a hidden game", () => {
    const lobby = new Lobby();
    const a = new Bot(lobby, "An");
    a.send({ t: "create", name: "An", token: a.token });
    for (const g of GAMES.filter((x) => x.hidden)) a.send({ t: "pick", game: g.id });
    expect(a.room.game).toBe("draw");
    a.send({ t: "pick", game: "tienlen" });
    expect(a.room.game).toBe("tienlen");
  });

  it("does not hand earlier chat to a newcomer, only to someone coming back", () => {
    const lobby = new Lobby();
    const a = new Bot(lobby, "An");
    a.send({ t: "create", name: "An", token: a.token });
    a.send({ t: "chat", text: "bí mật" });
    const b = join(lobby, "Bình", a.room.code);
    expect(b.chat).not.toContain("bí mật");
    a.session.close();
    const back = join(lobby, "An", a.room.code, a.token);
    expect(back.chat).toContain("bí mật");
    b.session.close();
    const bBack = join(lobby, "Bình", a.room.code, b.token);
    expect(bBack.chat).not.toContain("bí mật");
  });

  it("drops actions sent faster than anyone could play", () => {
    const { bots, host } = table(2, "draw");
    const drawer = bots.find((b) => b.id === host.view.drawer)!;
    const other = bots.find((b) => b !== drawer)!;
    drawer.send({ t: "act", a: { k: "choose", word: drawer.view.choices[0] } });
    other.evs = [];
    for (let i = 0; i < 500; i++) drawer.send({ t: "act", a: { k: "seg", s: i, c: "#000000", w: 4, p: [0.1, 0.1, 0.2, 0.2] } });
    const got = other.evs.filter((e) => e.k === "seg").length;
    expect(got).toBeGreaterThan(40);
    expect(got).toBeLessThan(100);
  });

  it("lets each player ask for the whole drawing only now and then", () => {
    const { bots } = table(2, "draw");
    const b = bots[1];
    b.evs = [];
    b.send({ t: "act", a: { k: "sync" } });
    b.send({ t: "act", a: { k: "sync" } });
    expect(b.evs.filter((e) => e.k === "segs")).toHaveLength(1);
    vi.advanceTimersByTime(2_100);
    b.send({ t: "act", a: { k: "sync" } });
    expect(b.evs.filter((e) => e.k === "segs")).toHaveLength(2);
  });

  it("forgets stale addresses first, so one guesser stays counted when the list fills up", () => {
    const lobby = new Lobby();
    const guess = (from: string) => {
      const errs: string[] = [];
      lobby.connect({ send: (m) => void (m.t === "err" && errs.push(m.msg)), close: () => {} }, from).message({ t: "join", name: "X", token: "token-xxxx", code: "ZZZZZZ" });
      return errs[0];
    };
    for (let i = 0; i < 10_000; i++) guess(`old-${i}`);
    vi.advanceTimersByTime(61_000);
    for (let i = 0; i < 10; i++) guess("me");
    for (let i = 0; i < 50; i++) guess(`new-${i}`);
    expect(guess("me")).toMatch(/thử nhiều quá/);
  });

  it("lets the host lock the room against newcomers but not against people coming back", () => {
    const lobby = new Lobby();
    const a = new Bot(lobby, "An");
    a.send({ t: "create", name: "An", token: a.token });
    const b = new Bot(lobby, "Bình");
    b.send({ t: "join", name: "Bình", token: b.token, code: a.room.code });
    b.send({ t: "lock", on: true });
    expect(a.room.locked).toBe(false);
    a.send({ t: "lock", on: true });
    expect(b.room.locked).toBe(true);
    const c = new Bot(lobby, "Chi");
    c.send({ t: "join", name: "Chi", token: c.token, code: a.room.code });
    expect(c.errors.at(-1)).toMatch(/khóa/);
    b.session.close();
    const b2 = new Bot(lobby, "Bình", b.token);
    b2.send({ t: "join", name: "Bình", token: b.token, code: a.room.code });
    expect(b2.room?.you).toBe(b.id);
    a.send({ t: "lock", on: false });
    const c2 = new Bot(lobby, "Chi");
    c2.send({ t: "join", name: "Chi", token: c.token, code: a.room.code });
    expect(c2.room.players).toHaveLength(3);
  });

  it("lets only the host kick, and the kicked token stays out", () => {
    const lobby = new Lobby();
    const a = new Bot(lobby, "An");
    a.send({ t: "create", name: "An", token: a.token });
    const b = new Bot(lobby, "Bình");
    b.send({ t: "join", name: "Bình", token: b.token, code: a.room.code });
    const c = new Bot(lobby, "Chi");
    c.send({ t: "join", name: "Chi", token: c.token, code: a.room.code });
    b.send({ t: "kick", id: c.id });
    b.send({ t: "kick", id: a.id });
    expect(a.room.players).toHaveLength(3);
    a.send({ t: "kick", id: a.id });
    a.send({ t: "kick", id: c.id });
    expect(c.left).toBe(true);
    expect(a.room.players.map((p) => p.name)).toEqual(["An", "Bình"]);
    const heard = a.chat.length;
    c.send({ t: "chat", text: "vẫn ở đây" });
    expect(a.chat.length).toBe(heard);
    const c2 = new Bot(lobby, "Chi", c.token);
    c2.send({ t: "join", name: "Chi", token: c.token, code: a.room.code });
    expect(c2.errors.at(-1)).toMatch(/mời ra/);
  });

  it("kicks a seated player only once the round is over", () => {
    const { bots, host } = table(3, "baucua");
    host.send({ t: "kick", id: bots[2].id });
    expect(host.errors.at(-1)).toMatch(/hết ván/);
    expect(host.room.players).toHaveLength(3);
    host.send({ t: "end" });
    host.send({ t: "kick", id: bots[2].id });
    expect(host.room.players).toHaveLength(2);
  });

  it("ignores a tab that another tab of the same player replaced", () => {
    const lobby = new Lobby();
    const a = new Bot(lobby, "An");
    a.send({ t: "create", name: "An", token: a.token });
    const b = new Bot(lobby, "Bình");
    b.send({ t: "join", name: "Bình", token: b.token, code: a.room.code });
    const a2 = new Bot(lobby, "An", a.token);
    a2.send({ t: "join", name: "An", token: a.token, code: a.room.code });
    a.send({ t: "lock", on: true });
    a.send({ t: "kick", id: b.id });
    expect(a2.room.locked).toBe(false);
    expect(a2.room.players).toHaveLength(2);
  });
});
