import { useEffect, useRef, useState } from "react";
import { SKIN_IDS, type SkinId } from "../../../server/games/bom-maps.ts";
import { type BongEvent, type BongView, F_ONLINE, F_SPRINT, GOAL_MS, GOAL_OPTS, MAX_TEAM, MINUTE_OPTS } from "../../../server/games/bong.ts";
import { BALL_R, CENTER_R, CHARGE_MAX, CX, CY, FX0, FX1, FY0, FY1, GOAL_DEPTH, GOAL_Y0, GOAL_Y1, PITCH_IDS, type TeamId, WORLD_H, WORLD_W } from "../../../server/games/bong-sim.ts";
import { type GameProps, nameOf, Result } from "../common.tsx";
import { net } from "../net.ts";
import { SKIN_ART } from "./bom-art.ts";
import { BALL, FX, PITCH_ART, PLAYER_ART, TEAM_ART } from "./bong-art.ts";
import { BongNet, type Pose } from "./bong-net.ts";
import "./bong.css";

export function BongIcon() {
  return (
    <>
      <circle cx="16" cy="16" r="11" fill="#fff" />
      <path d="M16 11.5l4.3 3.1-1.6 5h-5.4l-1.6-5z" fill="currentColor" />
      <path d="M16 11.5V5.5M20.3 14.6l5.5-2M18.7 19.6l3.3 4.8M13.3 19.6l-3.3 4.8M11.7 14.6l-5.5-2" />
    </>
  );
}

const TEAMS: TeamId[] = ["do", "xanh"];
const PITCH_SHORT = { co: "Cỏ ban ngày", dem: "Đêm đèn pha", cat: "Cát bãi biển" } as const;

const imgs = new Map<string, HTMLImageElement>();
function img(src: string): HTMLImageElement | null {
  let i = imgs.get(src);
  if (!i) {
    i = new Image();
    i.src = src;
    imgs.set(src, i);
  }
  return i.complete && i.naturalWidth > 0 ? i : null;
}

function preload(view: BongView) {
  const a = PITCH_ART[view.pitch];
  const list = [a.bg, a.goalBack, a.goalFront, BALL.ball, BALL.shadow, ...BALL.spin, ...FX.confetti, FX.kickRing, FX.goal, FX.dust, TEAM_ART.do.badge, TEAM_ART.xanh.badge];
  const skins = view.players.length ? view.players.map((p) => [p.skin, p.team] as const) : SKIN_IDS.flatMap((s) => TEAMS.map((t) => [s, t] as const));
  for (const [s, t] of skins) {
    const k = PLAYER_ART[s][t];
    list.push(k.idle, ...k.run, k.kick);
  }
  for (const u of list) img(u);
}

let enteredFullscreen = false;

async function landscapeFullscreen() {
  try {
    if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
      await document.documentElement.requestFullscreen();
      enteredFullscreen = true;
    }
  } catch {
    // Trình duyệt chặn thì thôi.
  }
  try {
    const o = screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> };
    if (o?.lock) await o.lock("landscape");
  } catch {
    // iOS Safari không khóa được hướng màn hình.
  }
}

function leaveFullscreen() {
  try {
    screen.orientation?.unlock?.();
  } catch {
    // Không khóa thì thôi.
  }
  if (enteredFullscreen && document.fullscreenElement) void document.exitFullscreen?.().catch(() => {});
  enteredFullscreen = false;
}

const isTouch = () => !!window.matchMedia?.("(pointer: coarse)").matches;
/** Điện thoại xoay ngang: camera bám theo mình và bóng. */
const isCompact = () => window.innerHeight <= 500 || isTouch();

function useCompact() {
  const [c, setC] = useState(isCompact);
  useEffect(() => {
    const f = () => setC(isCompact());
    window.addEventListener("resize", f);
    return () => window.removeEventListener("resize", f);
  }, []);
  return c;
}

export function Bong(props: GameProps<BongView>) {
  const playing = props.view.phase !== "setup";
  useEffect(() => {
    document.body.classList.add("bong-active");
    return () => {
      document.body.classList.remove("bong-active", "bong-play-active");
      leaveFullscreen();
    };
  }, []);
  useEffect(() => {
    document.body.classList.toggle("bong-play-active", playing);
  }, [playing]);
  const skinKey = props.view.players.map((p) => p.skin + p.team).join();
  useEffect(() => preload(props.view), [props.view.pitch, skinKey]);
  return playing ? <BongPlay {...props} /> : <BongSetup {...props} />;
}

function blocker(view: BongView, online: (id: string) => boolean): string | null {
  if (view.seats.some((s) => online(s.id) && !s.team)) return "Chờ mọi người chọn đội (hoặc Ngồi xem).";
  const n0 = view.seats.filter((s) => s.team === "do").length;
  const n1 = view.seats.filter((s) => s.team === "xanh").length;
  if (!n0 || !n1) return "Mỗi đội cần ít nhất 1 người.";
  if (n0 !== n1) return "Hai đội phải bằng người. Phòng lẻ người thì một người chọn Ngồi xem.";
  return null;
}

function BongSetup({ view, room, me }: GameProps<BongView>) {
  const isHost = room.host === me;
  const mine = view.seats.find((s) => s.id === me);
  const myTeam: TeamId = mine?.team === "xanh" ? "xanh" : "do";
  const why = blocker(view, (id) => view.seats.find((s) => s.id === id)?.online ?? false);
  const act = (a: object) => {
    if (isTouch()) void landscapeFullscreen();
    net.act(a);
  };
  const col = (team: TeamId | "xem") => {
    const list = view.seats.filter((s) => s.team === team);
    const full = team !== "xem" && list.length >= MAX_TEAM;
    return (
      <div key={team} className={`bong-team bong-team-${team} ${mine?.team === team ? "on" : ""}`}>
        <div className="bong-team-head">
          {team === "xem" ? <span className="bong-eye">?</span> : <img src={TEAM_ART[team].badge} alt="" />}
          <b>{team === "xem" ? "Ngồi xem" : TEAM_ART[team].name}</b>
          {team !== "xem" && (
            <small>
              {list.length}/{MAX_TEAM}
            </small>
          )}
        </div>
        <ul>
          {list.map((s) => (
            <li key={s.id} className={`${s.id === me ? "me" : ""} ${s.online ? "" : "off"}`}>
              {s.skin && team !== "xem" ? <img src={PLAYER_ART[s.skin][team].idle} alt="" /> : <span className="bong-dot" />}
              <span>{s.id === me ? `${s.name} (bạn)` : s.name}</span>
            </li>
          ))}
          {!list.length && <li className="muted empty">Chưa có ai</li>}
        </ul>
        {mine && mine.team !== team && (
          <button className="btn small" disabled={full} onClick={() => act({ k: "team", team })}>
            {team === "xem" ? "Ngồi xem" : full ? "Đủ người" : "Vào đội"}
          </button>
        )}
      </div>
    );
  };
  const undecided = view.seats.filter((s) => !s.team);
  return (
    <div className="bong-setup">
      <div className="bong-setup-head">
        <h2>Bóng đá mini</h2>
      </div>
      <p className="muted">Chọn đội và nhân vật. Hai đội phải bằng người: 1 đấu 1, 2 đấu 2 hoặc 3 đấu 3. Bấm Sút nhanh để chuyền, giữ để nạp lực sút mạnh.</p>
      <div className="bong-box">
        <h3>Chọn đội</h3>
        <div className="bong-teams">{(["do", "xanh", "xem"] as const).map(col)}</div>
        {undecided.length > 0 && <p className="muted small">Chưa chọn: {undecided.map((s) => s.name).join(", ")}</p>}
      </div>
      <div className="bong-box">
        <h3>Chọn nhân vật</h3>
        <div className="bong-skins">
          {SKIN_IDS.map((s: SkinId) => {
            const by = view.seats.find((p) => p.skin === s);
            const taken = !!by && by.id !== me;
            return (
              <button key={s} className={`bong-skin ${by?.id === me ? "on" : ""}`} disabled={!mine || taken} onClick={() => act({ k: "skin", skin: s })}>
                <img src={PLAYER_ART[s][myTeam].idle} alt="" />
                <b>{SKIN_ART[s].name}</b>
                <small>{by ? (by.id === me ? "Bạn" : by.name) : "Còn trống"}</small>
              </button>
            );
          })}
        </div>
      </div>
      <div className="bong-box">
        <h3>Sân và luật {!isHost && <small className="muted">(chủ phòng chọn)</small>}</h3>
        <div className="bong-pitches">
          {PITCH_IDS.map((p) => (
            <button key={p} className={`bong-pitch ${view.pitch === p ? "on" : ""}`} disabled={!isHost} onClick={() => act({ k: "pitch", pitch: p })}>
              <img src={PITCH_ART[p].bg} alt="" />
              <b>{PITCH_ART[p].name}</b>
            </button>
          ))}
        </div>
        <div className="bong-opts">
          <span>Thời gian</span>
          {MINUTE_OPTS.map((m) => (
            <button key={m} className={`bong-opt ${view.minutes === m ? "on" : ""}`} disabled={!isHost} onClick={() => act({ k: "minutes", minutes: m })}>
              {m} phút
            </button>
          ))}
        </div>
        <div className="bong-opts">
          <span>Giới hạn bàn</span>
          {GOAL_OPTS.map((g) => (
            <button key={g} className={`bong-opt ${view.goalLimit === g ? "on" : ""}`} disabled={!isHost} onClick={() => act({ k: "goals", goals: g })}>
              {g ? `${g} bàn` : "Không giới hạn"}
            </button>
          ))}
        </div>
      </div>
      <div className="bong-start">
        {isHost ? (
          <div className="bong-start-row">
            <button className="btn" onClick={() => act({ k: "shuffle" })}>
              Chia đội ngẫu nhiên
            </button>
            <button className="btn primary big" disabled={!!why} onClick={() => act({ k: "begin" })}>
              Bắt đầu
            </button>
          </div>
        ) : (
          <p className="muted">Chờ chủ phòng bắt đầu.</p>
        )}
        {why && <p className="muted">{why}</p>}
      </div>
    </div>
  );
}

interface Fx {
  kind: "ring" | "dust" | "confetti";
  x: number;
  y: number;
  at: number;
  life: number;
  vx?: number;
  vy?: number;
  /** Khung pháo giấy, góc xoay, tốc độ xoay. */
  f?: number;
  r?: number;
  vr?: number;
}

interface GoalShow {
  at: number;
  team: TeamId;
  by: string | null;
  assist: string | null;
  own: boolean;
  golden: boolean;
}

const fmtTime = (ms: number) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

function BongPlay({ view, room, me }: GameProps<BongView>) {
  const compact = useCompact();
  const touch = compact || isTouch();
  const meIdx = view.players.findIndex((p) => p.id === me);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const clockRef = useRef<HTMLSpanElement>(null);
  const knobRef = useRef<HTMLDivElement>(null);
  const baseRef = useRef<HTMLDivElement>(null);
  const sprintRef = useRef<HTMLButtonElement>(null);
  const kickRef = useRef<HTMLButtonElement>(null);
  const viewRef = useRef(view);
  viewRef.current = view;
  const compactRef = useRef(compact);
  compactRef.current = compact;
  const teams = view.players.map((p) => (p.team === "do" ? 0 : 1) as 0 | 1);
  const netRef = useRef<BongNet | null>(null);
  if (!netRef.current || netRef.current.meIdx !== meIdx || netRef.current.teams.join() !== teams.join()) {
    netRef.current = new BongNet(meIdx, teams, (a) => net.act(a));
    netRef.current.onSnap(view.snap, performance.now());
  }
  const fxRef = useRef<Fx[]>([]);
  const shakeRef = useRef(0);
  const bannerRef = useRef<{ text: string; at: number } | null>(null);
  const trailRef = useRef<{ x: number; y: number; at: number }[]>([]);
  const kcdRef = useRef<number[]>([]);
  const faceRef = useRef<number[]>([]);
  const [goal, setGoal] = useState<GoalShow | null>(null);
  const [showResult, setShowResult] = useState(false);
  const [rotateOff, setRotateOff] = useState(false);

  useEffect(() => {
    netRef.current?.onSnap(view.snap, performance.now());
  }, [view.snap]);
  useEffect(
    () =>
      net.onEvent((e: BongEvent) => {
        const n = netRef.current;
        if (!n || !e || typeof e !== "object") return;
        const now = performance.now();
        if (e.k === "snap") {
          // Người khác vừa sút: hồi sút bật lên.
          e.p.forEach((q, i) => {
            const prev = kcdRef.current[i] ?? 0;
            if (i !== n.meIdx && q[9] > prev + 40) fxRef.current.push({ kind: "ring", x: e.b[0], y: e.b[1], at: now + 110, life: 380 });
            kcdRef.current[i] = q[9];
          });
          n.onSnap(e, now);
        } else if (e.k === "goal") {
          setGoal({ at: now, team: e.team, by: e.by, assist: e.assist, own: e.own, golden: e.golden });
          shakeRef.current = now;
          for (let i = 0; i < 70; i++) {
            const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.4;
            const sp = 300 + Math.random() * 700;
            fxRef.current.push({ kind: "confetti", x: e.x, y: e.y, at: now, life: 1800 + Math.random() * 900, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, f: i % 4, r: Math.random() * 6, vr: (Math.random() - 0.5) * 12 });
          }
        } else if (e.k === "whistle") {
          if (e.why === "golden") bannerRef.current = { text: "Bàn thắng vàng!", at: now };
          else if (e.why === "start") bannerRef.current = { text: "Đá!", at: now };
        }
      }),
    [],
  );
  useEffect(() => {
    if (!goal) return;
    const h = setTimeout(() => setGoal(null), GOAL_MS - 200);
    return () => clearTimeout(h);
  }, [goal]);
  useEffect(() => {
    if (view.phase !== "over") return setShowResult(false);
    const h = setTimeout(() => setShowResult(true), goal ? 2200 : 900);
    return () => clearTimeout(h);
  }, [view.phase]);

  // Bàn phím: WASD/mũi tên chạy, Space sút (giữ để nạp lực), Shift chạy nhanh.
  useEffect(() => {
    if (meIdx < 0) return;
    const keys = new Set<string>();
    const typing = () => /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName ?? "");
    const update = () => {
      const n = netRef.current!;
      const dx = (keys.has("right") ? 1 : 0) - (keys.has("left") ? 1 : 0);
      const dy = (keys.has("down") ? 1 : 0) - (keys.has("up") ? 1 : 0);
      const l = Math.hypot(dx, dy) || 1;
      n.want.dx = dx / l;
      n.want.dy = dy / l;
      n.want.sprint = keys.has("sprint");
    };
    const name = (e: KeyboardEvent) =>
      ({ ArrowLeft: "left", KeyA: "left", ArrowRight: "right", KeyD: "right", ArrowUp: "up", KeyW: "up", ArrowDown: "down", KeyS: "down", ShiftLeft: "sprint", ShiftRight: "sprint" })[e.code];
    const down = (e: KeyboardEvent) => {
      if (typing()) return;
      const k = name(e);
      if (k) {
        e.preventDefault();
        keys.add(k);
        update();
      } else if ((e.code === "Space" || e.code === "KeyX" || e.code === "KeyK") && viewRef.current.phase !== "over") {
        e.preventDefault();
        if (document.activeElement instanceof HTMLButtonElement) document.activeElement.blur();
        if (!e.repeat) netRef.current!.pressKick(true);
      }
    };
    const up = (e: KeyboardEvent) => {
      const k = name(e);
      if (k) {
        keys.delete(k);
        update();
      } else if (e.code === "Space" || e.code === "KeyX" || e.code === "KeyK") netRef.current!.pressKick(false);
    };
    const blur = () => {
      keys.clear();
      update();
      netRef.current!.pressKick(false);
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
    };
  }, [meIdx]);

  // Joystick ảo.
  const stick = useRef<{ id: number; x: number; y: number } | null>(null);
  const setKnob = (dx: number, dy: number, show: boolean, ox?: number, oy?: number) => {
    const b = baseRef.current;
    const k = knobRef.current;
    if (!b || !k) return;
    if (ox !== undefined && oy !== undefined) {
      b.style.left = `${ox}px`;
      b.style.top = `${oy}px`;
    }
    b.classList.toggle("on", show);
    k.style.transform = `translate(${dx}px, ${dy}px)`;
  };
  const onStickDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (stick.current) return;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Con trỏ đã nhả trước khi kịp bắt.
    }
    const r = e.currentTarget.getBoundingClientRect();
    stick.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
    setKnob(0, 0, true, e.clientX - r.left, e.clientY - r.top);
  };
  const onStickMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const s = stick.current;
    if (!s || s.id !== e.pointerId) return;
    let dx = e.clientX - s.x;
    let dy = e.clientY - s.y;
    const l = Math.hypot(dx, dy);
    const R = 46;
    if (l > R) {
      dx = (dx / l) * R;
      dy = (dy / l) * R;
    }
    setKnob(dx, dy, true);
    const n = netRef.current!;
    if (l < 10) {
      n.want.dx = 0;
      n.want.dy = 0;
    } else {
      const a = Math.round((Math.atan2(dy, dx) / (Math.PI * 2)) * 32) * ((Math.PI * 2) / 32);
      n.want.dx = Math.round(Math.cos(a) * 1000) / 1000;
      n.want.dy = Math.round(Math.sin(a) * 1000) / 1000;
    }
  };
  const onStickUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (stick.current?.id !== e.pointerId) return;
    stick.current = null;
    setKnob(0, 0, false);
    netRef.current!.want.dx = 0;
    netRef.current!.want.dy = 0;
  };
  const hold = (on: (v: boolean) => void) => ({
    onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Con trỏ đã nhả trước khi kịp bắt.
      }
      on(true);
    },
    onPointerUp: () => on(false),
    onPointerCancel: () => on(false),
    onLostPointerCapture: () => on(false),
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
  });

  // Vòng vẽ.
  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    let lastDust = 0;
    let roll = 0;
    let lastKick = 0;
    let cam = { x: CX, y: CY };
    const draw = (now: number) => {
      raf = requestAnimationFrame(draw);
      const dt = Math.min(100, now - last);
      last = now;
      const cv = canvasRef.current;
      const n = netRef.current;
      if (!cv || !n) return;
      n.advance(now, dt);
      const v = viewRef.current;
      const snap = n.latest();
      if (!snap) return;
      const ctx = cv.getContext("2d")!;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const cw = cv.clientWidth;
      const ch = cv.clientHeight;
      if (cv.width !== Math.round(cw * dpr) || cv.height !== Math.round(ch * dpr)) {
        cv.width = Math.round(cw * dpr);
        cv.height = Math.round(ch * dpr);
      }
      const art = PITCH_ART[v.pitch];
      const my = n.myPose();
      const poses: (Pose | null)[] = v.players.map((_, i) => (i === n.meIdx && my ? my : n.pose(i, now)));
      const ball = n.ball(now);
      if (!ball) return;
      const bsp = Math.hypot(ball.vx, ball.vy);
      roll += (bsp * dt) / 1000 / BALL_R;

      // Sút của chính mình (đoán trước, thấy ngay).
      if (n.kicked && n.kicked.at > lastKick) {
        lastKick = n.kicked.at;
        fxRef.current.push({ kind: "ring", x: n.kicked.x, y: n.kicked.y, at: now, life: 380 });
      }
      // Vệt mờ khi bóng bay nhanh.
      if (bsp > 720) trailRef.current.push({ x: ball.x, y: ball.y, at: now });
      trailRef.current = trailRef.current.filter((t) => now - t.at < 160);

      // Camera.
      const fit = Math.min(cw / WORLD_W, ch / WORLD_H);
      let scale = fit;
      const zoomed = compactRef.current;
      let want = { x: CX, y: CY };
      if (zoomed) {
        scale = Math.max(fit, ch / 640);
        const hw = cw / scale / 2;
        const hh = ch / scale / 2;
        const meP = n.meIdx >= 0 ? poses[n.meIdx] : null;
        if (meP) {
          // Giữ cả mình và bóng trong khung: nhìn về phía bóng, nhưng mình không ra khỏi màn.
          want = { x: (meP.x + ball.x) / 2, y: (meP.y + ball.y) / 2 };
          want.x = Math.max(meP.x - hw + 70, Math.min(meP.x + hw - 70, want.x));
          want.y = Math.max(meP.y - hh + 90, Math.min(meP.y + hh - 60, want.y));
        } else want = { x: ball.x, y: ball.y };
        want.x = hw * 2 >= WORLD_W ? CX : Math.max(hw, Math.min(WORLD_W - hw, want.x));
        want.y = hh * 2 >= WORLD_H ? CY : Math.max(hh, Math.min(WORLD_H - hh, want.y));
        const k = 1 - Math.exp(-dt / 140);
        cam = { x: cam.x + (want.x - cam.x) * k, y: cam.y + (want.y - cam.y) * k };
      } else cam = want;
      let sx = 0;
      let sy = 0;
      const shake = now - shakeRef.current;
      if (shake < 450) {
        const m = (1 - shake / 450) * 10;
        sx = (Math.random() - 0.5) * m;
        sy = (Math.random() - 0.5) * m;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = v.pitch === "dem" ? "#14213d" : v.pitch === "cat" ? "#f2d49b" : "#2f6b3a";
      ctx.fillRect(0, 0, cw, ch);
      ctx.setTransform(dpr * scale, 0, 0, dpr * scale, dpr * (cw / 2 - cam.x * scale + sx), dpr * (ch / 2 - cam.y * scale + sy));

      // Sân và lưới sau.
      const bg = img(art.bg);
      if (bg) ctx.drawImage(bg, 0, 0, WORLD_W, WORLD_H);
      else drawPitchFallback(ctx);
      const goalLayer = (src: string) => {
        const g = img(src);
        const [gx, gy] = art.goalPos;
        const [gw, gh] = art.goalSize;
        if (!g) {
          ctx.strokeStyle = "#fff";
          ctx.lineWidth = 4;
          ctx.strokeRect(FX0 - GOAL_DEPTH, GOAL_Y0, GOAL_DEPTH, GOAL_Y1 - GOAL_Y0);
          ctx.strokeRect(FX1, GOAL_Y0, GOAL_DEPTH, GOAL_Y1 - GOAL_Y0);
          return;
        }
        ctx.drawImage(g, gx, gy, gw, gh);
        ctx.save();
        ctx.translate(WORLD_W, 0);
        ctx.scale(-1, 1);
        ctx.drawImage(g, gx, gy, gw, gh);
        ctx.restore();
      };
      goalLayer(art.goalBack);

      // Bụi sau chân khi chạy nhanh.
      if (now - lastDust > 60) {
        lastDust = now;
        poses.forEach((p) => {
          if (p && p.flags & F_SPRINT && Math.hypot(p.vx, p.vy) > 150) fxRef.current.push({ kind: "dust", x: p.x - Math.sign(p.vx) * 14, y: p.y + 10, at: now, life: 420, vx: -p.vx * 0.15, vy: -18 });
        });
      }

      // Vòng sút và hiệu ứng nằm trên mặt sân.
      fxRef.current = fxRef.current.filter((f) => now - f.at < f.life);
      for (const f of fxRef.current) {
        const t = (now - f.at) / f.life;
        if (t < 0) continue;
        if (f.kind === "ring") {
          const im = img(FX.kickRing);
          const s = 50 + t * 110;
          ctx.globalAlpha = 1 - t;
          if (im) ctx.drawImage(im, f.x - s / 2, f.y - s / 2, s, s);
          ctx.globalAlpha = 1;
        } else if (f.kind === "dust") {
          const im = img(FX.dust);
          const s = 16 + t * 22;
          const k = f.life / 1000;
          ctx.globalAlpha = 0.8 * (1 - t);
          if (im) ctx.drawImage(im, f.x + (f.vx ?? 0) * t * k - s / 2, f.y + (f.vy ?? 0) * t * k - s / 2, s, s);
          ctx.globalAlpha = 1;
        }
      }

      // Cầu thủ và bóng theo thứ tự y.
      type Item = { y: number; draw: () => void };
      const items: Item[] = [];
      v.players.forEach((pl, i) => {
        const p = poses[i];
        if (!p) return;
        const team = pl.team;
        const pa = PLAYER_ART[pl.skin][team];
        const sp = Math.hypot(p.vx, p.vy);
        const moving = sp > 30;
        if (Math.abs(p.vx) > 25) faceRef.current[i] = p.vx < 0 ? -1 : 1;
        const face = faceRef.current[i] ?? (team === "do" ? 1 : -1);
        const online = !!(p.flags & F_ONLINE);
        const isMe = i === n.meIdx;
        items.push({
          y: p.y + 14,
          draw: () => {
            const bob = moving ? Math.abs(Math.sin(now / (p.flags & F_SPRINT ? 55 : 75))) * 6 : Math.sin(now / 300 + i) * 1;
            // Bóng đổ và vòng đội dưới chân.
            ctx.fillStyle = "rgba(0,0,0,.22)";
            ctx.beginPath();
            ctx.ellipse(p.x, p.y + 12, 25 - bob, 9, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = TEAM_ART[team].color;
            ctx.lineWidth = isMe ? 4 : 2.5;
            ctx.beginPath();
            ctx.ellipse(p.x, p.y + 12, 27, 10, 0, 0, Math.PI * 2);
            ctx.stroke();
            // Vòng nạp lực.
            if (p.ch >= 0) {
              const f = Math.min(1, p.ch / CHARGE_MAX);
              ctx.strokeStyle = f >= 1 ? "#ff5a4e" : "#ffd43b";
              ctx.lineWidth = 6;
              ctx.beginPath();
              ctx.ellipse(p.x, p.y + 12, 34, 13, 0, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.max(0.04, f));
              ctx.stroke();
            }
            const frame = p.kick > 0 ? pa.kick : moving ? pa.run[Math.floor(now / (p.flags & F_SPRINT ? 90 : 130)) % 2] : pa.idle;
            const im = img(frame) ?? img(pa.idle);
            ctx.save();
            ctx.translate(p.x, p.y + 14 - bob);
            if (face < 0) ctx.scale(-1, 1);
            if (!online) ctx.globalAlpha = 0.5;
            if (im) ctx.drawImage(im, -50, -92, 100, 100);
            else {
              ctx.fillStyle = TEAM_ART[team].color;
              ctx.beginPath();
              ctx.arc(0, -40, 28, 0, Math.PI * 2);
              ctx.fill();
            }
            ctx.restore();
            // Thanh thể lực.
            if (p.st < 0.995) {
              ctx.fillStyle = "rgba(31,26,46,.6)";
              ctx.fillRect(p.x - 20, p.y + 26, 40, 6);
              ctx.fillStyle = p.st > 0.2 ? "#69db7c" : "#ff6b6b";
              ctx.fillRect(p.x - 19, p.y + 27, 38 * p.st, 4);
            }
            // Tên; mũi tên trên đầu chính mình.
            ctx.font = `700 ${isMe ? 15 : 13}px 'Be Vietnam Pro', system-ui, sans-serif`;
            ctx.textAlign = "center";
            const t = online ? pl.name : `${pl.name} (mất mạng)`;
            const w = ctx.measureText(t).width + 12;
            const ty = p.y - 104 - bob;
            ctx.fillStyle = isMe ? "#ffc93c" : "rgba(255,250,240,.9)";
            ctx.strokeStyle = TEAM_ART[team].color;
            ctx.lineWidth = 2.5;
            ctx.beginPath();
            ctx.roundRect(p.x - w / 2, ty - 15, w, 20, 8);
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = "#1f1a2e";
            ctx.fillText(t, p.x, ty);
            if (isMe) {
              const ay = ty - 22 + Math.sin(now / 180) * 3;
              ctx.fillStyle = "#ffc93c";
              ctx.strokeStyle = "#1f1a2e";
              ctx.lineWidth = 2.5;
              ctx.beginPath();
              ctx.moveTo(p.x - 9, ay - 9);
              ctx.lineTo(p.x + 9, ay - 9);
              ctx.lineTo(p.x, ay + 2);
              ctx.closePath();
              ctx.fill();
              ctx.stroke();
            }
          },
        });
      });
      items.push({
        y: ball.y + BALL_R,
        draw: () => {
          const tr = trailRef.current;
          tr.forEach((q, k) => {
            ctx.fillStyle = `rgba(255,255,255,${(0.35 * (k + 1)) / tr.length})`;
            ctx.beginPath();
            ctx.arc(q.x, q.y, BALL_R * (0.5 + (0.5 * (k + 1)) / tr.length), 0, Math.PI * 2);
            ctx.fill();
          });
          const sh = img(BALL.shadow);
          if (sh) ctx.drawImage(sh, ball.x - 18, ball.y - 18 - 3, 36, 36);
          const frames = BALL.spin;
          const im = img(frames[Math.floor(roll / (Math.PI / 2)) % frames.length]) ?? img(BALL.ball);
          ctx.save();
          ctx.translate(ball.x, ball.y);
          if (bsp > 5) ctx.rotate(Math.atan2(ball.vy, ball.vx));
          if (im) ctx.drawImage(im, -18, -18, 36, 36);
          else {
            ctx.fillStyle = "#fff";
            ctx.strokeStyle = "#1f1a2e";
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(0, 0, BALL_R, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
          }
          ctx.restore();
        },
      });
      items.sort((a, b) => a.y - b.y);
      for (const it of items) it.draw();
      goalLayer(art.goalFront);

      // Pháo giấy (trên cùng).
      for (const f of fxRef.current) {
        if (f.kind !== "confetti") continue;
        const t = (now - f.at) / 1000;
        const im = img(FX.confetti[f.f ?? 0]);
        const x = f.x + (f.vx ?? 0) * t * 0.6;
        const y = f.y + (f.vy ?? 0) * t * 0.6 + 380 * t * t;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate((f.r ?? 0) + (f.vr ?? 0) * t);
        ctx.globalAlpha = Math.max(0, 1 - (now - f.at) / f.life);
        if (im) ctx.drawImage(im, -20, -20, 40, 40);
        ctx.restore();
      }

      // Lớp màn hình: minimap, đếm ngược, chữ to.
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (zoomed) drawMinimap(ctx, cw, v, poses, ball, n.meIdx, { cx: cam.x, cy: cam.y, w: cw / scale, h: ch / scale });
      const since = now - n.latestAt();
      if (snap.ph === "count") bigText(ctx, cw, ch, String(Math.max(1, Math.ceil((snap.c - since) / 1000))), 1);
      else if (snap.ph === "goal") {
        const g = img(FX.goal);
        const age = GOAL_MS - (snap.c - since);
        const pop = Math.min(1, age / 220);
        const s = (0.6 + 0.4 * pop + Math.sin(now / 140) * 0.03) * Math.min(cw * 0.7, ch * 1.2) / 640;
        if (g) ctx.drawImage(g, cw / 2 - 320 * s, ch * 0.36 - 100 * s, 640 * s, 200 * s);
        else bigText(ctx, cw, ch, "VÀOOO!", 1);
      }
      const bn = bannerRef.current;
      if (bn && now - bn.at < 1400 && snap.ph === "play") bigText(ctx, cw, ch, bn.text, 0.75);

      // Đồng hồ trên HUD.
      if (clockRef.current) {
        const left = snap.ph === "play" && !snap.gg ? snap.tl - since : snap.tl;
        clockRef.current.textContent = snap.gg ? "Bàn vàng" : fmtTime(left);
        clockRef.current.classList.toggle("low", !snap.gg && left < 15_000 && snap.ph === "play");
      }
      if (n.meIdx >= 0 && my) {
        sprintRef.current?.style.setProperty("--st", String(my.st));
        kickRef.current?.style.setProperty("--ch", String(my.ch >= 0 ? Math.min(1, my.ch / CHARGE_MAX) : 0));
      }
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, []);

  const n = netRef.current!;
  const score = view.score;
  const live = view.phase !== "over";
  const pname = (id: string | null) => (id ? (view.players.find((p) => p.id === id)?.name ?? nameOf(room, id)) : "");
  return (
    <div className="bong-play">
      {!rotateOff && live && (
        <div className="bong-rotate" role="dialog" aria-label="Xoay ngang điện thoại">
          <svg width="64" height="64" viewBox="0 0 64 64" fill="none" stroke="currentColor" strokeWidth="3.5">
            <rect x="18" y="10" width="28" height="44" rx="6" />
            <path d="M48 22a16 16 0 0 1 6 16" strokeLinecap="round" />
            <path d="M54 32v6h-6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <h2>Xoay ngang điện thoại để chơi</h2>
          <p>Bóng đá mini chơi trên màn hình ngang để thấy rộng sân.</p>
          <button className="btn primary" onClick={() => void landscapeFullscreen()}>
            Mở toàn màn hình ngang
          </button>
          <button className="btn ghost" onClick={() => setRotateOff(true)}>
            Xem màn dọc
          </button>
        </div>
      )}
      <div className="bong-hud">
        <div className="bong-score">
          <span className="bong-side do">
            <img src={TEAM_ART.do.badge} alt="" />
            <span className="tn">Đỏ</span>
            <b>{score[0]}</b>
          </span>
          <span className="bong-clock" ref={clockRef}>
            –
          </span>
          <span className="bong-side xanh">
            <b>{score[1]}</b>
            <span className="tn">Xanh</span>
            <img src={TEAM_ART.xanh.badge} alt="" />
          </span>
        </div>
      </div>
      <div className="bong-stage">
        <canvas ref={canvasRef} className="bong-canvas" />
        {goal && (
          <div className={`bong-goal ${goal.team}`}>
            <b>{goal.own ? `${pname(goal.by)} phản lưới` : pname(goal.by) || "Bàn thắng"}</b>
            {!goal.own && goal.assist && <span>Kiến tạo: {pname(goal.assist)}</span>}
            <span>
              {TEAM_ART[goal.team].name} {goal.golden ? "thắng bằng bàn thắng vàng!" : "ghi bàn"}
            </span>
          </div>
        )}
        {touch && meIdx >= 0 && live && (
          <>
            <div className="bong-stick-zone" onPointerDown={onStickDown} onPointerMove={onStickMove} onPointerUp={onStickUp} onPointerCancel={onStickUp}>
              <div className="bong-stick" ref={baseRef}>
                <div className="bong-knob" ref={knobRef} />
              </div>
              <span className="bong-stick-hint">Kéo để chạy</span>
            </div>
            <button ref={sprintRef} className="bong-btn bong-sprint" {...hold((on) => (n.want.sprint = on))}>
              Chạy
            </button>
            <button ref={kickRef} className="bong-btn bong-kick" {...hold((on) => n.pressKick(on))}>
              Sút
            </button>
          </>
        )}
        {touch && (
          <button className="bong-fs" title="Toàn màn hình ngang" onClick={() => void landscapeFullscreen()}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
              <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />
            </svg>
          </button>
        )}
        {meIdx < 0 && live && <div className="bong-note">Bạn đang ngồi xem trận này.</div>}
        {showResult && view.result && (
          <div className="bong-result">
            <div className="bong-final">
              <h2>
                {view.winner ? `${TEAM_ART[view.winner].name} thắng!` : "Hết trận"} <span>{score[0]}–{score[1]}</span>
              </h2>
              <table>
                <thead>
                  <tr>
                    <th>Cầu thủ</th>
                    <th title="Bàn thắng">Bàn</th>
                    <th title="Kiến tạo">KT</th>
                    <th title="Sút trúng đích">Sút</th>
                  </tr>
                </thead>
                <tbody>
                  {[...view.players]
                    .sort((a, b) => (a.team === view.winner ? 0 : 1) - (b.team === view.winner ? 0 : 1))
                    .map((p) => (
                      <tr key={p.id} className={`${p.team} ${p.id === me ? "me" : ""}`}>
                        <td>
                          <img src={PLAYER_ART[p.skin][p.team].idle} alt="" />
                          {p.name}
                          {p.own > 0 && <small> ({p.own} phản lưới)</small>}
                        </td>
                        <td>{p.goals}</td>
                        <td>{p.assists}</td>
                        <td>{p.shots}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
            <Result result={view.result} room={room} me={me} />
          </div>
        )}
      </div>
      {!touch && meIdx >= 0 && <p className="muted center bong-help">WASD / mũi tên để chạy · Space: bấm nhanh để chuyền, giữ để sút mạnh · Shift: chạy nhanh.</p>}
    </div>
  );
}

function drawPitchFallback(ctx: CanvasRenderingContext2D) {
  ctx.fillStyle = "#3f8f4a";
  ctx.fillRect(0, 0, WORLD_W, WORLD_H);
  ctx.strokeStyle = "rgba(255,255,255,.9)";
  ctx.lineWidth = 4;
  ctx.strokeRect(FX0, FY0, FX1 - FX0, FY1 - FY0);
  ctx.beginPath();
  ctx.moveTo(CX, FY0);
  ctx.lineTo(CX, FY1);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(CX, CY, CENTER_R, 0, Math.PI * 2);
  ctx.stroke();
}

function drawMinimap(
  ctx: CanvasRenderingContext2D,
  cw: number,
  v: BongView,
  poses: (Pose | null)[],
  ball: { x: number; y: number },
  meIdx: number,
  cam: { cx: number; cy: number; w: number; h: number },
) {
  const W = 140;
  const s = W / (FX1 - FX0 + 2 * GOAL_DEPTH);
  const H = (FY1 - FY0) * s;
  const x0 = cw - W - 8;
  const y0 = 8;
  const X = (x: number) => x0 + (x - FX0 + GOAL_DEPTH) * s;
  const Y = (y: number) => y0 + (y - FY0) * s;
  ctx.save();
  ctx.fillStyle = v.pitch === "cat" ? "rgba(214,170,98,.9)" : v.pitch === "dem" ? "rgba(32,72,52,.9)" : "rgba(54,128,64,.9)";
  ctx.strokeStyle = "rgba(255,255,255,.85)";
  ctx.lineWidth = 1.5;
  ctx.fillRect(X(FX0), y0, (FX1 - FX0) * s, H);
  ctx.strokeRect(X(FX0), y0, (FX1 - FX0) * s, H);
  ctx.beginPath();
  ctx.moveTo(X(CX), y0);
  ctx.lineTo(X(CX), y0 + H);
  ctx.stroke();
  ctx.strokeRect(X(FX0 - GOAL_DEPTH), Y(GOAL_Y0), GOAL_DEPTH * s, (GOAL_Y1 - GOAL_Y0) * s);
  ctx.strokeRect(X(FX1), Y(GOAL_Y0), GOAL_DEPTH * s, (GOAL_Y1 - GOAL_Y0) * s);
  ctx.strokeStyle = "rgba(255,255,255,.6)";
  ctx.strokeRect(X(cam.cx - cam.w / 2), Y(cam.cy - cam.h / 2), cam.w * s, cam.h * s);
  v.players.forEach((p, i) => {
    const q = poses[i];
    if (!q) return;
    ctx.fillStyle = TEAM_ART[p.team].color;
    ctx.strokeStyle = i === meIdx ? "#ffc93c" : "#1f1a2e";
    ctx.lineWidth = i === meIdx ? 2.5 : 1.5;
    ctx.beginPath();
    ctx.arc(X(q.x), Y(q.y), 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  });
  ctx.fillStyle = "#fff";
  ctx.strokeStyle = "#1f1a2e";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(X(ball.x), Y(ball.y), 3, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function bigText(ctx: CanvasRenderingContext2D, cw: number, ch: number, t: string, scale: number) {
  ctx.save();
  ctx.font = `800 ${Math.round(Math.min(cw, ch * 1.6) * 0.12 * scale)}px 'Be Vietnam Pro', system-ui, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineWidth = 8;
  ctx.strokeStyle = "#1f1a2e";
  ctx.fillStyle = "#ffc93c";
  ctx.strokeText(t, cw / 2, ch / 2);
  ctx.fillText(t, cw / 2, ch / 2);
  ctx.restore();
}
