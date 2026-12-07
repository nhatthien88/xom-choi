import type { Ranked } from "../../shared/protocol.ts";
import { SKIN_IDS, type SkinId } from "./bom-maps.ts";
import {
  goalFor,
  newPlayer,
  normDir,
  onTarget,
  type PInput,
  PITCH_IDS,
  type PitchId,
  resetKickoff,
  stepWorld,
  TEAM_IDS,
  type TeamId,
  TICK_MS,
  type World,
} from "./bong-sim.ts";
import type { Factory, Game, Host, Seat } from "./types.ts";

export type BongPhase = "setup" | "count" | "play" | "goal" | "over";
export type SeatTeam = TeamId | "xem";

export const MINUTE_OPTS = [2, 3, 5] as const;
/** 0 là không giới hạn bàn. */
export const GOAL_OPTS = [3, 5, 0] as const;
export const MAX_TEAM = 3;
/** Đếm ngược trước tiếng còi đầu trận, và trước mỗi lần giao bóng lại. */
export const COUNT_MS = 3000;
export const KICKOFF_MS = 1200;
/** Ăn mừng sau bàn thắng. */
export const GOAL_MS = 3000;
/** Đội giao bóng không chạm bóng sau chừng này thì bỏ hạn chế giao bóng, ai cũng tranh được. */
export const KICKOFF_WAIT_MS = 6000;
/** Snapshot mỗi 3 bước = 20 lần/giây. */
export const SNAP_EVERY = 3;
const MAX_CATCHUP = 8;

export const F_ONLINE = 1;
export const F_SPRINT = 2;
export const F_KICK_HELD = 4;
export const F_SPRINT_HELD = 8;

/**
 * Snapshot nhẹ gửi qua `host.emit` 20 lần/giây.
 * `p[i]` theo thứ tự `view.players`: [x, y, vx, vy, cờ, thể lực ×1000, nạp lực ms, sút chờ ms, lực sút chờ,
 * hồi sút ms, dáng sút ms, seq đã nhận, số bước đã chạy với seq đó, hướng x, hướng y].
 * `b`: [x, y, vx, vy] của bóng.
 */
export interface BongSnap {
  k: "snap";
  t: number;
  ph: BongPhase;
  /** Đồng hồ còn lại (ms). */
  tl: number;
  /** Đang đá bàn thắng vàng. */
  gg: 0 | 1;
  ko: -1 | 0 | 1;
  sc: [number, number];
  /** Thời gian còn lại của pha đếm ngược / ăn mừng (ms). */
  c: number;
  b: number[];
  p: number[][];
}

export interface GoalInfo {
  /** Đội được tính bàn. */
  team: TeamId;
  by: string | null;
  assist: string | null;
  own: boolean;
  /** Phút ghi bàn theo đồng hồ trận (ms đã đá). */
  at: number;
  golden: boolean;
}

export type BongEvent = BongSnap | ({ k: "goal"; x: number; y: number; sc: [number, number] } & GoalInfo) | { k: "whistle"; why: "start" | "golden" | "end" };

export interface BongSeatView {
  id: string;
  name: string;
  team: SeatTeam | null;
  skin: SkinId | null;
  online: boolean;
}

export interface BongStats {
  goals: number;
  assists: number;
  shots: number;
  own: number;
}

export interface BongPlayerView extends BongStats {
  id: string;
  name: string;
  team: TeamId;
  skin: SkinId;
  online: boolean;
}

export interface BongView {
  phase: BongPhase;
  pitch: PitchId;
  minutes: number;
  goalLimit: number;
  seats: BongSeatView[];
  /** Cầu thủ trên sân; chỉ số trùng với `snap.p`. */
  players: BongPlayerView[];
  score: [number, number];
  golden: boolean;
  goals: GoalInfo[];
  winner: TeamId | null;
  snap: BongSnap;
  result?: Ranked[];
}

interface SeatP {
  id: string;
  name: string;
  team: SeatTeam | null;
  skin: SkinId | null;
}

interface FieldP extends BongStats {
  id: string;
  name: string;
  team: TeamId;
  skin: SkinId;
  inp: PInput;
  ack: number;
  ackTick: number;
}

const TEAM_NAME: Record<TeamId, string> = { do: "Đỏ", xanh: "Xanh" };

export class BongGame implements Game {
  phase: BongPhase = "setup";
  seats: SeatP[];
  field: FieldP[] = [];
  pitch: PitchId = "co";
  minutes = 3;
  goalLimit = 5;
  world: World = { p: [], b: { x: 800, y: 500, vx: 0, vy: 0 }, ko: -1 };
  tick = 0;
  phaseEnd = 0;
  timeLeft = 0;
  golden = false;
  score: [number, number] = [0, 0];
  goals: GoalInfo[] = [];
  /** Người chạm bóng gần nhất ở cuối mảng (không lặp liền nhau). */
  touches: number[] = [];
  /** Cú sút trúng đích gần nhất chưa bị ai chạm (để không đếm 2 lần khi vào lưới). */
  pendingShot = -1;
  concede: 0 | 1 = 0;
  /** Số bước đã chờ giao bóng. */
  koTicks = 0;
  winner: TeamId | null = null;
  result?: Ranked[];
  private loop: ReturnType<typeof setInterval> | null = null;
  private anchor = 0;
  private disposed = false;

  constructor(
    seats: Seat[],
    private host: Host,
  ) {
    this.seats = seats.map((s) => ({ id: s.id, name: s.name, team: null, skin: null }));
  }

  get now() {
    return this.tick * TICK_MS;
  }

  view(_pid: string): BongView {
    return {
      phase: this.phase,
      pitch: this.pitch,
      minutes: this.minutes,
      goalLimit: this.goalLimit,
      seats: this.seats.map((s) => ({ id: s.id, name: s.name, team: s.team, skin: s.skin, online: this.host.online(s.id) })),
      players: this.field.map((f) => ({
        id: f.id,
        name: f.name,
        team: f.team,
        skin: f.skin,
        online: this.host.online(f.id),
        goals: f.goals,
        assists: f.assists,
        shots: f.shots,
        own: f.own,
      })),
      score: [...this.score],
      golden: this.golden,
      goals: this.goals,
      winner: this.winner,
      snap: this.snap(),
      result: this.result,
    };
  }

  snap(): BongSnap {
    const r = (v: number) => Math.round(v * 100) / 100;
    const w = this.world;
    return {
      k: "snap",
      t: this.tick,
      ph: this.phase,
      tl: Math.max(0, Math.round(this.timeLeft)),
      gg: this.golden ? 1 : 0,
      ko: w.ko,
      sc: [...this.score],
      c: this.phase === "count" || this.phase === "goal" ? Math.max(0, Math.round(this.phaseEnd - this.now)) : 0,
      b: [r(w.b.x), r(w.b.y), r(w.b.vx), r(w.b.vy)],
      p: w.p.map((p, i) => {
        const f = this.field[i];
        return [
          r(p.x),
          r(p.y),
          r(p.vx),
          r(p.vy),
          (this.host.online(f.id) ? F_ONLINE : 0) | (p.spr ? F_SPRINT : 0) | (f.inp.kick ? F_KICK_HELD : 0) | (f.inp.sprint ? F_SPRINT_HELD : 0),
          Math.round(p.st * 1000),
          Math.round(p.ch * 100) / 100,
          Math.round(p.arm * 100) / 100,
          Math.round(p.armP),
          Math.round(p.kcd * 100) / 100,
          Math.round(p.kick * 100) / 100,
          f.ack,
          this.tick - f.ackTick,
          Math.round(f.inp.dx * 1000) / 1000,
          Math.round(f.inp.dy * 1000) / 1000,
        ];
      }),
    };
  }

  act(pid: string, a: any): void {
    if (!a || typeof a !== "object" || typeof a.k !== "string") throw new Error("Hành động không hợp lệ.");
    if (a.k === "input") {
      const f = this.field.find((x) => x.id === pid);
      if (!f) throw new Error("Bạn đang ngồi xem.");
      return this.input(f, a);
    }
    const s = this.seats.find((x) => x.id === pid);
    if (!s) throw new Error("Bạn đang xem, trận sau mới chơi được.");
    if (this.phase !== "setup") throw new Error("Trận đã bắt đầu.");
    const host = !!this.host.isHost?.(pid);
    switch (a.k) {
      case "team": {
        if (a.team !== "xem" && !TEAM_IDS.includes(a.team)) throw new Error("Đội không hợp lệ.");
        if (a.team !== "xem" && s.team !== a.team && this.seats.filter((x) => x.team === a.team).length >= MAX_TEAM) throw new Error(`Đội ${TEAM_NAME[a.team as TeamId]} đã đủ ${MAX_TEAM} người.`);
        s.team = a.team;
        return this.host.update();
      }
      case "skin": {
        if (!SKIN_IDS.includes(a.skin)) throw new Error("Nhân vật không hợp lệ.");
        if (this.seats.some((x) => x !== s && x.skin === a.skin)) throw new Error("Nhân vật này đã có người chọn.");
        s.skin = a.skin;
        return this.host.update();
      }
      case "pitch": {
        if (!host) throw new Error("Chỉ chủ phòng mới chọn được sân.");
        if (!PITCH_IDS.includes(a.pitch)) throw new Error("Sân không hợp lệ.");
        this.pitch = a.pitch;
        return this.host.update();
      }
      case "minutes": {
        if (!host) throw new Error("Chỉ chủ phòng mới chọn được thời gian.");
        if (!(MINUTE_OPTS as readonly number[]).includes(a.minutes)) throw new Error("Thời gian không hợp lệ.");
        this.minutes = a.minutes;
        return this.host.update();
      }
      case "goals": {
        if (!host) throw new Error("Chỉ chủ phòng mới chọn được giới hạn bàn.");
        if (!(GOAL_OPTS as readonly number[]).includes(a.goals)) throw new Error("Giới hạn bàn không hợp lệ.");
        this.goalLimit = a.goals;
        return this.host.update();
      }
      case "shuffle": {
        if (!host) throw new Error("Chỉ chủ phòng mới chia đội được.");
        const ready = this.seats.filter((x) => this.host.online(x.id) && x.team !== "xem");
        for (let i = ready.length - 1; i > 0; i--) {
          const j = Math.floor(this.host.rng() * (i + 1));
          [ready[i], ready[j]] = [ready[j], ready[i]];
        }
        const per = Math.min(MAX_TEAM, Math.floor(ready.length / 2));
        ready.forEach((x, i) => (x.team = i < per ? "do" : i < per * 2 ? "xanh" : "xem"));
        return this.host.update();
      }
      case "begin": {
        if (!host) throw new Error("Chỉ chủ phòng mới bắt đầu được.");
        return this.begin();
      }
      default:
        throw new Error("Hành động không hợp lệ.");
    }
  }

  private input(f: FieldP, a: any) {
    const { dx, dy, seq } = a;
    if (typeof dx !== "number" || typeof dy !== "number" || !Number.isFinite(dx) || !Number.isFinite(dy) || Math.abs(dx) > 2 || Math.abs(dy) > 2) {
      throw new Error("Điều khiển không hợp lệ.");
    }
    if (!Number.isSafeInteger(seq) || seq < 0) throw new Error("Điều khiển không hợp lệ.");
    if ((a.kick !== undefined && typeof a.kick !== "boolean") || (a.sprint !== undefined && typeof a.sprint !== "boolean")) throw new Error("Điều khiển không hợp lệ.");
    // Gói đến muộn hơn gói mới hơn thì bỏ.
    if (seq <= f.ack) return;
    f.ack = seq;
    f.ackTick = this.tick;
    const [x, y] = normDir(dx, dy);
    f.inp = { dx: x, dy: y, kick: a.kick === true, sprint: a.sprint === true };
  }

  /** Lý do chưa bắt đầu được, hoặc null. */
  blocker(): string | null {
    const live = this.seats.filter((x) => this.host.online(x.id));
    if (live.some((x) => !x.team)) return "Chờ mọi người chọn đội (hoặc Ngồi xem).";
    const n0 = live.filter((x) => x.team === "do").length;
    const n1 = live.filter((x) => x.team === "xanh").length;
    if (!n0 || !n1) return "Mỗi đội cần ít nhất 1 người.";
    if (n0 !== n1) return "Hai đội phải bằng người. Phòng lẻ người thì một người chọn Ngồi xem.";
    return null;
  }

  private begin() {
    const why = this.blocker();
    if (why) throw new Error(why);
    const free = SKIN_IDS.filter((k) => !this.seats.some((x) => x.skin === k));
    for (const s of this.seats) {
      // Người đã rời phòng lúc chuẩn bị thì không xếp vào sân.
      if ((s.team === "do" || s.team === "xanh") && this.host.online(s.id)) {
        if (!s.skin) s.skin = free.splice(Math.floor(this.host.rng() * free.length), 1)[0];
      } else s.team = "xem";
    }
    const players = [...this.seats.filter((x) => x.team === "do"), ...this.seats.filter((x) => x.team === "xanh")];
    this.field = players.map((s) => ({
      id: s.id,
      name: s.name,
      team: s.team as TeamId,
      skin: s.skin!,
      inp: { dx: 0, dy: 0, kick: false, sprint: false },
      ack: 0,
      ackTick: 0,
      goals: 0,
      assists: 0,
      shots: 0,
      own: 0,
    }));
    this.world = { p: this.field.map((f) => newPlayer(f.team === "do" ? 0 : 1, 0, 0)), b: { x: 800, y: 500, vx: 0, vy: 0 }, ko: 0 };
    this.concede = this.host.rng() < 0.5 ? 0 : 1;
    resetKickoff(this.world, this.concede);
    this.timeLeft = this.minutes * 60_000;
    this.phase = "count";
    this.phaseEnd = this.now + COUNT_MS;
    const n = this.field.length / 2;
    this.host.say(`Trận ${n} đấu ${n} bắt đầu! Đội ${TEAM_NAME[TEAM_IDS[this.concede]]} giao bóng.`);
    this.host.update();
    this.startLoop();
  }

  private startLoop() {
    if (this.loop || this.disposed) return;
    if (this.phase !== "count" && this.phase !== "play" && this.phase !== "goal") return;
    if (!this.field.some((p) => this.host.online(p.id))) return;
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

  private inputs(): PInput[] {
    return this.field.map((f) => (this.host.online(f.id) ? f.inp : { dx: 0, dy: 0, kick: false, sprint: false }));
  }

  /** Một bước mô phỏng cố định. */
  step() {
    if (this.disposed || this.phase === "setup" || this.phase === "over") return;
    this.tick++;
    if (this.phase === "count") {
      if (this.now >= this.phaseEnd - 1e-6) {
        this.phase = "play";
        this.host.emit({ k: "whistle", why: "start" });
        this.host.update();
      }
    } else if (this.phase === "play") {
      this.playStep();
    } else if (this.phase === "goal") {
      stepWorld(this.world, this.inputs());
      if (this.now >= this.phaseEnd - 1e-6) {
        resetKickoff(this.world, this.concede);
        this.touches = [];
        this.pendingShot = -1;
        this.phase = "count";
        this.phaseEnd = this.now + KICKOFF_MS;
        this.host.update();
      }
    }
    if (this.loop && this.tick % SNAP_EVERY === 0) this.host.emit(this.snap());
  }

  private playStep() {
    if (this.world.ko >= 0 && ++this.koTicks * TICK_MS >= KICKOFF_WAIT_MS) this.world.ko = -1;
    if (this.world.ko < 0) this.koTicks = 0;
    const out = stepWorld(this.world, this.inputs());
    for (const i of out.touch) {
      if (this.touches.at(-1) !== i) this.touches.push(i);
      if (this.touches.length > 8) this.touches.shift();
      if (this.pendingShot !== i) this.pendingShot = -1;
    }
    for (const k of out.kicks) {
      const f = this.field[k.i];
      // Chỉ tính là sút trúng đích khi hướng vào khung thành đối phương.
      if (onTarget(this.world.b, this.world.p[k.i].team)) {
        f.shots++;
        this.pendingShot = k.i;
      }
    }
    const g = goalFor(this.world.b);
    if (g !== -1) return this.scored(g);
    this.timeLeft -= TICK_MS;
    if (this.timeLeft <= 1e-6 && !this.golden) {
      this.timeLeft = 0;
      if (this.score[0] !== this.score[1]) return this.end();
      this.golden = true;
      this.host.emit({ k: "whistle", why: "golden" });
      this.host.say("Hết giờ, hòa! Bàn thắng vàng: đội nào ghi trước sẽ thắng.");
      this.host.update();
    }
  }

  private scored(team: 0 | 1) {
    const elapsed = this.minutes * 60_000 - Math.max(0, this.timeLeft);
    const byIdx = this.touches.at(-1) ?? -1;
    const by = this.field[byIdx];
    const own = !!by && this.world.p[byIdx].team !== team;
    let assist: FieldP | undefined;
    if (by && !own) {
      // Kiến tạo: người chạm ngay trước người ghi bàn, nếu là đồng đội.
      const prev = this.touches.at(-2);
      if (prev !== undefined && prev !== byIdx && this.world.p[prev].team === team) assist = this.field[prev];
      if (this.pendingShot !== byIdx) by.shots++;
      by.goals++;
    } else if (by) by.own++;
    if (assist) assist.assists++;
    this.score[team]++;
    const info: GoalInfo = { team: TEAM_IDS[team], by: by?.id ?? null, assist: assist?.id ?? null, own, at: elapsed, golden: this.golden };
    this.goals.push(info);
    const b = this.world.b;
    this.host.emit({ k: "goal", ...info, x: Math.round(b.x), y: Math.round(b.y), sc: [...this.score] });
    const tn = TEAM_NAME[TEAM_IDS[team]];
    this.host.say(
      `VÀOOO! ${this.score[0]}–${this.score[1]}. ${by ? (own ? `${by.name} phản lưới nhà, bàn cho đội ${tn}.` : `${by.name} ghi bàn cho đội ${tn}${assist ? `, kiến tạo: ${assist.name}` : ""}.`) : `Bàn cho đội ${tn}.`}`,
      "good",
    );
    this.touches = [];
    this.pendingShot = -1;
    this.concede = team === 0 ? 1 : 0;
    if (this.golden || (this.goalLimit > 0 && this.score[team] >= this.goalLimit)) return this.end();
    this.phase = "goal";
    this.phaseEnd = this.now + GOAL_MS;
    this.host.update();
  }

  private end() {
    const win: 0 | 1 = this.score[0] > this.score[1] ? 0 : 1;
    this.winner = TEAM_IDS[win];
    const contrib = (f: FieldP) => f.goals * 3 + f.assists * 2 + f.shots - f.own * 2;
    const order = this.field
      .map((f, i) => ({ f, i }))
      .sort((a, b) => (a.f.team === this.winner ? 0 : 1) - (b.f.team === this.winner ? 0 : 1) || contrib(b.f) - contrib(a.f) || a.i - b.i);
    this.result = order.map(({ f }) => {
      const bits = [`Đội ${TEAM_NAME[f.team]}`];
      if (f.goals) bits.push(`${f.goals} bàn`);
      if (f.assists) bits.push(`${f.assists} kiến tạo`);
      if (f.own) bits.push(`${f.own} phản lưới`);
      return { id: f.id, points: f.team === this.winner ? 2 : 0, note: bits.join(" · ") };
    });
    this.phase = "over";
    this.host.emit({ k: "whistle", why: "end" });
    this.host.emit(this.snap());
    this.stopLoop();
    this.host.say(`Đội ${TEAM_NAME[this.winner]} thắng ${Math.max(...this.score)}–${Math.min(...this.score)}!`, "good");
    this.host.finish(this.result, { quiet: true });
    this.host.update();
  }

  presence(): void {
    if (this.disposed) return;
    for (const f of this.field) if (!this.host.online(f.id)) f.inp = { dx: 0, dy: 0, kick: false, sprint: false };
    if (!this.field.some((p) => this.host.online(p.id))) this.stopLoop();
    else this.startLoop();
    this.host.update();
  }

  dispose(): void {
    this.disposed = true;
    this.stopLoop();
  }
}

export const createBong: Factory = (seats, host) => new BongGame(seats, host);
