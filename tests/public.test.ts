import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { C2S, RoomInfo, S2C } from "../shared/protocol.ts";
import { Lobby } from "../server/rooms.ts";

class Bot {
  room!: RoomInfo;
  errors: string[] = [];
  chat: string[] = [];
  session: { message(m: C2S): void; close(): void };
  constructor(
    lobby: Lobby,
    readonly name: string,
    readonly token = `token-${name}`,
    from = "",
  ) {
    this.session = lobby.connect({ send: (m: S2C) => (m.t === "room" ? (this.room = m.room) : m.t === "err" ? this.errors.push(m.msg) : m.t === "chat" && this.chat.push(m.msg.text)), close: () => {} }, from);
  }
  send(m: C2S) {
    this.session.message(m);
  }
}

const host = (lobby: Lobby, name = "An") => {
  const b = new Bot(lobby, name);
  b.send({ t: "create", name, token: b.token });
  return b;
};
const list = (lobby: Lobby, from = "") => {
  vi.advanceTimersByTime(1100);
  return lobby.publicRooms(from);
};

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

describe("public rooms", () => {
  it("lists only rooms the host made public, with minimal data", () => {
    const lobby = new Lobby();
    const a = host(lobby);
    expect(a.room.public).toBe(false);
    expect(list(lobby)).toEqual([]);
    const b = new Bot(lobby, "Bình");
    b.send({ t: "join", name: "Bình", token: b.token, code: a.room.code });
    b.send({ t: "public", on: true });
    expect(a.room.public).toBe(false);
    a.send({ t: "public", on: true });
    expect(a.room.public).toBe(true);
    expect(list(lobby)).toEqual([{ code: a.room.code, game: "draw", host: "An", n: 2, max: 8 }]);
    expect(JSON.stringify(list(lobby))).not.toContain("token");
    a.send({ t: "public", on: false });
    expect(list(lobby)).toEqual([]);
    a.send({ t: "lock", on: true });
    expect(a.chat.at(-1)).toBe("Chủ phòng đã khóa phòng, không nhận người mới.");
  });

  it("hides locked, full, playing and empty rooms", () => {
    const lobby = new Lobby();
    const a = host(lobby);
    a.send({ t: "public", on: true });
    a.send({ t: "pick", game: "tienlen" });
    a.send({ t: "lock", on: true });
    expect(list(lobby)).toEqual([]);
    expect(a.chat.at(-1)).toBe("Phòng đang khóa nên tạm ẩn khỏi trang chủ.");
    a.send({ t: "lock", on: false });
    expect(a.room.public).toBe(true);
    expect(a.chat.at(-1)).toBe("Phòng hiện lại trên trang chủ.");
    const others = [1, 2, 3].map((i) => {
      const b = new Bot(lobby, `P${i}`);
      b.send({ t: "join", name: b.name, token: b.token, code: a.room.code });
      return b;
    });
    expect(list(lobby)).toEqual([]);
    others[2].send({ t: "leave" });
    expect(list(lobby)).toMatchObject([{ n: 3, max: 4 }]);
    a.send({ t: "start" });
    expect(list(lobby)).toEqual([]);
    a.send({ t: "end" });
    expect(list(lobby)).toHaveLength(1);
    a.session.close();
    others.forEach((b) => b.session.close());
    expect(list(lobby)).toEqual([]);
  });

  it("rate limits the list per address and caches it briefly", () => {
    const lobby = new Lobby();
    const a = host(lobby);
    a.send({ t: "public", on: true });
    expect(lobby.publicRooms("x")).toHaveLength(1);
    a.send({ t: "public", on: false });
    expect(lobby.publicRooms("x")).toHaveLength(1);
    // Two lists so far; count how many more pass before the limit.
    let n = 2;
    while (lobby.publicRooms("x")) n++;
    expect(n).toBe(600);
    vi.advanceTimersByTime(1100);
    expect(lobby.publicRooms("y")).toEqual([]);
    expect(lobby.publicRooms("x")).toBeNull();
  });

  it("quick play joins the fullest waiting room of that game, else opens a public one", () => {
    const lobby = new Lobby();
    const a = new Bot(lobby, "An");
    a.send({ t: "quick", name: "An", token: a.token, game: "bong" });
    expect(a.room).toMatchObject({ game: "bong", public: true, host: a.room.you });
    const b = new Bot(lobby, "Bình");
    b.send({ t: "quick", name: "Bình", token: b.token, game: "bong" });
    expect(b.room.code).toBe(a.room.code);
    const c = new Bot(lobby, "Chi");
    c.send({ t: "quick", name: "Chi", token: c.token, game: "noitu" });
    expect(c.room.code).not.toBe(a.room.code);
    expect(c.room.game).toBe("noitu");
    const d = new Bot(lobby, "Dũng");
    d.send({ t: "quick", name: "Dũng", token: d.token, game: "gianhdat" });
    expect(d.errors).toEqual(["Không có trò này."]);
    const e = new Bot(lobby, "\u202e");
    e.send({ t: "quick", name: "\u202e", token: e.token, game: "bong" });
    expect(e.errors).toEqual(["Hãy nhập tên của bạn."]);
  });

  it("quick play counts against the room creation limit only when it opens a room", () => {
    const lobby = new Lobby();
    for (let i = 0; i < 10; i++) {
      const b = new Bot(lobby, `P${i}`, `token-P${i}`, "addr");
      b.send({ t: "quick", name: b.name, token: b.token, game: "masoi" });
      expect(b.errors).toEqual([]);
    }
    expect(lobby.rooms.size).toBe(2);
    for (let i = 10; i < 60; i++) new Bot(lobby, `P${i}`, `token-P${i}`, "addr").send({ t: "quick", name: `P${i}`, token: `token-P${i}`, game: "bong" });
    const late = new Bot(lobby, "Late", "token-late", "addr");
    late.send({ t: "quick", name: "Late", token: late.token, game: "bong" });
    expect(late.errors).toEqual(["Bạn thử nhiều quá, chờ một phút rồi thử lại nhé."]);
  });

  it("counts away players, who may come back, against the game's limit", () => {
    const lobby = new Lobby();
    const a = host(lobby);
    a.send({ t: "public", on: true });
    a.send({ t: "pick", game: "tienlen" });
    const bots = [1, 2, 3].map((i) => {
      const b = new Bot(lobby, `P${i}`);
      b.send({ t: "join", name: b.name, token: b.token, code: a.room.code });
      return b;
    });
    bots[2].session.close();
    expect(list(lobby)).toEqual([]);
    const q = new Bot(lobby, "Quang");
    q.send({ t: "quick", name: "Quang", token: q.token, game: "tienlen" });
    expect(q.errors).toEqual([]);
    expect(q.room.code).not.toBe(a.room.code);
  });
});
