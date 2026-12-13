import { randomBytes, randomInt } from "node:crypto";
import { type C2S, type ChatMsg, GAMES, type GameId, MAX_ROOM, type PublicRoom, ROOM_CODE_LEN, type RoomInfo, type S2C } from "../shared/protocol.ts";
import { FACTORIES } from "./games/index.ts";
import type { Game } from "./games/types.ts";

export interface Conn {
  send(m: S2C): void;
  close(): void;
}

interface Player {
  id: string;
  token: string;
  name: string;
  score: number;
  conn: Conn | null;
  chatTimes: number[];
  /** Actions this player may still send right now; refills over time. */
  acts: number;
  actsAt: number;
  /** Chat from before this id was said before the player came in. */
  since: number;
  /** When the player's connection went away. */
  awaySince: number;
  joinedAt: number;
}

const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const EMPTY_ROOM_MS = 5 * 60_000;
/** A newcomer may take the place of someone away this long from a full room. */
const AWAY_EVICT_MS = 2 * 60_000;
/** A newcomer runs the room only once its host has been away this long. */
const HOST_TAKEOVER_MS = 60_000;
const HISTORY = 50;
const MAX_ROOMS = 2000;
const CREATES_PER_MIN = 10;
const MISSES_PER_MIN = 10;
/** The home page asks every 5s: room for more open pages than sockets one address may hold (MAX_PER_ADDR). */
const LISTS_PER_MIN = 600;
/** A whole classroom behind one router (MAX_PER_ADDR sockets) can quick-play in the same minute. */
const QUICKS_PER_MIN = 60;
const LIST_CACHE_MS = 1000;
const MAX_LISTED = 30;
/** Addresses remembered for rate limits; beyond this the least recently seen are forgotten first. */
const MAX_TRACKED = 10_000;
/** Enough for smooth drawing and quick tapping, far too few to swamp a room. */
const ACT_BURST = 80;
const ACTS_PER_SEC = 40;

/** Unpredictable numbers, so dice and shuffles cannot be worked out from earlier ones. */
export const secureRandom = () => randomInt(2 ** 48 - 1) / (2 ** 48 - 1);

const str = (s: unknown) => (typeof s === "string" ? s : "");
// Control, invisible and direction-changing characters let one name pass for another.
const cleanName = (s: unknown) =>
  str(s)
    .replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\u115F\u1160\u3164\uFFA0]/gu, "")
    .normalize("NFC")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 16);
const nameKey = (s: string) => s.toLocaleLowerCase("vi");

export class Room {
  players: Player[] = [];
  hostId = "";
  gameId: GameId = "draw";
  game: Game | null = null;
  seats: string[] = [];
  playing = false;
  locked = false;
  isPublic = false;
  /** Tokens of people the host sent away; they cannot come back. */
  private banned = new Set<string>();
  private history: ChatMsg[] = [];
  private chatSeq = 0;
  private reaper: ReturnType<typeof setTimeout> | null = null;

  constructor(
    readonly code: string,
    private onEmpty: () => void,
    private rng: () => number = secureRandom,
    /** Also allow the games that are hidden from players. */
    private allGames = false,
  ) {}

  /** Public, open and waiting for players: what the home page shows, else null. */
  listing(): PublicRoom | null {
    if (!this.isPublic || this.locked || this.playing) return null;
    const host = this.find(this.hostId);
    if (!host?.conn || this.players.length >= MAX_ROOM) return null;
    // Away players keep their place and may come back, so they count too.
    const n = this.players.length;
    const max = Math.min(MAX_ROOM, GAMES.find((g) => g.id === this.gameId)!.max);
    if (n >= max) return null;
    return { code: this.code, game: this.gameId, host: host.name, n, max };
  }

  private find(id: string) {
    return this.players.find((p) => p.id === id);
  }

  join(token: string, name: string, conn: Conn): Player | string {
    if (this.banned.has(token)) return "Bạn đã bị mời ra khỏi phòng này.";
    let p = this.players.find((x) => x.token === token);
    if (!p && this.locked) return "Phòng đã khóa, không nhận người mới.";
    if (!p && this.players.length >= MAX_ROOM) {
      // Someone who went away and is not in the running round gives up the place.
      const away = this.players.find((x) => !x.conn && Date.now() - x.awaySince >= AWAY_EVICT_MS && !(this.playing && this.seats.includes(x.id)));
      if (!away) return "Phòng đã đủ người.";
      this.players = this.players.filter((x) => x !== away);
    }
    // Only someone who was already here gets the earlier chat back.
    conn.send({ t: "history", msgs: p ? this.history.filter((m) => m.id > p!.since) : [] });
    if (p) {
      p.conn?.send({ t: "err", msg: "Bạn vừa vào phòng này ở một tab khác." });
      p.conn?.send({ t: "left" });
      p.conn?.close();
      p.conn = conn;
      if (name) p.name = this.uniqueName(name, p);
    } else {
      name = this.uniqueName(name);
      p = { id: randomBytes(6).toString("hex"), token, name, score: 0, conn, chatTimes: [], acts: ACT_BURST, actsAt: Date.now(), since: this.chatSeq, awaySince: 0, joinedAt: Date.now() };
      this.players.push(p);
      if (!this.hostId) this.hostId = p.id;
      this.say(`${p.name} vào phòng.`);
    }
    this.claimHost(p);
    if (this.reaper) clearTimeout(this.reaper);
    this.reaper = null;
    this.sendRoom();
    if (this.game) conn.send({ t: "state", game: this.gameId, view: this.game.view(p.id) });
    this.game?.presence?.();
    return p;
  }

  private uniqueName(name: string, self?: Player) {
    const taken = new Set(this.players.filter((x) => x !== self).map((x) => nameKey(x.name)));
    if (!taken.has(nameKey(name))) return name;
    for (let i = 2; ; i++) {
      const n = `${name.slice(0, 13)} ${i}`;
      if (!taken.has(nameKey(n))) return n;
    }
  }

  /** Someone who was here before the host left gets the room at once; anyone else only after a while. */
  private claimHost(p: Player) {
    const h = this.find(this.hostId);
    if (h?.conn || h === p) return false;
    if (h && p.joinedAt >= h.awaySince && Date.now() - h.awaySince < HOST_TAKEOVER_MS) return false;
    this.hostId = p.id;
    return true;
  }

  /** The socket closed. The player stays listed as away and can come back with the same token. */
  drop(p: Player, conn: Conn) {
    if (p.conn !== conn) return;
    p.conn = null;
    p.awaySince = Date.now();
    if (this.seats.includes(p.id) && this.playing) {
      this.say(`${p.name} mất kết nối.`);
      this.game?.presence?.();
    }
    this.afterGone(p);
  }

  leave(p: Player) {
    p.conn?.send({ t: "left" });
    p.conn = null;
    p.awaySince = Date.now();
    if (this.playing && this.seats.includes(p.id)) this.game?.presence?.();
    else this.remove(p);
    this.afterGone(p);
  }

  private kick(id: unknown) {
    const p = this.players.find((x) => x.id === id);
    if (!p || p.id === this.hostId) return;
    // Games keep showing everyone they started with, so a seat only empties between rounds.
    if (this.playing && this.seats.includes(p.id)) throw new Error("Đợi hết ván mới mời được người đang chơi.");
    this.banned.add(p.token);
    p.conn?.send({ t: "err", msg: "Chủ phòng đã mời bạn ra khỏi phòng." });
    p.conn?.send({ t: "left" });
    p.conn?.close();
    p.conn = null;
    this.players = this.players.filter((x) => x !== p);
    this.say(`${p.name} đã bị mời ra khỏi phòng.`);
    this.afterGone(p);
  }

  private remove(p: Player) {
    this.players = this.players.filter((x) => x !== p);
    this.say(`${p.name} rời phòng.`);
  }

  private afterGone(p: Player) {
    const was = this.hostId;
    if (this.hostId === p.id) this.hostId = this.players.find((x) => x.conn)?.id ?? this.hostId;
    if (this.players.every((x) => !x.conn)) {
      this.reaper ??= setTimeout(() => {
        this.game?.dispose();
        this.onEmpty();
      }, EMPTY_ROOM_MS);
    }
    this.sendRoom();
    // A game may show the host things nobody else gets.
    if (this.hostId !== was) this.sendState();
  }

  handle(p: Player, m: C2S) {
    if (!this.players.includes(p)) return;
    if (this.claimHost(p)) {
      this.sendRoom();
      this.sendState();
    }
    try {
      this.dispatch(p, m);
    } catch (e) {
      p.conn?.send({ t: "err", msg: e instanceof Error ? e.message : "Có lỗi xảy ra." });
    }
  }

  private dispatch(p: Player, m: C2S) {
    const isHost = p.id === this.hostId;
    switch (m.t) {
      case "chat":
        return this.chat(p, m.text);
      case "pick":
        if (!isHost || this.game) return;
        if (!GAMES.some((g) => g.id === m.game && (this.allGames || !g.hidden))) return;
        this.gameId = m.game;
        return this.sendRoom();
      case "start":
        if (!isHost) return;
        return this.start();
      case "end":
        if (!isHost || !this.game) return;
        if (this.playing) {
          this.say("Chủ phòng đã dừng ván chơi.");
          this.game.stop?.();
        }
        return this.toLobby();
      case "leave":
        return this.leave(p);
      case "lock":
        if (!isHost) return;
        this.locked = !!m.on;
        this.say(this.locked ? "Chủ phòng đã khóa phòng, không nhận người mới." : "Chủ phòng đã mở khóa phòng.");
        if (this.isPublic) this.say(this.locked ? "Phòng đang khóa nên tạm ẩn khỏi trang chủ." : "Phòng hiện lại trên trang chủ.");
        return this.sendRoom();
      case "public":
        if (!isHost || this.isPublic === !!m.on) return;
        this.isPublic = !!m.on;
        this.say(this.isPublic ? "Phòng đã công khai: người lạ thấy phòng ở trang chủ và vào được." : "Phòng không còn công khai.");
        return this.sendRoom();
      case "kick":
        if (!isHost) return;
        return this.kick(m.id);
      case "act":
        if (!this.game || !this.playing || !this.allowAct(p)) return;
        return this.game.act(p.id, m.a);
    }
  }

  private allowAct(p: Player) {
    const now = Date.now();
    p.acts = Math.min(ACT_BURST, p.acts + ((now - p.actsAt) * ACTS_PER_SEC) / 1000);
    p.actsAt = now;
    if (p.acts < 1) return false;
    p.acts--;
    return true;
  }

  private start() {
    if (this.playing) return;
    const info = GAMES.find((g) => g.id === this.gameId)!;
    const ready = this.players.filter((x) => x.conn);
    const min = info.minHumans ?? info.min;
    if (ready.length < min) throw new Error(`${info.name} cần ít nhất ${min} người.`);
    if (ready.length > info.max) throw new Error(`${info.name} chỉ chơi tối đa ${info.max} người.`);
    const bots = this.game?.bots?.();
    this.game?.dispose();
    this.seats = ready.map((x) => x.id);
    this.playing = true;
    this.say(`Bắt đầu chơi ${info.name}!`);
    this.game = FACTORIES[this.gameId](
      ready.map((x) => ({ id: x.id, name: x.name })),
      {
        update: () => this.sendState(),
        updateFor: (ids) => {
          if (!this.game) return;
          for (const x of this.players) if (ids.includes(x.id)) x.conn?.send({ t: "state", game: this.gameId, view: this.game.view(x.id) });
        },
        emit: (e, target) => {
          const m: S2C = { t: "ev", e };
          for (const x of this.players) {
            if (target?.only && x.id !== target.only) continue;
            if (target?.except === x.id) continue;
            x.conn?.send(m);
          }
        },
        say: (text, kind) => this.say(text, kind),
        online: (id) => !!this.find(id)?.conn,
        isHost: (id) => id === this.hostId,
        finish: (result, opts) => {
          for (const r of result) {
            const x = this.find(r.id);
            if (x) x.score += r.points;
          }
          this.playing = false;
          const winner = this.find(result[0]?.id ?? "");
          if (winner && !opts?.quiet) this.say(`${winner.name} thắng ván này!`, "good");
          this.sendRoom();
        },
        rng: this.rng,
      },
      bots,
    );
    this.sendRoom();
    this.sendState();
  }

  private toLobby() {
    this.game?.dispose();
    this.game = null;
    this.playing = false;
    this.seats = [];
    this.sendRoom();
  }

  private chat(p: Player, raw: string) {
    const text = String(raw ?? "").replace(/\s+/g, " ").trim().slice(0, 200);
    if (!text) return;
    const now = Date.now();
    p.chatTimes = p.chatTimes.filter((t) => now - t < 4000);
    if (p.chatTimes.length >= 6) throw new Error("Bạn nhắn nhanh quá, chậm lại chút nhé.");
    p.chatTimes.push(now);
    if (this.playing && this.game?.chat?.(p.id, text) === "block") return;
    this.post({ id: ++this.chatSeq, from: p.id, name: p.name, text, kind: "user" });
  }

  say(text: string, kind: "sys" | "good" = "sys") {
    this.post({ id: ++this.chatSeq, text, kind });
  }

  private post(msg: ChatMsg) {
    this.history.push(msg);
    if (this.history.length > HISTORY) this.history.shift();
    const m: S2C = { t: "chat", msg };
    for (const x of this.players) x.conn?.send(m);
  }

  private sendRoom() {
    for (const x of this.players) {
      if (!x.conn) continue;
      const room: RoomInfo = {
        code: this.code,
        you: x.id,
        host: this.hostId,
        players: this.players.map((q) => ({ id: q.id, name: q.name, online: !!q.conn, score: q.score })),
        game: this.gameId,
        playing: this.playing,
        seats: this.game ? this.seats : [],
        locked: this.locked,
        public: this.isPublic,
      };
      x.conn.send({ t: "room", room });
    }
  }

  private sendState() {
    if (!this.game) return;
    for (const x of this.players) x.conn?.send({ t: "state", game: this.gameId, view: this.game.view(x.id) });
  }
}

export class Lobby {
  rooms = new Map<string, Room>();
  /** Recent room creations and wrong room codes per address. */
  private attempts = new Map<string, number[]>();
  private listCache: PublicRoom[] = [];
  private listAt = -Infinity;

  constructor(private opts: { allGames?: boolean } = {}) {}

  create(): Room {
    let code: string;
    do {
      const b = randomBytes(ROOM_CODE_LEN);
      code = [...b].map((x) => CODE_CHARS[x % CODE_CHARS.length]).join("");
    } while (this.rooms.has(code));
    const room = new Room(code, () => this.rooms.delete(code), secureRandom, this.opts.allGames);
    this.rooms.set(code, room);
    return room;
  }

  /** Public rooms waiting for players, fullest first; null when this address asks too often. */
  publicRooms(from = ""): PublicRoom[] | null {
    const key = `list:${from}`;
    if (this.limited(key, LISTS_PER_MIN)) return null;
    this.count(key);
    const now = Date.now();
    if (now - this.listAt >= LIST_CACHE_MS) {
      this.listAt = now;
      this.listCache = this.waiting().slice(0, MAX_LISTED);
    }
    return this.listCache;
  }

  private waiting(game?: GameId) {
    const list: PublicRoom[] = [];
    for (const r of this.rooms.values()) {
      const l = r.listing();
      if (l && (!game || l.game === game)) list.push(l);
    }
    return list.sort((a, b) => b.n - a.n);
  }

  private limited(key: string, max: number) {
    const now = Date.now();
    const recent = (this.attempts.get(key) ?? []).filter((t) => now - t < 60_000);
    if (recent.length) this.attempts.set(key, recent);
    else this.attempts.delete(key);
    return recent.length >= max;
  }

  private count(key: string) {
    const now = Date.now();
    const list = [...(this.attempts.get(key) ?? []), now];
    // Re-inserting keeps the map ordered from least to most recently seen.
    this.attempts.delete(key);
    // The first keys are the least recently seen, so dropping from the front costs nothing extra.
    for (const k of this.attempts.keys()) {
      if (this.attempts.size < MAX_TRACKED) break;
      this.attempts.delete(k);
    }
    this.attempts.set(key, list);
  }

  /** One connection: the first message picks the room, the rest go to it. */
  connect(conn: Conn, from = "") {
    let room: Room | null = null;
    let player: Player | null = null;
    return {
      message: (m: C2S) => {
        if (m.t === "create" || m.t === "join" || m.t === "quick") {
          if (room) return;
          const name = cleanName(m.name);
          const token = str(m.token);
          if (!name) return conn.send({ t: "err", msg: "Hãy nhập tên của bạn." });
          if (token.length < 8 || token.length > 64) return conn.send({ t: "err", msg: "Phiên không hợp lệ." });
          if (m.t === "quick") {
            // Each search walks every room, so it is metered even when it ends in a join.
            if (this.limited(`quick:${from}`, QUICKS_PER_MIN)) return conn.send({ t: "err", msg: "Bạn thử nhiều quá, chờ một phút rồi thử lại nhé." });
            this.count(`quick:${from}`);
            const info = GAMES.find((g) => g.id === m.game && (this.opts.allGames || !g.hidden));
            if (!info) return conn.send({ t: "err", msg: "Không có trò này." });
            for (const l of this.waiting(info.id)) {
              const target = this.rooms.get(l.code)!;
              const r = target.join(token, name, conn);
              if (typeof r === "string") continue;
              room = target;
              player = r;
              return;
            }
          }
          const creating = m.t !== "join";
          if (this.limited(`${creating ? "create" : "join"}:${from}`, creating ? CREATES_PER_MIN : MISSES_PER_MIN)) return conn.send({ t: "err", msg: "Bạn thử nhiều quá, chờ một phút rồi thử lại nhé." });
          if (creating && this.rooms.size >= MAX_ROOMS) return conn.send({ t: "err", msg: "Máy chủ đang đầy phòng, thử lại sau nhé." });
          const target = m.t === "join" ? this.rooms.get(str(m.code).toUpperCase().trim()) : this.create();
          if (!target) {
            this.count(`join:${from}`);
            return conn.send({ t: "err", msg: "Không tìm thấy phòng này." });
          }
          if (creating) this.count(`create:${from}`);
          if (m.t === "quick") {
            target.isPublic = true;
            target.gameId = m.game;
          }
          const r = target.join(token, name, conn);
          if (typeof r === "string") return conn.send({ t: "err", msg: r });
          room = target;
          player = r;
          return;
        }
        // A tab replaced by a newer one, or a kicked player, no longer speaks for the player.
        if (!room || !player || player.conn !== conn) return;
        room.handle(player, m);
        if (m.t === "leave") room = player = null;
      },
      close: () => {
        if (room && player) room.drop(player, conn);
      },
    };
  }
}
