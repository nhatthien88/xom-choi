import { GAMES, type Ranked } from "../../shared/protocol.ts";
import { BotIds, botName, type BotLevel, type BotSeat, botThinkMs, isBotLevel, keepBots } from "./bots.ts";
import {
  buildTerrain,
  carveCrater,
  CHAR_CENTER_Y,
  CHAR_IDS,
  CHAR_RADIUS,
  CHARS,
  type CharId,
  type Crater,
  GRAVITY,
  isSolid,
  ITEM_IDS,
  ITEMS,
  type ItemId,
  MAP_IDS,
  MAPS,
  type MapId,
  MAX_WIND,
  MIN_WIND,
  type PhaoMode,
  settlePosition,
  surfaceY,
  walkStep,
  WIND_ACCEL,
  WORLD_H,
  WORLD_W,
} from "./phao-maps.ts";
import { hasLineOfSight, solveBotShot } from "./phao-sim.ts";
import { AWAY_MS, Countdown, type Game, type Host, type Seat, shuffle } from "./types.ts";

export const SETUP_MS = 45_000;
export const PHAO_TURN_MS = 20_000;
export const MAX_TURNS = 40;
export const HEAL_ITEM_AMOUNT = 300;
export const THAYTHUOC_ULT_HEAL = 180;
export const FREEZE_DELAY = 135;
export const DRILL_DIST = 64;
export const PHAO_MAX_PLAYERS = GAMES.find((g) => g.id === "phao")!.max;

/** Aim spread per level: angle in degrees, power in percent points. */
export const BOT_AIM: Record<BotLevel, { angle: number; power: number }> = {
  easy: { angle: 7, power: 12 },
  normal: { angle: 3.5, power: 6 },
  hard: { angle: 1.2, power: 2 },
};

export type Team = "A" | "B";

export interface PhaoPlayerView {
  id: string;
  name: string;
  /** Set for computer players. */
  bot: BotLevel | null;
  charId: CharId | null;
  team: Team | null;
  x: number;
  y: number;
  facing: -1 | 1;
  angle: number;
  hp: number;
  maxHp: number;
  rage: number;
  stamina: number;
  maxStamina: number;
  delay: number;
  alive: boolean;
  frozen: boolean;
  lastPower: number | null;
  cooldowns: Record<ItemId, number>;
}

export interface ProjectilePath {
  /** Sampled [x, y] points along the flight path (rounded to 1 decimal). */
  pts: [number, number][];
  /** Start delay in ms relative to shot start (e.g. for double shot or meteors). */
  startMs: number;
  /** Flight duration in ms. */
  durMs: number;
  /** Visual type of projectile. */
  kind: "normal" | "ult" | "meteor" | "fly" | "drill" | "shuriken" | "ice";
  /** Explosion at end of trajectory, if any. */
  hit?: {
    x: number;
    y: number;
    blastR: number;
    craterR: number;
  };
}

export interface ShotDamageEv {
  targetId: string;
  dmg: number;
  hpAfter: number;
  frozen?: boolean;
  atMs: number;
  x: number;
  y: number;
}

export interface ShotFallEv {
  targetId: string;
  fromY: number;
  toY: number;
  dead: boolean;
  atMs: number;
}

export interface ShotReplay {
  seq: number;
  shooterId: string;
  charId: CharId;
  usedItem: ItemId | null;
  usedUlt: boolean;
  paths: ProjectilePath[];
  damages: ShotDamageEv[];
  falls: ShotFallEv[];
  teleport?: { x: number; y: number; atMs: number };
  totalMs: number;
}

export interface HealEv {
  seq: number;
  by: string;
  kind: "item" | "ult" | "passive";
  targets: { id: string; amount: number; x: number; y: number }[];
}

export interface PhaoView {
  phase: "setup" | "turn" | "anim" | "over";
  mode: PhaoMode;
  mapPick: MapId | "random";
  mapId: MapId;
  turnCount: number;
  maxTurns: number;
  turn: string;
  wind: number;
  players: PhaoPlayerView[];
  /** Turn order preview sorted by lowest delay first (alive players). */
  order: string[];
  activeItem: ItemId | null;
  usedItem: ItemId | null;
  ultArmed: boolean;
  craters: Crater[];
  shot: ShotReplay | null;
  healEv: HealEv | null;
  left: number;
  result?: Ranked[];
}

interface PlayerState {
  id: string;
  name: string;
  bot: BotLevel | null;
  charId: CharId | null;
  team: Team | null;
  x: number;
  y: number;
  facing: -1 | 1;
  angle: number;
  hp: number;
  maxHp: number;
  rage: number;
  stamina: number;
  maxStamina: number;
  delay: number;
  tieBreak: number;
  alive: boolean;
  frozen: boolean;
  lastPower: number | null;
  cooldowns: Record<ItemId, number>;
  damageDealt: number;
  deathOrder: number;
}

function emptyCooldowns(): Record<ItemId, number> {
  return { triple: 0, double: 0, power: 0, fly: 0, heal: 0 };
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function r1(v: number): number {
  return Math.round(v * 10) / 10;
}

/** Pure trajectory simulation for a single projectile. */
interface SimProjectileOpts {
  grid: Uint8Array;
  players: readonly PlayerState[];
  shooterId: string;
  x0: number;
  y0: number;
  vx0: number;
  vy0: number;
  ax: number;
  ay: number;
  drillDist?: number;
  ignoreSelfSec?: number;
  maxTime?: number;
}

interface SimProjectileResult {
  pts: [number, number][];
  durMs: number;
  hit: { x: number; y: number } | null;
}

export function simulateProjectile(opts: SimProjectileOpts): SimProjectileResult {
  const { grid, players, shooterId, ax, ay } = opts;
  const drillTarget = opts.drillDist ?? 0;
  const ignoreSelfSec = opts.ignoreSelfSec ?? 0.16;
  const maxTime = opts.maxTime ?? 6.5;

  const dt = 1 / 60;
  const substeps = 4;
  const subDt = dt / substeps;

  let x = opts.x0;
  let y = opts.y0;
  let vx = opts.vx0;
  let vy = opts.vy0;
  let t = 0;
  let drilled = 0;
  let drilling = false;

  const pts: [number, number][] = [[r1(x), r1(y)]];
  let hit: { x: number; y: number } | null = null;
  let step = 0;

  while (t < maxTime) {
    let collided = false;
    for (let s = 0; s < substeps; s++) {
      const prevX = x;
      const prevY = y;
      vx += ax * subDt;
      vy += ay * subDt;
      x += vx * subDt;
      y += vy * subDt;
      t += subDt;

      // Out of horizontal/bottom bounds
      if (x < -50 || x > WORLD_W + 50 || y > WORLD_H + 30 || y < -1200) {
        collided = true;
        break;
      }

      // Check player hitbox collision
      for (const p of players) {
        if (!p.alive) continue;
        if (p.id === shooterId && t < ignoreSelfSec) continue;
        const dx = x - p.x;
        const dy = y - (p.y - CHAR_CENTER_Y);
        if (dx * dx + dy * dy <= (CHAR_RADIUS + 4) * (CHAR_RADIUS + 4)) {
          hit = { x, y };
          collided = true;
          break;
        }
      }
      if (collided) break;

      // Check terrain collision
      if (y >= 0 && isSolid(grid, x, y)) {
        if (drillTarget > 0) {
          drilling = true;
          drilled += Math.hypot(x - prevX, y - prevY);
          if (drilled >= drillTarget || y >= WORLD_H - 8) {
            hit = { x, y };
            collided = true;
            break;
          }
        } else {
          hit = { x, y };
          collided = true;
          break;
        }
      } else if (drilling && drilled > 8) {
        // Exited the other side of thin ground while drilling -> explode
        hit = { x: prevX, y: prevY };
        collided = true;
        break;
      }
    }

    step++;
    if (collided || step % 2 === 0) {
      pts.push([r1(x), r1(y)]);
    }
    if (collided) break;
  }

  return {
    pts,
    durMs: Math.max(120, Math.round(t * 1000)),
    hit,
  };
}

/** Calculate explosion damage for a target at `(px, py)` from blast `(ex, ey)`. */
export function calcBlastDamage(
  baseDmg: number,
  blastR: number,
  ex: number,
  ey: number,
  px: number,
  py: number,
  sameSide: boolean,
): number {
  const dx = ex - px;
  const dy = ey - (py - CHAR_CENTER_Y);
  const dist = Math.hypot(dx, dy);
  if (dist > blastR + CHAR_RADIUS) return 0;
  const effective = Math.max(0, dist - CHAR_RADIUS * 0.45);
  const ratio = Math.min(1, effective / Math.max(1, blastR));
  const falloff = 1 - 0.72 * ratio;
  let dmg = baseDmg * falloff;
  if (sameSide) dmg *= 0.5;
  return Math.max(1, Math.round(dmg));
}

export class PhaoGame implements Game {
  private phase: "setup" | "turn" | "anim" | "over" = "setup";
  private mode: PhaoMode = "solo";
  private mapPick: MapId | "random" = "random";
  private mapId: MapId = "rungtre";
  private grid: Uint8Array = buildTerrain("rungtre");
  private craters: Crater[] = [];
  private players: PlayerState[];
  private turnId = "";
  private turnCount = 0;
  private wind = 0;
  private activeItem: ItemId | null = null;
  private usedItem: ItemId | null = null;
  private ultArmed = false;
  private pendingDelay = 0;
  private movedThisTurn = 0;
  private shotSeq = 0;
  private shot: ShotReplay | null = null;
  private healSeq = 0;
  private healEv: HealEv | null = null;
  private deathCounter = 0;
  private result: Ranked[] | undefined;
  private timer = new Countdown();
  private turnOnline = true;
  private disposed = false;
  private botIds = new BotIds();
  private botTimer = new Countdown();

  constructor(
    seats: Seat[],
    private host: Host,
    bots?: BotSeat[],
  ) {
    this.players = seats.map((s, i) => this.newPlayer(s.id, s.name, i, null));
    for (const b of keepBots(bots, seats.length, PHAO_MAX_PLAYERS)) this.addBot(b.level);
    if (this.players.length === 4) this.players.forEach((p, i) => (p.team = i % 2 === 0 ? "A" : "B"));

    this.timer.set(SETUP_MS, () => this.autoFinishSetup());
  }

  private newPlayer(id: string, name: string, i: number, bot: BotLevel | null): PlayerState {
    return {
      id,
      name,
      bot,
      charId: null,
      team: null,
      x: 200,
      y: 400,
      facing: 1,
      angle: 35,
      hp: 1000,
      maxHp: 1000,
      rage: 0,
      stamina: 120,
      maxStamina: 120,
      delay: 0,
      tieBreak: i,
      alive: true,
      frozen: false,
      lastPower: null,
      cooldowns: emptyCooldowns(),
      damageDealt: 0,
      deathOrder: 0,
    };
  }

  private addBot(level: BotLevel): PlayerState {
    const id = this.botIds.next();
    const p = this.newPlayer(id, botName(level, this.players.map((x) => x.name)), this.players.length, level);
    p.charId = CHAR_IDS[Math.floor(this.host.rng() * CHAR_IDS.length)];
    this.players.push(p);
    return p;
  }

  bots(): BotSeat[] {
    return this.players.filter((p) => p.bot).map((p) => ({ id: p.id, name: p.name, level: p.bot! }));
  }

  /** Bots never drop; everyone else is whatever the room says. */
  private online(id: string): boolean {
    return !!this.find(id)?.bot || this.host.online(id);
  }

  /** Move bots between teams so each side has 2, when humans alone do not overfill a side. */
  private balanceBotTeams(): void {
    for (const [from, to] of [["A", "B"], ["B", "A"]] as const) {
      while (this.players.filter((p) => p.team === from).length > 2) {
        const b = this.players.find((p) => p.team === from && p.bot);
        if (!b) break;
        b.team = to;
      }
    }
  }

  private find(id: string): PlayerState | undefined {
    return this.players.find((p) => p.id === id);
  }

  private isHost(pid: string): boolean {
    return this.host.isHost ? this.host.isHost(pid) : pid === this.players[0]?.id;
  }

  private sameSide(a: PlayerState, b: PlayerState): boolean {
    if (a.id === b.id) return true;
    return this.mode === "duo" && a.team !== null && a.team === b.team;
  }

  private sortedAlive(): PlayerState[] {
    return this.players
      .filter((p) => p.alive)
      .sort((a, b) => a.delay - b.delay || a.tieBreak - b.tieBreak);
  }

  view(_pid: string): PhaoView {
    return {
      phase: this.phase,
      mode: this.mode,
      mapPick: this.mapPick,
      mapId: this.mapId,
      turnCount: this.turnCount,
      maxTurns: MAX_TURNS,
      turn: this.turnId,
      wind: this.wind,
      players: this.players.map((p) => ({
        id: p.id,
        name: p.name,
        bot: p.bot,
        charId: p.charId,
        team: p.team,
        x: r1(p.x),
        y: r1(p.y),
        facing: p.facing,
        angle: p.angle,
        hp: p.hp,
        maxHp: p.maxHp,
        rage: p.rage,
        stamina: Math.round(p.stamina),
        maxStamina: p.maxStamina,
        delay: p.delay,
        alive: p.alive,
        frozen: p.frozen,
        lastPower: p.lastPower,
        cooldowns: { ...p.cooldowns },
      })),
      order: this.sortedAlive().map((p) => p.id),
      activeItem: this.activeItem,
      usedItem: this.usedItem,
      ultArmed: this.ultArmed,
      craters: this.craters,
      shot: this.shot,
      healEv: this.healEv,
      left: this.timer.left(),
      result: this.result,
    };
  }

  act(pid: string, a: any): void {
    if (!a || typeof a !== "object" || typeof a.k !== "string") {
      throw new Error("Hành động không hợp lệ.");
    }
    const p = this.find(pid);
    if (!p) throw new Error("Bạn không có trong ván này.");

    if (this.phase === "setup") {
      this.actSetup(p, a);
      return;
    }

    if (this.phase !== "turn") {
      throw new Error("Đang diễn hoạt, chờ lượt tiếp theo.");
    }
    if (pid !== this.turnId) {
      throw new Error("Chưa tới lượt bạn.");
    }
    if (!p.alive) {
      throw new Error("Bạn đã bị hạ.");
    }

    switch (a.k) {
      case "move":
        this.actMove(p, a);
        return;
      case "aim":
        this.actAim(p, a);
        return;
      case "item":
        this.actItem(p, a);
        return;
      case "ult":
        this.actUlt(p);
        return;
      case "fire":
        this.actFire(p, a);
        return;
      case "pass":
        this.endTurn(p, 80);
        return;
      default:
        throw new Error("Hành động không hợp lệ.");
    }
  }

  private actSetup(p: PlayerState, a: any): void {
    switch (a.k) {
      case "mode": {
        if (!this.isHost(p.id)) throw new Error("Chỉ chủ phòng mới đổi được chế độ.");
        if (a.mode !== "solo" && a.mode !== "duo") throw new Error("Chế độ không hợp lệ.");
        if (a.mode === "duo" && this.players.length !== 4) {
          throw new Error("Chế độ đôi cần đúng 4 người chơi.");
        }
        this.mode = a.mode;
        if (this.mode === "duo") {
          this.players.forEach((pl, i) => {
            if (!pl.team) pl.team = i % 2 === 0 ? "A" : "B";
          });
        }
        this.host.update();
        return;
      }
      case "map": {
        if (!this.isHost(p.id)) throw new Error("Chỉ chủ phòng mới đổi được bản đồ.");
        if (a.map !== "random" && !MAP_IDS.includes(a.map)) throw new Error("Bản đồ không hợp lệ.");
        this.mapPick = a.map;
        this.host.update();
        return;
      }
      case "char": {
        if (!CHAR_IDS.includes(a.charId)) throw new Error("Nhân vật không hợp lệ.");
        p.charId = a.charId;
        this.host.update();
        return;
      }
      case "team": {
        if (this.mode !== "duo") throw new Error("Chỉ chọn đội ở chế độ đôi.");
        if (a.team !== "A" && a.team !== "B") throw new Error("Đội không hợp lệ.");
        p.team = a.team;
        this.balanceBotTeams();
        this.host.update();
        return;
      }
      case "addBot": {
        if (!this.isHost(p.id)) throw new Error("Chỉ chủ phòng mới thêm máy được.");
        if (!isBotLevel(a.level)) throw new Error("Mức máy không hợp lệ.");
        if (this.players.length >= PHAO_MAX_PLAYERS) throw new Error(`Bắn pháo chỉ có ${PHAO_MAX_PLAYERS} ghế.`);
        this.addBot(a.level);
        this.host.update();
        return;
      }
      case "removeBot": {
        if (!this.isHost(p.id)) throw new Error("Chỉ chủ phòng mới bỏ máy được.");
        const b = this.players.find((x) => x.id === a.id && x.bot);
        if (!b) throw new Error("Không có máy này.");
        this.players = this.players.filter((x) => x !== b);
        if (this.mode === "duo") this.mode = "solo";
        this.host.update();
        return;
      }
      case "begin": {
        if (!this.isHost(p.id)) throw new Error("Chỉ chủ phòng mới bắt đầu trận được.");
        if (this.players.length < 2) throw new Error("Cần ít nhất 2 người, hãy thêm máy để chơi.");
        if (this.players.some((pl) => !pl.charId)) {
          throw new Error("Chờ mọi người chọn xong nhân vật.");
        }
        if (this.mode === "duo") {
          this.balanceBotTeams();
          const countA = this.players.filter((pl) => pl.team === "A").length;
          if (countA !== 2) throw new Error("Chế độ đôi cần đúng 2 người mỗi đội.");
        }
        this.startBattle();
        return;
      }
      default:
        throw new Error("Hành động không hợp lệ trong pha chuẩn bị.");
    }
  }

  private autoFinishSetup(): void {
    if (this.disposed || this.phase !== "setup") return;
    if (this.players.length < 2) this.addBot("normal");
    for (const p of this.players) {
      if (!p.charId) {
        p.charId = CHAR_IDS[Math.floor(this.host.rng() * CHAR_IDS.length)];
      }
    }
    if (this.mode === "duo") {
      // Auto-balance to 2 in A and 2 in B
      const teamA = this.players.filter((p) => p.team === "A");
      const teamB = this.players.filter((p) => p.team === "B");
      const none = this.players.filter((p) => p.team !== "A" && p.team !== "B");
      for (const p of none) {
        if (teamA.length < 2) {
          p.team = "A";
          teamA.push(p);
        } else {
          p.team = "B";
          teamB.push(p);
        }
      }
      while (teamA.length > 2) {
        const moved = teamA.pop()!;
        moved.team = "B";
        teamB.push(moved);
      }
      while (teamB.length > 2) {
        const moved = teamB.pop()!;
        moved.team = "A";
        teamA.push(moved);
      }
    }
    this.startBattle();
  }

  private startBattle(): void {
    this.timer.clear();
    this.mapId =
      this.mapPick === "random"
        ? MAP_IDS[Math.floor(this.host.rng() * MAP_IDS.length)]
        : this.mapPick;
    this.grid = buildTerrain(this.mapId);
    this.craters = [];
    const mapSpec = MAPS[this.mapId];

    // Pick spawn slots: for 2 players use outer/mid spread; for 3-4 use shuffled spawns
    const n = this.players.length;
    let spawnXs: number[];
    if (n === 2) {
      spawnXs = [mapSpec.spawns[0], mapSpec.spawns[3]];
    } else if (n === 3) {
      spawnXs = [mapSpec.spawns[0], mapSpec.spawns[1], mapSpec.spawns[3]];
    } else {
      spawnXs = [...mapSpec.spawns];
    }
    shuffle(spawnXs, this.host.rng);

    // Shuffle initial turn tie-breaks
    const tieBreaks = this.players.map((_, i) => i);
    shuffle(tieBreaks, this.host.rng);

    for (let i = 0; i < this.players.length; i++) {
      const p = this.players[i];
      const spec = CHARS[p.charId!];
      p.maxHp = spec.maxHp;
      p.hp = spec.maxHp;
      p.maxStamina = spec.stamina;
      p.stamina = spec.stamina;
      p.rage = 0;
      p.delay = 0;
      p.tieBreak = tieBreaks[i];
      p.alive = true;
      p.frozen = false;
      p.lastPower = null;
      p.cooldowns = emptyCooldowns();
      p.damageDealt = 0;
      p.deathOrder = 0;
      p.x = spawnXs[i];
      const sy = surfaceY(this.grid, p.x, 0);
      p.y = sy ?? 500;
      p.facing = p.x < WORLD_W / 2 ? 1 : -1;
      p.angle = 35;
      if (this.mode === "solo") p.team = null;
    }

    this.turnCount = 0;
    this.shot = null;
    this.healEv = null;
    this.host.say(
      `Vào trận! Bản đồ: ${mapSpec.name} (${this.mode === "duo" ? "Đôi 2v2" : "Đơn"}).`,
      "sys",
    );
    this.nextTurn();
  }

  private rollWind(): number {
    return MIN_WIND + Math.floor(this.host.rng() * (MAX_WIND - MIN_WIND + 1));
  }

  private nextTurn(): void {
    if (this.disposed) return;
    if (this.checkVictory()) return;

    if (this.turnCount >= MAX_TURNS) {
      this.finishByTimeout();
      return;
    }

    const alive = this.sortedAlive();
    if (alive.length === 0) {
      this.finishByTimeout();
      return;
    }

    const cur = alive[0];
    this.turnCount++;
    this.turnId = cur.id;
    this.phase = "turn";
    this.activeItem = null;
    this.usedItem = null;
    this.ultArmed = false;
    this.pendingDelay = 0;
    this.movedThisTurn = 0;
    this.wind = this.rollWind();
    cur.frozen = false;

    const spec = CHARS[cur.charId!];
    cur.stamina = spec.stamina;

    // Decrement item cooldowns for the acting player
    for (const id of ITEM_IDS) {
      if (cur.cooldowns[id] > 0) cur.cooldowns[id]--;
    }

    // Passive self-heal (Thầy Lang)
    if (spec.passiveHeal > 0 && cur.hp < cur.maxHp) {
      const gained = Math.min(spec.passiveHeal, cur.maxHp - cur.hp);
      cur.hp += gained;
      this.healEv = {
        seq: ++this.healSeq,
        by: cur.id,
        kind: "passive",
        targets: [{ id: cur.id, amount: gained, x: r1(cur.x), y: r1(cur.y) }],
      };
    }

    this.armTurnTimer();
    this.host.update();
  }

  private armTurnTimer(): void {
    if (this.phase !== "turn") return;
    this.turnOnline = this.online(this.turnId);
    const ms = this.turnOnline ? PHAO_TURN_MS : AWAY_MS;
    this.timer.set(ms, () => {
      if (this.disposed || this.phase !== "turn") return;
      const p = this.find(this.turnId);
      if (p) this.endTurn(p, 80);
    });
    const cur = this.find(this.turnId);
    if (cur?.bot) {
      const id = cur.id;
      const turn = this.turnCount;
      this.botTimer.set(botThinkMs(this.host.rng), () => {
        if (this.disposed || this.phase !== "turn" || this.turnId !== id || this.turnCount !== turn) return;
        this.botPlay(cur);
      });
    }
  }

  /** One bot turn: maybe an item or ultimate, then a shot at the nearest foe with level-based spread. */
  private botPlay(me: PlayerState): void {
    const level = me.bot!;
    const foes = this.players.filter((x) => x.alive && !this.sameSide(me, x));
    if (!foes.length) return this.endTurn(me, 80);
    const foe = foes.reduce((a, b) => (Math.abs(b.x - me.x) < Math.abs(a.x - me.x) ? b : a));
    const rng = this.host.rng;
    const tryAct = (a: unknown) => {
      try {
        this.act(me.id, a);
        return true;
      } catch {
        return false;
      }
    };
    const stillMyTurn = () => this.phase === "turn" && this.turnId === me.id;

    let straightUlt = false;
    if (me.rage >= 100) {
      if (me.charId === "thaythuoc") {
        if (me.hp <= me.maxHp * 0.8) tryAct({ k: "ult" });
      } else if (me.charId === "ninja") {
        if (hasLineOfSight(this.grid, me.x, me.y - CHAR_CENTER_Y - 4, foe.x, foe.y - CHAR_CENTER_Y)) straightUlt = tryAct({ k: "ult" });
      } else {
        tryAct({ k: "ult" });
      }
      if (!stillMyTurn()) return;
    }
    if (level !== "easy") {
      if (me.hp <= me.maxHp * 0.55 && me.cooldowns.heal === 0) tryAct({ k: "item", item: "heal" });
      else if (!straightUlt && me.cooldowns.power === 0 && rng() < (level === "hard" ? 0.8 : 0.4)) tryAct({ k: "item", item: "power" });
      if (!stillMyTurn()) return;
    }

    // A steady rng gives the exact solution; the spread comes from the level below.
    const aim = solveBotShot(me.x, me.y - CHAR_CENTER_Y, foe.x, foe.y - CHAR_CENTER_Y, this.wind, me.charId!, straightUlt, () => 0.5);
    const noise = () => (rng() + rng() + rng() - 1.5) / 1.5;
    const spread = BOT_AIM[level];
    const spec = CHARS[me.charId!];
    const angle = Math.round(clamp(aim.angle + noise() * spread.angle, spec.minAngle, spec.maxAngle));
    const power = Math.round(clamp(aim.power + noise() * spread.power, 5, 100));
    if (!tryAct({ k: "fire", angle, power, facing: aim.facing }) && stillMyTurn()) this.endTurn(me, 80);
  }

  private actMove(p: PlayerState, a: any): void {
    const dir = a.dir === -1 ? -1 : a.dir === 1 ? 1 : 0;
    if (dir === 0) throw new Error("Hướng di chuyển không hợp lệ.");
    const rawSteps = a.steps === undefined ? 6 : Number(a.steps);
    if (!Number.isFinite(rawSteps) || rawSteps <= 0) throw new Error("Số bước không hợp lệ.");
    const steps = clamp(Math.round(rawSteps), 1, 20);
    p.facing = dir;
    if (p.stamina <= 0) {
      this.host.update();
      return;
    }

    const waterY = MAPS[this.mapId].waterY;
    const stepUnit = 2;
    let remaining = Math.min(steps, p.stamina);
    while (remaining >= stepUnit) {
      const res = walkStep(this.grid, p.x, p.y, dir * stepUnit, waterY);
      if (!res) break;
      p.x = res.x;
      p.y = res.y;
      p.stamina = Math.max(0, p.stamina - stepUnit);
      this.movedThisTurn += stepUnit;
      remaining -= stepUnit;
      if (res.dead) {
        this.killPlayer(p);
        this.host.say(`${p.name} trượt chân rơi xuống vực!`, "sys");
        this.endTurn(p, 80);
        return;
      }
    }
    this.host.update();
  }

  private actAim(p: PlayerState, a: any): void {
    const spec = CHARS[p.charId!];
    const angle = Number(a.angle);
    if (!Number.isFinite(angle)) throw new Error("Góc bắn không hợp lệ.");
    p.angle = Math.round(clamp(angle, spec.minAngle, spec.maxAngle));
    if (a.facing === -1 || a.facing === 1) p.facing = a.facing;
    this.host.update();
  }

  private actItem(p: PlayerState, a: any): void {
    const itemId = a.item as ItemId;
    if (!ITEM_IDS.includes(itemId)) throw new Error("Vật phẩm không hợp lệ.");
    if (this.usedItem !== null) throw new Error("Mỗi lượt chỉ dùng được 1 vật phẩm.");
    if (p.cooldowns[itemId] > 0) {
      throw new Error(`${ITEMS[itemId].name} còn hồi ${p.cooldowns[itemId]} lượt.`);
    }

    const spec = ITEMS[itemId];
    this.usedItem = itemId;
    p.cooldowns[itemId] = spec.cooldown + 1; // decremented at start of next turn
    this.pendingDelay += spec.delay;

    if (itemId === "heal") {
      const gained = Math.min(HEAL_ITEM_AMOUNT, p.maxHp - p.hp);
      p.hp += gained;
      this.healEv = {
        seq: ++this.healSeq,
        by: p.id,
        kind: "item",
        targets: [{ id: p.id, amount: gained, x: r1(p.x), y: r1(p.y) }],
      };
      this.host.say(`${p.name} dùng ${spec.name} (+${gained} HP).`, "sys");
    } else {
      if (itemId === "fly") this.ultArmed = false;
      this.activeItem = itemId;
    }
    this.host.update();
  }

  private actUlt(p: PlayerState): void {
    if (p.rage < 100) throw new Error("Chưa đủ 100 nộ để dùng chiêu đặc biệt.");
    const spec = CHARS[p.charId!];

    if (p.charId === "thaythuoc") {
      // Hồi xuân triggers immediately and player still shoots normally!
      p.rage = 0;
      this.pendingDelay += spec.ultDelay;
      const targets: { id: string; amount: number; x: number; y: number }[] = [];
      for (const pl of this.players) {
        if (!pl.alive) continue;
        if (pl.id === p.id || (this.mode === "duo" && pl.team === p.team)) {
          const gained = Math.min(THAYTHUOC_ULT_HEAL, pl.maxHp - pl.hp);
          pl.hp += gained;
          targets.push({ id: pl.id, amount: gained, x: r1(pl.x), y: r1(pl.y) });
        }
      }
      this.healEv = { seq: ++this.healSeq, by: p.id, kind: "ult", targets };
      this.host.say(`${p.name} tung ${spec.ultName}!`, "good");
      this.host.update();
      return;
    }

    if (this.activeItem === "fly") {
      throw new Error("Không thể dùng chiêu đặc biệt cùng với Bay.");
    }
    this.ultArmed = !this.ultArmed;
    this.host.update();
  }

  private actFire(p: PlayerState, a: any): void {
    const spec = CHARS[p.charId!];
    const angle = Number(a.angle);
    const power = Number(a.power);
    if (!Number.isFinite(angle) || angle < spec.minAngle - 0.5 || angle > spec.maxAngle + 0.5) {
      throw new Error("Góc bắn nằm ngoài giới hạn.");
    }
    if (!Number.isFinite(power) || power < 5 || power > 100) {
      throw new Error("Lực bắn phải từ 5 đến 100.");
    }
    if (a.facing === -1 || a.facing === 1) p.facing = a.facing;

    p.angle = Math.round(clamp(angle, spec.minAngle, spec.maxAngle));
    const clampedPower = clamp(power, 5, 100);
    p.lastPower = Math.round(clampedPower);

    const usedUlt = this.ultArmed && p.rage >= 100 && p.charId !== "thaythuoc";
    if (usedUlt) {
      p.rage = 0;
      this.pendingDelay += spec.ultDelay;
    }

    const replay = this.resolveShot(p, p.angle, clampedPower, this.activeItem, usedUlt);
    this.shot = replay;

    // Apply total delay for this turn
    const moveDelay = Math.round(this.movedThisTurn * 0.25);
    p.delay += spec.baseDelay + moveDelay + this.pendingDelay;

    // Enter animation phase before next turn starts
    this.phase = "anim";
    this.activeItem = null;
    this.ultArmed = false;
    this.timer.set(replay.totalMs, () => {
      if (this.disposed) return;
      this.nextTurn();
    });
    this.host.update();
  }

  private resolveShot(
    shooter: PlayerState,
    angle: number,
    power: number,
    item: ItemId | null,
    usedUlt: boolean,
  ): ShotReplay {
    const spec = CHARS[shooter.charId!];
    const waterY = MAPS[this.mapId].waterY;

    const paths: ProjectilePath[] = [];
    const damages: ShotDamageEv[] = [];
    const falls: ShotFallEv[] = [];
    let teleport: { x: number; y: number; atMs: number } | undefined;

    const isFly = item === "fly" && !usedUlt;
    const isTriple = item === "triple" && !isFly;
    const isDouble = item === "double" && !isFly;
    const dmgMult =
      (item === "power" ? 1.3 : 1) *
      (isTriple ? 0.55 : 1) *
      (isDouble ? 0.72 : 1);

    const baseSpeed = (power / 100) * spec.maxSpeed;
    const windAx = this.wind * WIND_ACCEL * spec.windFactor;

    const applyExplosion = (
      ex: number,
      ey: number,
      blastR: number,
      craterR: number,
      baseDmg: number,
      atMs: number,
      freezeEnemies: boolean,
    ) => {
      if (craterR > 0) {
        const crater: Crater = { x: Math.round(ex), y: Math.round(ey), r: Math.round(craterR) };
        carveCrater(this.grid, crater.x, crater.y, crater.r);
        this.craters.push(crater);
      }

      // Damage all alive players in blast radius
      for (const target of this.players) {
        if (!target.alive) continue;
        const sameSide = this.sameSide(shooter, target);
        const dmg = calcBlastDamage(baseDmg, blastR, ex, ey, target.x, target.y, sameSide);
        if (dmg > 0) {
          target.hp = Math.max(0, target.hp - dmg);
          if (!sameSide) {
            shooter.damageDealt += dmg;
            if (!usedUlt) {
              shooter.rage = Math.min(100, shooter.rage + Math.round(dmg * 0.14));
            }
          }
          target.rage = Math.min(100, target.rage + Math.round(dmg * 0.18));

          let frozen = false;
          if (freezeEnemies && !sameSide && target.hp > 0) {
            target.delay += FREEZE_DELAY;
            target.frozen = true;
            frozen = true;
          }

          damages.push({
            targetId: target.id,
            dmg,
            hpAfter: target.hp,
            ...(frozen ? { frozen: true } : {}),
            atMs,
            x: r1(target.x),
            y: r1(target.y - CHAR_CENTER_Y),
          });

          if (target.hp <= 0) {
            this.killPlayer(target);
          }
        }
      }

      // Settle all alive players onto remaining ground
      for (const target of this.players) {
        if (!target.alive) continue;
        const fromY = target.y;
        const settled = settlePosition(this.grid, target.x, target.y, waterY);
        if (Math.abs(settled.y - fromY) > 1 || settled.dead) {
          target.y = settled.y;
          falls.push({
            targetId: target.id,
            fromY: r1(fromY),
            toY: r1(settled.y),
            dead: settled.dead,
            atMs: atMs + 120,
          });
          if (settled.dead) {
            this.killPlayer(target);
          }
        }
      }
    };

    const fireVolley = (startMs: number) => {
      const muzzleX = shooter.x + shooter.facing * 18;
      const muzzleY = shooter.y - CHAR_CENTER_Y - 4;
      const angles = isTriple ? [angle - 5, angle, angle + 5] : [angle];
      let volleyEndMs = startMs;

      const isNinjaUlt = usedUlt && shooter.charId === "ninja";
      const isThomoUlt = usedUlt && shooter.charId === "thomo";
      const isPhaoUlt = usedUlt && shooter.charId === "phaothu";
      const isMuaUlt = usedUlt && shooter.charId === "muaten";
      const isBangUlt = usedUlt && shooter.charId === "banggia";

      const launchSpeed = isNinjaUlt
        ? spec.maxSpeed * (0.48 + 0.52 * (power / 100))
        : baseSpeed;

      // Simulate all simultaneously-fired shells against current terrain/players before applying impacts,
      // then resolve explosions in chronological order of impactMs.
      const sims = angles
        .map((deg) => {
          const rad = (deg * Math.PI) / 180;
          const sim = simulateProjectile({
            grid: this.grid,
            players: this.players,
            shooterId: shooter.id,
            x0: muzzleX,
            y0: muzzleY,
            vx0: shooter.facing * launchSpeed * Math.cos(rad),
            vy0: -launchSpeed * Math.sin(rad),
            ax: isNinjaUlt ? 0 : windAx,
            ay: isNinjaUlt ? 0 : GRAVITY,
            drillDist: isThomoUlt ? DRILL_DIST : 0,
          });
          return { sim, impactMs: startMs + sim.durMs };
        })
        .sort((a, b) => a.impactMs - b.impactMs);

      for (const { sim, impactMs } of sims) {
        volleyEndMs = Math.max(volleyEndMs, impactMs);

        if (isFly) {
          paths.push({
            pts: sim.pts,
            startMs,
            durMs: sim.durMs,
            kind: "fly",
          });
          if (sim.hit) {
            const tx = clamp(sim.hit.x, CHAR_RADIUS, WORLD_W - CHAR_RADIUS);
            const settled = settlePosition(this.grid, tx, Math.max(0, sim.hit.y - 6), waterY);
            if (!settled.dead) {
              shooter.x = tx;
              shooter.y = settled.y;
              teleport = { x: r1(tx), y: r1(settled.y), atMs: impactMs };
            }
          }
          continue;
        }

        let blastR = spec.blastRadius;
        let craterR = spec.craterRadius;
        let baseDmg = spec.atk * dmgMult;
        let kind: ProjectilePath["kind"] = "normal";

        if (isPhaoUlt) {
          blastR *= 1.8;
          craterR *= 1.55;
          baseDmg *= 1.6;
          kind = "ult";
        } else if (isThomoUlt) {
          blastR *= 1.35;
          craterR *= 1.85;
          baseDmg *= 1.25;
          kind = "drill";
        } else if (isNinjaUlt) {
          blastR *= 1.15;
          craterR *= 0.9;
          baseDmg *= 1.35;
          kind = "shuriken";
        } else if (isBangUlt) {
          blastR *= 1.35;
          craterR *= 1.0;
          baseDmg *= 1.05;
          kind = "ice";
        } else if (isMuaUlt) {
          blastR *= 0.8;
          craterR *= 0.65;
          baseDmg *= 0.35;
          kind = "ult";
        }

        paths.push({
          pts: sim.pts,
          startMs,
          durMs: sim.durMs,
          kind,
          ...(sim.hit ? { hit: { x: r1(sim.hit.x), y: r1(sim.hit.y), blastR: Math.round(blastR), craterR: Math.round(craterR) } } : {}),
        });

        if (sim.hit) {
          applyExplosion(sim.hit.x, sim.hit.y, blastR, craterR, baseDmg, impactMs, isBangUlt);

          // Cung Mưa ult: 5 meteors falling straight down from the sky around impact point
          if (isMuaUlt) {
            const offsets = [-84, -42, 0, 42, 84];
            const mBlastR = spec.blastRadius * 0.85;
            const mCraterR = spec.craterRadius * 0.65;
            const mDmg = spec.atk * 0.5 * dmgMult;
            for (let m = 0; m < offsets.length; m++) {
              const mx = clamp(sim.hit.x + offsets[m], 20, WORLD_W - 20);
              const mStart = impactMs + 80 + m * 110;
              const mSim = simulateProjectile({
                grid: this.grid,
                players: this.players,
                shooterId: "", // meteors can hit anyone including shooter
                x0: mx,
                y0: -30,
                vx0: 0,
                vy0: 780,
                ax: 0,
                ay: 140,
                ignoreSelfSec: 0,
                maxTime: 2.5,
              });
              const mImpact = mStart + mSim.durMs;
              volleyEndMs = Math.max(volleyEndMs, mImpact);
              paths.push({
                pts: mSim.pts,
                startMs: mStart,
                durMs: mSim.durMs,
                kind: "meteor",
                ...(mSim.hit
                  ? { hit: { x: r1(mSim.hit.x), y: r1(mSim.hit.y), blastR: Math.round(mBlastR), craterR: Math.round(mCraterR) } }
                  : {}),
              });
              if (mSim.hit) {
                applyExplosion(mSim.hit.x, mSim.hit.y, mBlastR, mCraterR, mDmg, mImpact, false);
              }
            }
          }
        }
      }

      return volleyEndMs;
    };

    let endMs = fireVolley(0);
    if (isDouble && shooter.alive) {
      endMs = fireVolley(endMs + 220);
    }

    const totalMs = clamp(endMs + 650, 800, 4500);
    return {
      seq: ++this.shotSeq,
      shooterId: shooter.id,
      charId: shooter.charId!,
      usedItem: item,
      usedUlt,
      paths,
      damages,
      falls,
      ...(teleport ? { teleport } : {}),
      totalMs,
    };
  }

  private killPlayer(p: PlayerState): void {
    if (!p.alive) return;
    p.alive = false;
    p.hp = 0;
    p.deathOrder = ++this.deathCounter;
  }

  private endTurn(p: PlayerState, extraDelay: number): void {
    this.timer.clear();
    p.delay += extraDelay + this.pendingDelay + Math.round(this.movedThisTurn * 0.25);
    this.activeItem = null;
    this.ultArmed = false;
    this.nextTurn();
  }

  private checkVictory(): boolean {
    if (this.mode === "duo") {
      const aliveA = this.players.filter((p) => p.team === "A" && p.alive).length;
      const aliveB = this.players.filter((p) => p.team === "B" && p.alive).length;
      if (aliveA > 0 && aliveB > 0) return false;

      let winTeam: Team | null = null;
      if (aliveA > 0) winTeam = "A";
      else if (aliveB > 0) winTeam = "B";
      else {
        // Mutual destruction: team whose last member died later wins
        const maxA = Math.max(...this.players.filter((p) => p.team === "A").map((p) => p.deathOrder));
        const maxB = Math.max(...this.players.filter((p) => p.team === "B").map((p) => p.deathOrder));
        winTeam = maxA >= maxB ? "A" : "B";
      }
      this.finishDuo(winTeam, "Hạ gục toàn bộ đối thủ");
      return true;
    }

    const alive = this.players.filter((p) => p.alive);
    if (alive.length > 1) return false;
    this.finishSolo();
    return true;
  }

  private finishSolo(): void {
    // Survivors first (by HP desc, damageDealt desc), then eliminated in reverse death order
    const ranked = [...this.players].sort((a, b) => {
      if (a.alive !== b.alive) return a.alive ? -1 : 1;
      if (a.alive && b.alive) return b.hp - a.hp || b.damageDealt - a.damageDealt;
      return b.deathOrder - a.deathOrder || b.damageDealt - a.damageDealt;
    });
    const n = ranked.length;
    const result: Ranked[] = ranked.map((p, i) => ({
      id: p.id,
      points: n - 1 - i,
      note: p.alive ? `Còn ${p.hp} HP` : `Bị hạ (#${i + 1})`,
    }));
    this.conclude(result, false);
  }

  private finishDuo(winTeam: Team, reason: string): void {
    const ordered = [...this.players].sort((a, b) => {
      const aw = a.team === winTeam ? 0 : 1;
      const bw = b.team === winTeam ? 0 : 1;
      if (aw !== bw) return aw - bw;
      return b.hp - a.hp || b.damageDealt - a.damageDealt;
    });
    const result: Ranked[] = ordered.map((p) => ({
      id: p.id,
      points: p.team === winTeam ? 2 : 0,
      note: `Đội ${p.team}${p.alive ? ` · ${p.hp} HP` : " · Bị hạ"}`,
    }));
    this.host.say(`Đội ${winTeam} thắng ván này! (${reason})`, "good");
    this.conclude(result, true);
  }

  private finishByTimeout(): void {
    if (this.mode === "duo") {
      const hpA = this.players.filter((p) => p.team === "A").reduce((s, p) => s + p.hp, 0);
      const hpB = this.players.filter((p) => p.team === "B").reduce((s, p) => s + p.hp, 0);
      const dmgA = this.players.filter((p) => p.team === "A").reduce((s, p) => s + p.damageDealt, 0);
      const dmgB = this.players.filter((p) => p.team === "B").reduce((s, p) => s + p.damageDealt, 0);
      const winTeam: Team = hpA > hpB || (hpA === hpB && dmgA >= dmgB) ? "A" : "B";
      this.finishDuo(winTeam, `Hết ${MAX_TURNS} lượt, tổng máu ${winTeam === "A" ? hpA : hpB} vs ${winTeam === "A" ? hpB : hpA}`);
    } else {
      this.host.say(`Hết ${MAX_TURNS} lượt — phân thắng bại theo máu còn lại!`, "sys");
      this.finishSolo();
    }
  }

  private conclude(result: Ranked[], quiet: boolean): void {
    this.timer.clear();
    this.botTimer.clear();
    // The room only knows real people, so it cannot name a winning bot.
    const top = this.find(result[0]?.id ?? "");
    if (!quiet && top?.bot) this.host.say(`${top.name} thắng ván này!`, "good");
    this.phase = "over";
    this.result = result;
    this.host.finish(result, quiet ? { quiet: true } : undefined);
    this.host.update();
  }

  presence(): void {
    if (this.phase !== "turn") return;
    const online = this.online(this.turnId);
    if (online === this.turnOnline) return;
    this.armTurnTimer();
    this.host.update();
  }

  dispose(): void {
    this.disposed = true;
    this.timer.clear();
    this.botTimer.clear();
  }
}

export function createPhao(seats: Seat[], host: Host, bots?: BotSeat[]): Game {
  return new PhaoGame(seats, host, bots);
}
