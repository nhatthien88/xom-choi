import type { Ranked } from "../../shared/protocol.ts";
import { SKIN_IDS, type SkinId } from "./bom-maps.ts";
import {
  type Board,
  CRACK_AFTER_MS,
  crackGapMs,
  FALL_MS,
  GRACE_MS,
  layerRadii,
  makeBoard,
  type MoveState,
  normDir,
  PLAYER_COLORS,
  PLAYER_R,
  PUSH_SHARE,
  stepMove,
  T_GONE,
  T_OK,
  T_WARN,
  THEME_IDS,
  type ThemeId,
  TICK_MS,
  warnMs,
} from "./sansap-sim.ts";
import { Countdown, type Factory, type Game, type Host, type Seat, shuffle } from "./types.ts";

export type SanSapPhase = "setup" | "count" | "run" | "score" | "over";

export const SETUP_MS = 45_000;
export const COUNT_MS = 3000;
/** Bảng điểm giữa hai vòng. */
export const SCORE_MS = 6000;
export const ROUND_CHOICES = [1, 3, 5] as const;
export const SNAP_EVERY = 2;
const MAX_CATCHUP = 5;

/**
 * Snapshot nhẹ gửi qua `host.emit` 15 lần/giây.
 * `p[i]` theo thứ tự người ngồi: [x, y, hướng, cờ, tầng, bay còn lại ms, hồi nhảy ms, rơi còn lại ms, seq đã nhận, số bước đã chạy với seq đó].
 * Tầng: 0 trên cùng, bằng số tầng là đã rơi khỏi tầng cuối. Cờ: 1 còn sống, 2 đang chạy, 4 còn kết nối, 8 đang rơi.
 * `d`: các ô vừa đổi trạng thái kể từ snapshot trước, từng bộ ba [tầng, chỉ số ô, trạng thái].
 */
export interface SanSapSnap {
  k: "snap";
  t: number;
  ph: SanSapPhase;
  rd: number;
  /** Thời gian còn lại của pha đếm ngược / bảng điểm (ms). */
  c: number;
  /** Thời gian đã chơi trong vòng (ms). */
  e: number;
  p: number[][];
  d: number[];
}

export type SanSapEvent = SanSapSnap | { k: "out"; id: string; x: number; y: number } | { k: "win"; id: string | null };

export const F_ALIVE = 1;
export const F_MOVING = 2;
export const F_ONLINE = 4;
export const F_FALL = 8;

export interface SanSapPlayerView {
  id: string;
  name: string;
  skin: SkinId | null;
  color: string;
  alive: boolean;
  online: boolean;
  total: number;
  wins: number;
  /** Điểm vòng vừa xong. */
  last?: number;
}

export interface SanSapView {
  phase: SanSapPhase;
  theme: ThemeId;
  themePick: ThemeId | "random";
  rounds: number;
  round: number;
  /** Bán kính từng tầng (số ô), tầng 0 trên cùng. */
  radii: number[];
  players: SanSapPlayerView[];
  /** Mỗi tầng một chuỗi, mỗi ký tự là trạng thái một ô ("0" nguyên, "1" sắp sập, "2" đã sập). */
  tiles: string[];
  /** Người thắng vòng vừa xong. */
  winner?: string | null;
  left: number;
  snap: SanSapSnap;
  result?: Ranked[];
}

interface P extends MoveState {
  id: string;
  name: string;
  skin: SkinId | null;
  color: string;
  alive: boolean;
  layer: number;
  fallT: number;
  /** Bước bị loại trong vòng, 0 nếu còn sống. */
  outTick: number;
  dx: number;
  dy: number;
  jumpReq: boolean;
  ack: number;
  ackTick: number;
  moving: boolean;
  /** Bước vừa đáp sau khi nhảy. */
  landTick: number;
  total: number;
  wins: number;
  last?: number;
  placeSum: number;
}

export class SanSapGame implements Game {
  phase: SanSapPhase = "setup";
  players: P[];
  /** Mỗi tầng một bàn lục giác, tầng dưới rộng hơn. */
  boards: Board[];
  themeId: ThemeId = "banhkem";
  themePick: ThemeId | "random" = "random";
  rounds = 3;
  round = 0;
  tick = 0;
  roundStart = 0;
  phaseEnd = 0;
  nextCrack = 0;
  winner: string | null = null;
  /** tiles[tầng][ô]: trạng thái. */
  tiles: Uint8Array[] = [];
  /** Bước ô sắp sập sẽ sập. */
  collapseAt: Float64Array[] = [];
  delta: number[] = [];
  result?: Ranked[];
  private setupTimer = new Countdown();
  private loop: ReturnType<typeof setInterval> | null = null;
  private anchor = 0;
  private disposed = false;

  constructor(
    seats: Seat[],
    private host: Host,
  ) {
    this.players = seats.map((s, i) => ({
      id: s.id,
      name: s.name,
      skin: null,
      color: PLAYER_COLORS[i % PLAYER_COLORS.length],
      alive: true,
      layer: 0,
      fallT: 0,
      outTick: 0,
      x: 0,
      y: 0,
      face: 1,
      jumpT: 0,
      jumpCd: 0,
      dx: 0,
      dy: 0,
      jumpReq: false,
      ack: 0,
      ackTick: 0,
      moving: false,
      landTick: -1,
      total: 0,
      wins: 0,
      placeSum: 0,
    }));
    this.boards = layerRadii(seats.length).map(makeBoard);
    this.resetTiles();
    this.placeAtSpawns();
    this.setupTimer.set(SETUP_MS, () => this.begin());
  }

  get layers() {
    return this.boards.length;
  }

  get now() {
    return this.tick * TICK_MS;
  }

  /** Mỗi con chibi được tối đa chừng này người chọn (quá 6 người thì cho trùng). */
  get skinCap() {
    return Math.ceil(this.players.length / SKIN_IDS.length);
  }

  private alive() {
    return this.players.filter((p) => p.alive);
  }

  view(_pid: string): SanSapView {
    return {
      phase: this.phase,
      theme: this.themeId,
      themePick: this.themePick,
      rounds: this.rounds,
      round: this.round,
      radii: this.boards.map((b) => b.n),
      players: this.players.map((p) => ({
        id: p.id,
        name: p.name,
        skin: p.skin,
        color: p.color,
        alive: p.alive,
        online: this.host.online(p.id),
        total: p.total,
        wins: p.wins,
        ...(p.last !== undefined ? { last: p.last } : {}),
      })),
      tiles: this.tiles.map((l) => Array.from(l).join("")),
      ...(this.phase === "score" || this.phase === "over" ? { winner: this.winner } : {}),
      left: this.phase === "setup" ? this.setupTimer.left() : Math.max(0, this.phaseEnd - this.now),
      snap: this.snap(false),
      result: this.result,
    };
  }

  /** `consume`: lấy luôn các ô vừa đổi (chỉ dùng cho snapshot gửi đi). */
  snap(consume = true): SanSapSnap {
    const r = (v: number) => Math.round(v * 10) / 10;
    const d = consume ? this.delta : [];
    if (consume) this.delta = [];
    return {
      k: "snap",
      t: this.tick,
      ph: this.phase,
      rd: this.round,
      c: Math.max(0, Math.round(this.phaseEnd - this.now)),
      e: this.phase === "run" ? Math.round(this.now - this.roundStart) : 0,
      p: this.players.map((p) => [
        r(p.x),
        r(p.y),
        p.face,
        (p.alive ? F_ALIVE : 0) | (p.moving ? F_MOVING : 0) | (this.host.online(p.id) ? F_ONLINE : 0) | (p.fallT > 0 ? F_FALL : 0),
        p.layer,
        Math.round(p.jumpT * 10) / 10,
        Math.round(p.jumpCd * 10) / 10,
        Math.round(p.fallT),
        p.ack,
        this.tick - p.ackTick,
      ]),
      d,
    };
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
        if (p.skin === a.skin) return;
        if (this.players.filter((x) => x !== p && x.skin === a.skin).length >= this.skinCap) throw new Error("Nhân vật này đã có người chọn.");
        p.skin = a.skin;
        return this.host.update();
      }
      case "theme": {
        if (!this.host.isHost?.(pid)) throw new Error("Chỉ chủ phòng mới chọn được chủ đề.");
        if (a.theme !== "random" && !THEME_IDS.includes(a.theme)) throw new Error("Chủ đề không hợp lệ.");
        this.themePick = a.theme;
        return this.host.update();
      }
      case "rounds": {
        if (!this.host.isHost?.(pid)) throw new Error("Chỉ chủ phòng mới chọn được số vòng.");
        if (!(ROUND_CHOICES as readonly number[]).includes(a.rounds)) throw new Error("Số vòng không hợp lệ.");
        this.rounds = a.rounds;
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
    if (a.jump !== undefined && typeof a.jump !== "boolean") throw new Error("Điều khiển không hợp lệ.");
    // Gói đến muộn hơn gói mới hơn thì bỏ.
    if (seq <= p.ack) return;
    p.ack = seq;
    p.ackTick = this.tick;
    [p.dx, p.dy] = normDir(dx, dy);
    if (a.jump === true && this.phase === "run") p.jumpReq = true;
  }

  private resetTiles() {
    this.tiles = this.boards.map((b) => new Uint8Array(b.tiles.length));
    this.collapseAt = this.boards.map((b) => new Float64Array(b.tiles.length));
    this.delta = [];
  }

  /** Điểm xuất phát: một vòng tròn trên tầng trên cùng, mỗi người một ô. */
  spawnPoints(n: number): [number, number][] {
    const top = this.boards[0];
    const R = top.halfW * (n <= 4 ? 0.45 : 0.55);
    const used = new Set<number>();
    const out: [number, number][] = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 - Math.PI / 2;
      let idx = top.at(Math.cos(a) * R, Math.sin(a) * R);
      if (used.has(idx) || idx < 0) idx = top.tiles.findIndex((_, k) => !used.has(k));
      used.add(idx);
      const t = top.tiles[idx];
      out.push([t.x, t.y]);
    }
    return out;
  }

  private placeAtSpawns() {
    const spawns = this.spawnPoints(this.players.length);
    this.players.forEach((p, i) => {
      const [x, y] = spawns[i];
      Object.assign(p, { x, y, face: x > 0 ? -1 : 1, jumpT: 0, jumpCd: 0, jumpReq: false, moving: false, layer: 0, fallT: 0, alive: true, outTick: 0 });
    });
  }

  private begin() {
    if (this.disposed || this.phase !== "setup") return;
    this.setupTimer.clear();
    const count = new Map<SkinId, number>();
    for (const p of this.players) if (p.skin) count.set(p.skin, (count.get(p.skin) ?? 0) + 1);
    for (const p of this.players) {
      if (p.skin) continue;
      const least = Math.min(...SKIN_IDS.map((s) => count.get(s) ?? 0));
      const free = SKIN_IDS.filter((s) => (count.get(s) ?? 0) === least);
      p.skin = free[Math.floor(this.host.rng() * free.length)];
      count.set(p.skin, least + 1);
    }
    this.themeId = this.themePick === "random" ? THEME_IDS[Math.floor(this.host.rng() * THEME_IDS.length)] : this.themePick;
    shuffle(this.players, this.host.rng);
    this.round = 0;
    this.startCount();
    this.startLoop();
  }

  private startCount() {
    this.round++;
    this.resetTiles();
    this.placeAtSpawns();
    this.winner = null;
    this.phase = "count";
    this.phaseEnd = this.now + COUNT_MS;
    this.host.update();
  }

  private startLoop() {
    if (this.loop || this.disposed) return;
    if (this.phase !== "count" && this.phase !== "run" && this.phase !== "score") return;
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
      if (now >= this.phaseEnd - 1e-6) {
        this.phase = "run";
        this.roundStart = now;
        this.nextCrack = now + CRACK_AFTER_MS;
        this.phaseEnd = 0;
        this.host.update();
      }
    } else if (this.phase === "run") {
      this.simulate();
    } else if (this.phase === "score") {
      if (now >= this.phaseEnd - 1e-6) this.startCount();
    }
    if (this.tick % SNAP_EVERY === 0) {
      if (this.loop) this.host.emit(this.snap());
      else this.delta = [];
    }
  }

  private setTile(layer: number, i: number, st: number) {
    this.tiles[layer][i] = st;
    this.delta.push(layer, i, st);
  }

  private simulate() {
    const now = this.now;
    const elapsed = now - this.roundStart;
    // Di chuyển.
    for (const p of this.players) {
      if (!p.alive || p.fallT > 0) {
        p.jumpReq = false;
        p.moving = false;
        continue;
      }
      const online = this.host.online(p.id);
      const x0 = p.x;
      const y0 = p.y;
      const air = p.jumpT > 0;
      stepMove(p, { dx: online ? p.dx : 0, dy: online ? p.dy : 0, jump: online && p.jumpReq }, TICK_MS);
      p.jumpReq = false;
      p.moving = Math.hypot(p.x - x0, p.y - y0) > 0.5;
      if (air && p.jumpT <= 0) p.landTick = this.tick;
    }
    // Va nhau (cùng tầng, cùng chạm đất): tách nhau ra. Người lao vào hoặc vừa đáp đè lên tự chịu phần lớn, người đứng yên chỉ bị đẩy nhẹ.
    const act = this.players.filter((p) => p.alive && p.fallT <= 0 && p.jumpT <= 0);
    const dir = (p: P) => (p.moving && this.host.online(p.id) ? [p.dx, p.dy] : [0, 0]);
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < act.length; i++) {
        for (let j = i + 1; j < act.length; j++) {
          const a = act[i];
          const b = act[j];
          if (a.layer !== b.layer) continue;
          let dx = b.x - a.x;
          let dy = b.y - a.y;
          let d = Math.hypot(dx, dy);
          const min = PLAYER_R * 2;
          if (d >= min) continue;
          if (d < 1e-6) {
            const ang = ((i * 7 + j * 13) % 16) * (Math.PI / 8);
            [dx, dy, d] = [Math.cos(ang), Math.sin(ang), 1];
          }
          const nx = dx / d;
          const ny = dy / d;
          const [ax, ay] = dir(a);
          const [bx, by] = dir(b);
          const wa = PUSH_SHARE + Math.max(0, ax * nx + ay * ny) + (a.landTick === this.tick ? 2 : 0);
          const wb = PUSH_SHARE + Math.max(0, -(bx * nx + by * ny)) + (b.landTick === this.tick ? 2 : 0);
          const over = min - d;
          const ka = (over * wa) / (wa + wb);
          const kb = over - ka;
          a.x -= nx * ka;
          a.y -= ny * ka;
          b.x += nx * kb;
          b.y += ny * kb;
        }
      }
    }
    // Rơi.
    for (const p of this.players) {
      if (!p.alive || p.fallT <= 0) continue;
      p.fallT -= TICK_MS;
      if (p.fallT > 1e-6) continue;
      p.fallT = 0;
      p.layer++;
      if (p.layer >= this.layers) this.eliminate(p);
    }
    // Chạm đất: đứng trên ô thì ô bắt đầu sập, đứng trên lỗ thì rơi.
    const warn = warnMs(elapsed);
    const grace = elapsed < GRACE_MS;
    for (const p of this.players) {
      if (!p.alive || p.fallT > 0 || p.jumpT > 0) continue;
      const i = this.boards[p.layer].at(p.x, p.y);
      const st = i < 0 ? T_GONE : this.tiles[p.layer][i];
      if (st === T_GONE) {
        p.fallT = FALL_MS;
        p.moving = false;
      } else if (st === T_OK && !grace) {
        this.setTile(p.layer, i, T_WARN);
        this.collapseAt[p.layer][i] = now + warn;
      }
    }
    // Ô tự nứt khi vòng kéo dài.
    if (elapsed >= CRACK_AFTER_MS && now >= this.nextCrack - 1e-6) {
      this.nextCrack = now + crackGapMs(elapsed);
      this.randomCrack(now + warn);
    }
    // Ô sập.
    for (let l = 0; l < this.layers; l++) {
      const t = this.tiles[l];
      const c = this.collapseAt[l];
      for (let i = 0; i < t.length; i++) if (t[i] === T_WARN && now >= c[i] - 1e-6) this.setTile(l, i, T_GONE);
    }
    const alive = this.alive();
    if (alive.length <= 1) this.endRound(alive[0]);
  }

  /** Nứt một ô ngẫu nhiên, ưu tiên tầng đang có người đứng. */
  private randomCrack(at: number) {
    const layers = [...new Set(this.alive().map((p) => Math.min(this.layers - 1, p.layer)))];
    shuffle(layers, this.host.rng);
    for (const l of layers) {
      const ok: number[] = [];
      this.tiles[l].forEach((st, i) => st === T_OK && ok.push(i));
      if (!ok.length) continue;
      const i = ok[Math.floor(this.host.rng() * ok.length)];
      this.setTile(l, i, T_WARN);
      this.collapseAt[l][i] = at;
      return;
    }
  }

  private eliminate(p: P) {
    p.alive = false;
    p.layer = this.layers;
    p.fallT = 0;
    p.jumpT = 0;
    p.moving = false;
    p.outTick = this.tick;
    this.host.emit({ k: "out", id: p.id, x: Math.round(p.x), y: Math.round(p.y) });
    // Hiếm (tối đa 8 lần mỗi vòng) nên gửi lại view để chip/ghi chú/nút điều khiển cập nhật ngay.
    this.host.update();
  }

  private endRound(winner?: P) {
    // Điểm vòng: số người bị loại trước mình (cùng lúc rơi thì bằng điểm). Người còn lại cuối cùng được nhiều nhất.
    const n = this.players.length;
    for (const p of this.players) {
      const pts = p.alive ? n - 1 : this.players.filter((q) => !q.alive && q.outTick < p.outTick).length;
      p.last = pts;
      p.total += pts;
      p.placeSum += pts;
    }
    this.winner = winner?.id ?? null;
    if (winner) {
      winner.wins++;
      this.host.say(`${winner.name} trụ lại cuối cùng, thắng vòng ${this.round}!`);
    } else this.host.say(`Vòng ${this.round}: tất cả cùng rơi, không ai thắng.`);
    this.host.emit({ k: "win", id: this.winner });
    if (this.round >= this.rounds) return this.end();
    this.phase = "score";
    this.phaseEnd = this.now + SCORE_MS;
    this.host.update();
  }

  /** Thứ tự cuối: tổng điểm, rồi số vòng thắng, rồi điểm vòng cuối. */
  standings(): P[] {
    return [...this.players].sort((a, b) => b.total - a.total || b.wins - a.wins || (b.last ?? 0) - (a.last ?? 0));
  }

  private end() {
    // Bằng nhau mọi tiêu chí thì cùng điểm (lấy mức cao nhất của nhóm).
    const st = this.standings();
    const key = (p: P) => `${p.total}/${p.wins}/${p.last ?? 0}`;
    this.result = st.map((p, i) => {
      let j = i;
      while (j > 0 && key(st[j - 1]) === key(p)) j--;
      return { id: p.id, points: st.length - 1 - j, note: `${p.total} điểm${p.wins ? `, thắng ${p.wins} vòng` : ""}` };
    });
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
        p.jumpReq = false;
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

export const createSanSap: Factory = (seats, host) => new SanSapGame(seats, host);
