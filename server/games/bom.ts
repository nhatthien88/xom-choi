import type { Ranked } from "../../shared/protocol.ts";
import {
  BOM_MAPS,
  type BomMap,
  fuseMs,
  MAP_IDS,
  type MapId,
  type MoveState,
  normDir,
  PLAYER_R,
  SHOE_MS,
  SHOE_R,
  SKIN_IDS,
  type SkinId,
  stepMove,
  TAG_DIST,
  TICK_MS,
} from "./bom-maps.ts";
import { Countdown, type Factory, type Game, type Host, rankPoints, type Seat, shuffle } from "./types.ts";

export type BomPhase = "setup" | "count" | "run" | "boom" | "over";

export const SETUP_MS = 45_000;
export const COUNT_MS = 3000;
export const BOOM_MS = 2000;
/** Người vừa nhận bom chưa chuyền tiếp được trong khoảng này. */
export const NO_TAG_MS = 500;
/** Người vừa nhận bom không chuyền ngược lại cho người vừa chuyền trong khoảng này. */
export const NO_BACK_MS = 1000;
export const SNAP_EVERY = 2;
/** Người vừa nhận bom bị bật ra theo hướng ngược người chuyền trong chừng này (tốc độ lướt). */
export const KNOCK_MS = 120;
/** Sau khi dừng lâu (máy chủ bận), chỉ bù tối đa chừng này bước. */
const MAX_CATCHUP = 5;

/**
 * Snapshot nhẹ gửi qua `host.emit` khoảng 15 lần/giây.
 * `p[i]` theo thứ tự người ngồi: [x, y, hướng, cờ, hồi lướt ms, giày ms, seq đã nhận, số bước đã chạy với seq đó, lướt còn lại ms, hướng lướt x, hướng lướt y].
 * Cờ: 1 còn sống, 2 đang chạy, 4 đang lướt, 8 còn kết nối.
 */
export interface BomSnap {
  k: "snap";
  t: number;
  ph: BomPhase;
  /** Người cầm bom (chỉ số ghế) hoặc -1. */
  h: number;
  /** Ngòi còn lại và ngòi tối đa hiện tại (ms). */
  f: number;
  fm: number;
  /** Thời gian còn lại của pha đếm ngược / nghỉ sau nổ (ms). */
  c: number;
  p: number[][];
  s: [number, number][];
}

export type BomEvent =
  | BomSnap
  | { k: "pass"; from: string; to: string }
  | { k: "boom"; id: string; x: number; y: number }
  | { k: "shoe"; id: string };

export const F_ALIVE = 1;
export const F_MOVING = 2;
export const F_DASH = 4;
export const F_ONLINE = 8;

export interface BomPlayerView {
  id: string;
  name: string;
  skin: SkinId | null;
  alive: boolean;
  online: boolean;
  /** Thứ tự bị loại (1 là người nổ đầu tiên). */
  out?: number;
}

export interface BomView {
  phase: BomPhase;
  map: MapId;
  mapPick: MapId | "random";
  players: BomPlayerView[];
  holder: string | null;
  round: number;
  left: number;
  snap: BomSnap;
  result?: Ranked[];
}

interface P extends MoveState {
  id: string;
  name: string;
  skin: SkinId | null;
  alive: boolean;
  out: number;
  dx: number;
  dy: number;
  dashReq: boolean;
  ack: number;
  ackTick: number;
  moving: boolean;
}

export class BomGame implements Game {
  phase: BomPhase = "setup";
  players: P[];
  mapId: MapId = "santruong";
  mapPick: MapId | "random" = "random";
  round = 0;
  /** Số bước đã mô phỏng; thời gian trong game = tick × TICK_MS. */
  tick = 0;
  holder = -1;
  prevHolder = -1;
  holdSince = 0;
  fuse = 0;
  roundStart = 0;
  phaseEnd = 0;
  shoes: [number, number][] = [];
  nextShoe = 0;
  eliminated: string[] = [];
  result?: Ranked[];
  private setupTimer = new Countdown();
  private loop: ReturnType<typeof setInterval> | null = null;
  private anchor = 0;
  private disposed = false;

  constructor(
    seats: Seat[],
    private host: Host,
  ) {
    this.players = seats.map((s) => ({
      id: s.id,
      name: s.name,
      skin: null,
      alive: true,
      out: 0,
      x: 0,
      y: 0,
      face: 1,
      dashT: 0,
      dashX: 0,
      dashY: 0,
      dashCd: 0,
      boost: 0,
      dx: 0,
      dy: 0,
      dashReq: false,
      ack: 0,
      ackTick: 0,
      moving: false,
    }));
    this.placeAtSpawns();
    this.setupTimer.set(SETUP_MS, () => this.begin());
  }

  get now() {
    return this.tick * TICK_MS;
  }

  get map(): BomMap {
    return BOM_MAPS[this.mapId];
  }

  private alive() {
    return this.players.filter((p) => p.alive);
  }

  view(_pid: string): BomView {
    return {
      phase: this.phase,
      map: this.mapId,
      mapPick: this.mapPick,
      players: this.players.map((p) => ({
        id: p.id,
        name: p.name,
        skin: p.skin,
        alive: p.alive,
        online: this.host.online(p.id),
        ...(p.out ? { out: p.out } : {}),
      })),
      holder: this.players[this.holder]?.id ?? null,
      round: this.round,
      left: this.phase === "setup" ? this.setupTimer.left() : this.phase === "count" || this.phase === "boom" ? Math.max(0, this.phaseEnd - this.now) : 0,
      snap: this.snap(),
      result: this.result,
    };
  }

  snap(): BomSnap {
    const r = (v: number) => Math.round(v * 10) / 10;
    return {
      k: "snap",
      t: this.tick,
      ph: this.phase,
      h: this.holder,
      f: Math.max(0, Math.round(this.fuse)),
      fm: this.phase === "run" ? this.fuseMax() : 0,
      c: Math.max(0, Math.round(this.phaseEnd - this.now)),
      p: this.players.map((p) => [
        r(p.x),
        r(p.y),
        p.face,
        (p.alive ? F_ALIVE : 0) | (p.moving ? F_MOVING : 0) | (p.dashT > 0 ? F_DASH : 0) | (this.host.online(p.id) ? F_ONLINE : 0),
        Math.round(p.dashCd),
        Math.round(p.boost),
        p.ack,
        this.tick - p.ackTick,
        Math.round(p.dashT),
        Math.round(p.dashX * 1000) / 1000,
        Math.round(p.dashY * 1000) / 1000,
      ]),
      s: this.shoes.map(([x, y]) => [x, y]),
    };
  }

  fuseMax() {
    return fuseMs(this.eliminated.length, this.now - this.roundStart);
  }

  act(pid: string, a: any): void {
    if (!a || typeof a !== "object" || typeof a.k !== "string") throw new Error("Hành động không hợp lệ.");
    const p = this.players.find((x) => x.id === pid);
    if (!p) throw new Error("Bạn đang xem, ván sau mới chơi được.");
    if (a.k === "input") return this.input(p, a);
    if (this.phase !== "setup") throw new Error("Ván đã bắt đầu.");
    switch (a.k) {
      case "skin": {
        if (!SKIN_IDS.includes(a.skin)) throw new Error("Nhân vật không hợp lệ.");
        if (this.players.some((x) => x !== p && x.skin === a.skin)) throw new Error("Nhân vật này đã có người chọn.");
        p.skin = a.skin;
        return this.host.update();
      }
      case "map": {
        if (!this.host.isHost?.(pid)) throw new Error("Chỉ chủ phòng mới chọn được bản đồ.");
        if (a.map !== "random" && !MAP_IDS.includes(a.map)) throw new Error("Bản đồ không hợp lệ.");
        this.mapPick = a.map;
        return this.host.update();
      }
      case "begin": {
        if (!this.host.isHost?.(pid)) throw new Error("Chỉ chủ phòng mới bắt đầu được.");
        if (this.players.some((x) => !x.skin && this.host.online(x.id))) throw new Error("Chờ mọi người chọn xong nhân vật.");
        return this.begin();
      }
      default:
        throw new Error("Hành động không hợp lệ.");
    }
  }

  private input(p: P, a: any) {
    const { dx, dy, seq } = a;
    if (typeof dx !== "number" || typeof dy !== "number" || !Number.isFinite(dx) || !Number.isFinite(dy) || Math.abs(dx) > 2 || Math.abs(dy) > 2) {
      throw new Error("Điều khiển không hợp lệ.");
    }
    if (!Number.isSafeInteger(seq) || seq < 0) throw new Error("Điều khiển không hợp lệ.");
    // Gói đến muộn hơn gói mới hơn thì bỏ.
    if (seq <= p.ack) return;
    p.ack = seq;
    p.ackTick = this.tick;
    [p.dx, p.dy] = normDir(dx, dy);
    if (a.dash === true && this.phase === "run") p.dashReq = true;
  }

  private placeAtSpawns() {
    const spawns = this.map.spawns;
    let i = 0;
    for (const p of this.players) {
      if (!p.alive) continue;
      const [x, y] = spawns[i++ % spawns.length];
      Object.assign(p, { x, y, face: x > 800 ? -1 : 1, dashT: 0, dashCd: 0, boost: 0, dashReq: false, moving: false });
    }
  }

  private begin() {
    if (this.disposed || this.phase !== "setup") return;
    this.setupTimer.clear();
    const free = shuffle(
      SKIN_IDS.filter((s) => !this.players.some((p) => p.skin === s)),
      this.host.rng,
    );
    for (const p of this.players) if (!p.skin) p.skin = free.pop()!;
    this.mapId = this.mapPick === "random" ? MAP_IDS[Math.floor(this.host.rng() * MAP_IDS.length)] : this.mapPick;
    // Thứ tự điểm xuất phát ngẫu nhiên, mỗi ván một kiểu.
    shuffle(this.players, this.host.rng);
    this.placeAtSpawns();
    this.round = 1;
    this.phase = "count";
    this.phaseEnd = this.now + COUNT_MS;
    this.host.update();
    this.startLoop();
  }

  private startLoop() {
    if (this.loop || this.disposed) return;
    if (this.phase !== "count" && this.phase !== "run" && this.phase !== "boom") return;
    if (!this.players.some((p) => this.host.online(p.id))) return;
    this.anchor = Date.now() - this.tick * TICK_MS;
    this.loop = setInterval(() => this.onTimer(), TICK_MS);
  }

  private stopLoop() {
    if (this.loop) clearInterval(this.loop);
    this.loop = null;
  }

  private onTimer() {
    const due = Math.floor((Date.now() - this.anchor) / TICK_MS) - this.tick;
    if (due > MAX_CATCHUP) this.anchor += (due - MAX_CATCHUP) * TICK_MS;
    for (let i = 0; i < Math.min(due, MAX_CATCHUP) && this.loop; i++) this.step();
  }

  /** Một bước mô phỏng cố định. */
  step() {
    if (this.disposed) return;
    this.tick++;
    const now = this.now;
    if (this.phase === "count") {
      if (now >= this.phaseEnd) this.startRound();
    } else if (this.phase === "run") {
      this.simulate();
    } else if (this.phase === "boom") {
      if (now >= this.phaseEnd) {
        this.round++;
        this.placeAtSpawns();
        this.startRound();
      }
    }
    if (this.loop && this.tick % SNAP_EVERY === 0) this.host.emit(this.snap());
  }

  private startRound() {
    const alive = this.alive();
    this.holder = this.players.indexOf(alive[Math.floor(this.host.rng() * alive.length)]);
    this.prevHolder = -1;
    this.holdSince = this.now;
    this.roundStart = this.now;
    this.fuse = this.fuseMax();
    this.shoes = [];
    this.nextShoe = this.now + 4000 + this.host.rng() * 3000;
    this.phase = "run";
    this.phaseEnd = 0;
    this.host.update();
  }

  private simulate() {
    const now = this.now;
    for (let i = 0; i < this.players.length; i++) {
      const p = this.players[i];
      if (!p.alive) continue;
      const online = this.host.online(p.id);
      const dx = online ? p.dx : 0;
      const dy = online ? p.dy : 0;
      const dash = online && p.dashReq;
      p.dashReq = false;
      const x0 = p.x;
      const y0 = p.y;
      stepMove(p, { dx, dy, dash }, TICK_MS, i === this.holder, this.map);
      p.moving = Math.hypot(p.x - x0, p.y - y0) > 0.5;
    }
    // Giày.
    for (const p of this.alive()) {
      const k = this.shoes.findIndex(([x, y]) => Math.hypot(p.x - x, p.y - y) < PLAYER_R + SHOE_R);
      if (k < 0) continue;
      this.shoes.splice(k, 1);
      p.boost = SHOE_MS;
      this.host.emit({ k: "shoe", id: p.id });
      this.nextShoe = Math.max(this.nextShoe, now + 3000);
    }
    const maxShoes = this.alive().length >= 4 ? 2 : 1;
    if (now >= this.nextShoe) {
      this.nextShoe = now + 6000 + this.host.rng() * 4000;
      if (this.shoes.length < maxShoes) {
        const free = this.map.shoeSpots.filter(([x, y]) => !this.shoes.some(([a, b]) => a === x && b === y) && !this.alive().some((p) => Math.hypot(p.x - x, p.y - y) < 90));
        if (free.length) this.shoes.push(free[Math.floor(this.host.rng() * free.length)]);
      }
    }
    // Chạm chuyền bom.
    const h = this.players[this.holder];
    const held = now - this.holdSince;
    if (h && held >= NO_TAG_MS - 1e-6) {
      let best = -1;
      let bestD = TAG_DIST;
      this.players.forEach((q, j) => {
        if (j === this.holder || !q.alive) return;
        if (j === this.prevHolder && held < NO_BACK_MS - 1e-6) return;
        const d = Math.hypot(q.x - h.x, q.y - h.y);
        if (d < bestD) {
          bestD = d;
          best = j;
        }
      });
      if (best >= 0) {
        this.prevHolder = this.holder;
        this.holder = best;
        this.holdSince = now;
        this.fuse = this.fuseMax();
        // Đẩy người nhận bom bật ra một đoạn, để hai người không dính nhau chuyền qua lại mãi.
        const q = this.players[best];
        let ax = q.x - h.x;
        let ay = q.y - h.y;
        let l = Math.hypot(ax, ay);
        if (l < 1) {
          const ang = this.host.rng() * Math.PI * 2;
          [ax, ay, l] = [Math.cos(ang), Math.sin(ang), 1];
        }
        q.dashX = ax / l;
        q.dashY = ay / l;
        q.dashT = KNOCK_MS;
        this.host.emit({ k: "pass", from: h.id, to: q.id });
        return;
      }
    }
    this.fuse -= TICK_MS;
    if (this.fuse <= 1e-6) this.explode();
  }

  private explode() {
    const p = this.players[this.holder];
    p.alive = false;
    p.moving = false;
    p.dashT = 0;
    this.eliminated.push(p.id);
    p.out = this.eliminated.length;
    this.fuse = 0;
    this.holder = -1;
    this.prevHolder = -1;
    this.shoes = [];
    this.host.emit({ k: "boom", id: p.id, x: Math.round(p.x), y: Math.round(p.y) });
    this.host.say(`Bùm! ${p.name} bị nổ.`);
    const alive = this.alive();
    if (alive.length <= 1) return this.end(alive[0]);
    this.phase = "boom";
    this.phaseEnd = this.now + BOOM_MS;
    this.host.update();
  }

  private end(winner?: P) {
    const ids = [...(winner ? [winner.id] : []), ...[...this.eliminated].reverse()];
    const notes: Record<string, string> = {};
    if (winner) notes[winner.id] = "Sống sót";
    this.eliminated.forEach((id, i) => (notes[id] = `Nổ thứ ${i + 1}`));
    this.result = rankPoints(ids, notes);
    this.phase = "over";
    this.host.emit(this.snap());
    this.stopLoop();
    this.host.finish(this.result);
    this.host.update();
  }

  presence(): void {
    if (this.disposed) return;
    for (const p of this.players) {
      if (!this.host.online(p.id)) {
        p.dx = 0;
        p.dy = 0;
        p.dashReq = false;
      }
    }
    if (!this.players.some((p) => this.host.online(p.id))) this.stopLoop();
    else this.startLoop();
    this.host.update();
  }

  dispose(): void {
    this.disposed = true;
    this.stopLoop();
    this.setupTimer.clear();
  }
}

export const createBom: Factory = (seats, host) => new BomGame(seats, host);
