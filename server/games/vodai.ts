import type { Ranked } from "../../shared/protocol.ts";
import type { Factory, Game, Host, Seat } from "./types.ts";
import {
  B_ALL,
  CHAR_IDS,
  type CharId,
  cloneWorld,
  MAX_HP,
  type Input,
  NO_INPUT,
  newWorld,
  type SimEvent,
  STAGE_IDS,
  type StageId,
  stepWorld,
  TICK_MS,
  timeoutWinner,
  type World,
} from "./vodai-sim.ts";

export type VodaiPhase = "pick" | "intro" | "fight" | "ko" | "over";

export const PICK_MS = 20_000;
/** Sau khi cả hai đã chọn, chờ thêm chút để thấy đối thủ chọn ai. */
export const PICKED_MS = 1500;
export const INTRO_MS = 2200;
export const ROUND_MS = 75_000;
export const KO_MS = 3800;
export const OVER_MS = 6000;
export const ROUNDS_TO_WIN = 2;
/** Hiệp hòa thì đánh thêm; quá chừng này hiệp thì xử theo tổng sát thương. */
export const MAX_ROUNDS = 5;
/** Người đánh mất kết nối quá lâu thì xử thua trận. */
export const FORFEIT_MS = 10_000;
/** Snapshot mỗi 3 bước = 20 lần/giây. */
export const SNAP_EVERY = 3;
const MAX_CATCHUP = 8;

export interface VodaiPlayerView {
  id: string;
  name: string;
  online: boolean;
  wins: number;
  losses: number;
  /** Chuỗi thắng liên tiếp hiện tại. */
  streak: number;
  best: number;
}

/** Snapshot 20 lần/giây. `ack[i]`: seq cuối server nhận của người đánh i, `n[i]`: số bước đã chạy với seq đó, `h[i]`: nút đang giữ. */
export interface VodaiSnap {
  k: "snap";
  t: number;
  ph: VodaiPhase;
  /** Thời gian còn lại của hiệp (ms). */
  tl: number;
  /** Thời gian còn lại của pha hiện tại (chọn tướng, giới thiệu, K.O.) (ms). */
  c: number;
  w: World;
  ack: [number, number];
  n: [number, number];
  h: [number, number];
  ev: SimEvent[];
}

export interface RoundInfo {
  /** Người thắng hiệp (0/1), -1 hòa. */
  win: -1 | 0 | 1;
  why: "ko" | "time" | "double" | "forfeit";
  perfect: boolean;
}

export interface VodaiView {
  phase: VodaiPhase;
  players: VodaiPlayerView[];
  /** Id hai người đang đánh. */
  fighters: [string, string];
  picks: [CharId | null, CharId | null];
  locked: [boolean, boolean];
  /** Hàng chờ (thứ tự lên đánh). */
  queue: string[];
  stage: StageId;
  round: number;
  wins: [number, number];
  rounds: RoundInfo[];
  match: number;
  /** Người thắng trận vừa xong (0/1). */
  matchWin: -1 | 0 | 1;
  /** Hết trận nhưng chưa có đối thủ online để đấu tiếp. */
  waiting: boolean;
  snap: VodaiSnap;
  result?: Ranked[];
}

export type VodaiEvent = VodaiSnap | { k: "round"; info: RoundInfo; wins: [number, number] } | { k: "go"; round: number } | { k: "match"; win: 0 | 1; id: string };

interface P {
  id: string;
  name: string;
  wins: number;
  losses: number;
  streak: number;
  best: number;
  /** Nhân vật chọn lần trước (để chọn sẵn cho trận sau). */
  last: CharId | null;
}

interface Slot {
  inp: Input;
  ack: number;
  ackTick: number;
  /** Nút vừa bấm chưa được bước nào dùng tới. */
  press: number;
  off: number;
}

const newSlot = (): Slot => ({ inp: { h: 0, p: 0 }, ack: 0, ackTick: 0, press: 0, off: 0 });

export class VodaiGame implements Game {
  phase: VodaiPhase = "pick";
  players: P[];
  fighters: [string, string];
  queue: string[];
  picks: [CharId | null, CharId | null] = [null, null];
  locked: [boolean, boolean] = [false, false];
  slots: [Slot, Slot] = [newSlot(), newSlot()];
  stage: StageId = "voduong";
  round = 1;
  wins: [number, number] = [0, 0];
  rounds: RoundInfo[] = [];
  match = 1;
  matchWin: -1 | 0 | 1 = -1;
  world: World;
  tick = 0;
  phaseEnd = 0;
  timeLeft = ROUND_MS;
  result?: Ranked[];
  private evs: SimEvent[] = [];
  private loop: ReturnType<typeof setInterval> | null = null;
  private anchor = 0;
  private disposed = false;
  waiting = false;

  constructor(
    seats: Seat[],
    private host: Host,
  ) {
    this.players = seats.map((s) => ({ id: s.id, name: s.name, wins: 0, losses: 0, streak: 0, best: 0, last: null }));
    const ids = this.players.map((p) => p.id);
    this.fighters = [ids[0], ids[1]];
    this.queue = ids.slice(2);
    this.world = newWorld("kiem", "kiem");
    this.newMatch(true);
    this.startLoop();
  }

  get now() {
    return this.tick * TICK_MS;
  }

  private p(id: string) {
    return this.players.find((x) => x.id === id)!;
  }

  view(pid: string): VodaiView {
    return {
      phase: this.phase,
      players: this.players.map((p) => ({ id: p.id, name: p.name, online: this.host.online(p.id), wins: p.wins, losses: p.losses, streak: p.streak, best: p.best })),
      fighters: [...this.fighters],
      picks: this.picks.map((c, i) => (this.locked[i] || this.fighters[i] === pid ? c : null)) as [CharId | null, CharId | null],
      locked: [...this.locked],
      queue: [...this.queue],
      stage: this.stage,
      round: this.round,
      wins: [...this.wins],
      rounds: this.rounds.map((r) => ({ ...r })),
      match: this.match,
      matchWin: this.matchWin,
      waiting: this.waiting,
      snap: this.snap([]),
      result: this.result,
    };
  }

  snap(ev: SimEvent[]): VodaiSnap {
    const r = (v: number) => Math.round(v * 1000) / 1000;
    const w = cloneWorld(this.world);
    for (const f of w.f) {
      f.x = r(f.x);
      f.y = r(f.y);
      f.vx = r(f.vx);
      f.vy = r(f.vy);
      f.mp = r(f.mp);
    }
    for (const p of w.pr) p.x = r(p.x);
    const [a, b] = this.slots;
    return {
      k: "snap",
      t: this.tick,
      ph: this.phase,
      tl: Math.max(0, Math.round(this.timeLeft)),
      c: Math.max(0, Math.round(this.phaseEnd - this.now)),
      w,
      ack: [a.ack, b.ack],
      n: [this.tick - a.ackTick, this.tick - b.ackTick],
      h: [a.inp.h, b.inp.h],
      ev,
    };
  }

  act(pid: string, a: any): void {
    if (!a || typeof a !== "object" || typeof a.k !== "string") throw new Error("Hành động không hợp lệ.");
    if (this.result) throw new Error("Đã kết thúc.");
    const i = this.fighters.indexOf(pid);
    switch (a.k) {
      case "in": {
        if (i < 0) return;
        const { h, p, seq } = a;
        if (!Number.isSafeInteger(h) || !Number.isSafeInteger(p) || h < 0 || p < 0 || h > B_ALL || p > B_ALL) throw new Error("Điều khiển không hợp lệ.");
        if (!Number.isSafeInteger(seq) || seq < 0) throw new Error("Điều khiển không hợp lệ.");
        const s = this.slots[i];
        if (seq <= s.ack) return;
        s.ack = seq;
        s.ackTick = this.tick;
        s.inp = { h, p: 0 };
        s.press |= p;
        return;
      }
      case "pick": {
        if (i < 0) throw new Error("Bạn đang xem, chờ tới lượt nhé.");
        if (this.phase !== "pick") throw new Error("Đã hết giờ chọn nhân vật.");
        if (!CHAR_IDS.includes(a.c)) throw new Error("Nhân vật không hợp lệ.");
        if (this.locked[i]) throw new Error("Bạn đã chốt nhân vật.");
        this.picks[i] = a.c;
        if (a.lock === true) this.locked[i] = true;
        if (this.locked[0] && this.locked[1]) this.phaseEnd = Math.min(this.phaseEnd, this.now + PICKED_MS);
        return this.host.update();
      }
      case "stop": {
        if (!this.host.isHost?.(pid)) throw new Error("Chỉ chủ phòng mới kết thúc được.");
        return this.end();
      }
      default:
        throw new Error("Hành động không hợp lệ.");
    }
  }

  /** Bắt đầu trận mới giữa hai người trong `fighters`. */
  private newMatch(first = false) {
    this.waiting = false;
    this.phase = "pick";
    this.phaseEnd = this.now + PICK_MS;
    this.round = 1;
    this.wins = [0, 0];
    this.rounds = [];
    this.matchWin = -1;
    this.slots = [newSlot(), newSlot()];
    this.picks = [this.p(this.fighters[0]).last, this.p(this.fighters[1]).last];
    this.locked = [false, false];
    this.stage = STAGE_IDS[Math.floor(this.host.rng() * STAGE_IDS.length)];
    const [a, b] = this.fighters.map((id) => this.p(id).name);
    if (!first) this.match++;
    this.host.say(`Trận ${this.match}: ${a} đấu ${b}. Chọn nhân vật!`);
  }

  private startRound(fresh: boolean) {
    const c: [CharId, CharId] = [this.picks[0]!, this.picks[1]!];
    const mp: [number, number] = fresh ? [0, 0] : [this.world.f[0].mp, this.world.f[1].mp];
    this.world = newWorld(c[0], c[1], mp);
    this.timeLeft = ROUND_MS;
    this.phase = "intro";
    this.phaseEnd = this.now + INTRO_MS;
    for (const s of this.slots) {
      s.press = 0;
      s.inp = { h: s.inp.h, p: 0 };
    }
    this.host.update();
  }

  private startLoop() {
    if (this.loop || this.disposed || this.result) return;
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

  private inputs(): Input[] {
    return this.slots.map((s, i) => {
      if (!this.host.online(this.fighters[i])) return NO_INPUT;
      const inp = { h: s.inp.h, p: s.press };
      s.press = 0;
      return inp;
    });
  }

  /** Một bước cố định. */
  step() {
    if (this.disposed || this.result) return;
    this.tick++;
    const due = this.now >= this.phaseEnd - 1e-6;
    switch (this.phase) {
      case "pick":
        if (due) {
          for (const i of [0, 1] as const) if (!this.picks[i]) this.picks[i] = CHAR_IDS[Math.floor(this.host.rng() * CHAR_IDS.length)];
          for (const i of [0, 1] as const) this.p(this.fighters[i]).last = this.picks[i];
          this.startRound(true);
        }
        break;
      case "intro":
        this.evs.push(...stepWorld(this.world, this.inputs()));
        if (due) {
          this.world.lock = 0;
          this.phase = "fight";
          this.host.emit({ k: "go", round: this.round });
          this.host.update();
        }
        break;
      case "fight": {
        this.evs.push(...stepWorld(this.world, this.inputs()));
        if (this.world.ko >= 0) {
          const ko = this.world.ko;
          this.roundOver(ko === 2 ? -1 : ko === 0 ? 1 : 0, ko === 2 ? "double" : "ko");
          break;
        }
        // Đồng hồ dừng khi khựng hình / tung tuyệt chiêu.
        if (this.world.stop <= 0) this.timeLeft -= TICK_MS;
        if (this.timeLeft <= 1e-6) {
          this.timeLeft = 0;
          this.world.lock = 1;
          this.roundOver(timeoutWinner(this.world), "time");
        }
        break;
      }
      case "ko":
        this.evs.push(...stepWorld(this.world, this.inputs()));
        if (due) this.afterRound();
        break;
      case "over":
        stepWorld(this.world, [NO_INPUT, NO_INPUT]);
        if (due) this.nextMatch();
        break;
    }
    if (this.phase === "pick" || this.phase === "intro" || this.phase === "fight") this.checkForfeit();
    if (this.loop && this.tick % SNAP_EVERY === 0) {
      this.host.emit(this.snap(this.evs));
      this.evs = [];
    }
  }

  private checkForfeit() {
    for (const i of [0, 1] as const) {
      const s = this.slots[i];
      if (this.host.online(this.fighters[i])) s.off = 0;
      else if (++s.off * TICK_MS >= FORFEIT_MS) {
        const o = i ? 0 : 1;
        if (!this.host.online(this.fighters[o])) {
          s.off = 0;
          continue;
        }
        this.host.say(`${this.p(this.fighters[i]).name} mất kết nối quá lâu, xử thua.`);
        this.wins[o] = ROUNDS_TO_WIN;
        this.rounds.push({ win: o, why: "forfeit", perfect: false });
        return this.matchOver(o);
      }
    }
  }

  private roundOver(win: -1 | 0 | 1, why: RoundInfo["why"]) {
    const perfect = win !== -1 && this.world.f[win].hp === MAX_HP;
    const info: RoundInfo = { win, why, perfect };
    this.rounds.push(info);
    if (win !== -1) this.wins[win]++;
    // Khóa va chạm để chưởng còn bay không đổi kết quả hiệp đã chốt.
    this.world.lock = 1;
    if (why === "time" && win !== -1) {
      const f = this.world.f[win];
      f.s = "win";
      f.t = 0;
    }
    this.phase = "ko";
    this.phaseEnd = this.now + KO_MS;
    this.host.emit({ k: "round", info, wins: [...this.wins] });
    this.host.update();
  }

  private afterRound() {
    const w = this.wins;
    const done = w[0] >= ROUNDS_TO_WIN || w[1] >= ROUNDS_TO_WIN || this.round >= MAX_ROUNDS;
    if (!done) {
      this.round++;
      return this.startRound(false);
    }
    let win: 0 | 1;
    if (w[0] !== w[1]) win = w[0] > w[1] ? 0 : 1;
    else {
      const [a, b] = this.world.f;
      win = a.dealt !== b.dealt ? (a.dealt > b.dealt ? 0 : 1) : this.host.rng() < 0.5 ? 0 : 1;
    }
    this.matchOver(win);
  }

  private matchOver(win: 0 | 1) {
    this.matchWin = win;
    const wp = this.p(this.fighters[win]);
    const lp = this.p(this.fighters[win ? 0 : 1]);
    wp.wins++;
    wp.streak++;
    wp.best = Math.max(wp.best, wp.streak);
    lp.losses++;
    lp.streak = 0;
    this.phase = "over";
    this.phaseEnd = this.now + OVER_MS;
    this.world.lock = 1;
    const streak = wp.streak >= 2 ? ` (${wp.streak} trận liên tiếp)` : "";
    this.host.say(`${wp.name} thắng ${lp.name} ${Math.max(...this.wins)}–${Math.min(...this.wins)}${streak}!`, "good");
    this.host.emit({ k: "match", win, id: wp.id });
    this.host.update();
  }

  /** Người thắng ở lại, người thua xuống cuối hàng chờ, người đầu hàng chờ (đang online) lên đấu. */
  nextMatch() {
    const win = this.matchWin === -1 ? 0 : this.matchWin;
    const online = (id: string) => this.host.online(id);
    let stay = this.fighters[win];
    let lose = this.fighters[win ? 0 : 1];
    // Người thắng đã rời thì nhường chỗ cho người còn online (người thua, hoặc đầu hàng chờ).
    if (!online(stay) && online(lose)) [stay, lose] = [lose, stay];
    if (!online(stay)) {
      const sub = this.queue.find(online);
      if (sub) {
        this.queue = [...this.queue.filter((id) => id !== sub), stay];
        stay = sub;
      }
    }
    const opp = this.queue.find(online) ?? (online(lose) ? lose : undefined);
    // Không còn ai để đấu thì chờ, tránh thắng xử thua liên tục người đã rời.
    if (!opp || !online(stay)) {
      this.phaseEnd = this.now + 1000;
      if (!this.waiting) {
        this.waiting = true;
        this.host.update();
      }
      return;
    }
    if (opp !== lose) this.queue = [...this.queue.filter((id) => id !== opp), lose];
    // Người ở lại giữ phía của mình trên sàn.
    this.fighters = win === 0 ? [stay, opp] : [opp, stay];
    this.newMatch();
    this.host.update();
  }

  /** Chủ phòng dừng ván từ thanh trên: vẫn tính kết quả. */
  stop() {
    this.end();
  }

  private end() {
    if (this.result) return;
    const order = this.players
      .map((p, i) => ({ p, i }))
      .sort((a, b) => b.p.wins - a.p.wins || a.p.losses - b.p.losses || b.p.best - a.p.best || a.i - b.i);
    this.result = order.map(({ p }) => ({ id: p.id, points: p.wins, note: `${p.wins} thắng · ${p.losses} thua${p.best >= 2 ? ` · chuỗi ${p.best}` : ""}` }));
    this.stopLoop();
    const top = order[0]?.p;
    this.host.say(top && top.wins ? `Kết thúc! ${top.name} vô địch Võ đài với ${top.wins} trận thắng.` : "Kết thúc Võ đài.", "good");
    this.host.finish(this.result, { quiet: true });
    this.host.update();
  }

  presence(): void {
    if (this.disposed) return;
    // Lúc chọn nhân vật mà người đánh rời đi thì cho người trong hàng chờ lên thay.
    if (this.phase === "pick") {
      for (const i of [0, 1] as const) {
        if (this.host.online(this.fighters[i])) continue;
        const sub = this.queue.find((id) => this.host.online(id));
        if (!sub) continue;
        this.queue = [...this.queue.filter((id) => id !== sub), this.fighters[i]];
        this.fighters[i] = sub;
        this.picks[i] = this.p(sub).last;
        this.locked[i] = false;
        this.slots[i] = newSlot();
        this.host.say(`${this.p(sub).name} lên thay.`);
      }
    }
    for (const [i, s] of this.slots.entries()) if (!this.host.online(this.fighters[i])) s.inp = { h: 0, p: 0 };
    if (!this.players.some((p) => this.host.online(p.id))) this.stopLoop();
    else this.startLoop();
    this.host.update();
  }

  dispose(): void {
    this.disposed = true;
    this.stopLoop();
  }
}

export const createVodai: Factory = (seats, host) => new VodaiGame(seats, host);
