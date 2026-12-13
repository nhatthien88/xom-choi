import { useEffect, useMemo, useRef, useState } from "react";
import type { RoundInfo, VodaiEvent, VodaiSnap, VodaiView } from "../../../server/games/vodai.ts";
import {
  B_BLOCK,
  B_DASH,
  B_DOWN,
  B_H,
  B_L,
  B_LEFT,
  B_RIGHT,
  B_S1,
  B_S2,
  B_ULT,
  B_UP,
  CHAR_IDS,
  CHARS,
  type CharId,
  type Fighter,
  MAX_HP,
  MAX_MP,
  moveOf,
  type Proj,
  type SimEvent,
  type StageId,
  WALL_L,
  WALL_R,
  type World,
} from "../../../server/games/vodai-sim.ts";
import { type GameProps, nameOf, Result } from "../common.tsx";
import { net } from "../net.ts";
import { renderDpr } from "./sprite.ts";
import { ART_SCALE, drawRig, guardPose, loadArt, LOOK, type Pose, POSE_KEYS, solve, strideOf, targetPose, trailSource } from "./vodai-rig.ts";
import { VodaiNet } from "./vodai-net.ts";
import "./vodai.css";

export function VodaiIcon() {
  return (
    <>
      <path d="M6 26L22 6M22 6l4-1-1 4M8 21l3 3" />
      <path d="M26 26L10 6M10 6L6 5l1 4M24 21l-3 3" />
    </>
  );
}

const KEYS: Record<string, number> = {
  KeyA: B_LEFT,
  ArrowLeft: B_LEFT,
  KeyD: B_RIGHT,
  ArrowRight: B_RIGHT,
  KeyW: B_UP,
  ArrowUp: B_UP,
  Space: B_UP,
  KeyS: B_DOWN,
  ArrowDown: B_DOWN,
  KeyJ: B_L,
  KeyK: B_H,
  KeyL: B_BLOCK,
  ShiftLeft: B_DASH,
  ShiftRight: B_DASH,
  KeyU: B_S1,
  KeyI: B_S2,
  KeyO: B_ULT,
};

const STAGE_NAME: Record<StageId, string> = { den: "Đền cổ đêm trăng", truc: "Rừng trúc", mai: "Mái ngói hoàng hôn" };
const SKILL_KEYS = ["U", "I", "O"];

/** Màu của võ sĩ i (hai người cùng nhân vật thì người thứ hai dùng màu phụ). */
function colorOf(w: { f: [Fighter, Fighter] } | null, i: number, c: CharId) {
  if (i === 1 && w && w.f[0].c === w.f[1].c) return LOOK[c].alt;
  return LOOK[c].color;
}

function typing(e: KeyboardEvent) {
  const t = e.target as HTMLElement | null;
  return !!t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable);
}

// ---------- Hiệu ứng ----------

interface Fx {
  k: "spark" | "ring" | "burst" | "dust" | "text" | "smoke" | "slash" | "shock" | "petal";
  x: number;
  y: number;
  t0: number;
  life: number;
  c: string;
  s: number;
  a?: number;
  vx?: number;
  vy?: number;
  txt?: string;
  f?: number;
}

interface Ghost {
  cv: HTMLCanvasElement;
  x: number;
  y: number;
  f: number;
  t0: number;
  w: number;
  h: number;
  ox: number;
  oy: number;
}

interface TrailPt {
  a: [number, number];
  b: [number, number];
  t: number;
}

interface FState {
  key: string;
  from: Pose;
  at: number;
  ms: number;
  last: Pose;
  walk: number;
  lastX: number;
  cloth: number;
  hpLag: number;
  trail: TrailPt[];
  ghostAt: number;
  flash: number;
  oc: HTMLCanvasElement;
}

interface Banner {
  txt: string;
  sub?: string;
  t0: number;
  life: number;
  c: string;
  big?: boolean;
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);

function newFState(): FState {
  return {
    key: "",
    from: guardPose("kiem"),
    at: 0,
    ms: 1,
    last: guardPose("kiem"),
    walk: 0,
    lastX: 0,
    cloth: 0,
    hpLag: MAX_HP,
    trail: [],
    ghostAt: 0,
    flash: 0,
    oc: document.createElement("canvas"),
  };
}

// ---------- Sàn đấu ----------

interface StageCache {
  key: string;
  far: HTMLCanvasElement;
}

function hash(n: number) {
  const s = Math.sin(n * 127.1) * 43758.5453;
  return s - Math.floor(s);
}

function drawFar(stage: StageId, W: number, H: number): HTMLCanvasElement {
  const cv = document.createElement("canvas");
  cv.width = W;
  cv.height = H;
  const g = cv.getContext("2d")!;
  const sky = g.createLinearGradient(0, 0, 0, H);
  if (stage === "den") {
    sky.addColorStop(0, "#05060f");
    sky.addColorStop(0.55, "#141a33");
    sky.addColorStop(1, "#2a2140");
  } else if (stage === "truc") {
    sky.addColorStop(0, "#081410");
    sky.addColorStop(0.6, "#173427");
    sky.addColorStop(1, "#2f4a35");
  } else {
    sky.addColorStop(0, "#1b0f2a");
    sky.addColorStop(0.45, "#6b2a3d");
    sky.addColorStop(0.8, "#e0784a");
    sky.addColorStop(1, "#f6b26b");
  }
  g.fillStyle = sky;
  g.fillRect(0, 0, W, H);
  // Trăng / mặt trời.
  const mx = stage === "mai" ? W * 0.5 : W * 0.72;
  const my = stage === "mai" ? H * 0.62 : H * 0.2;
  const mr = stage === "mai" ? H * 0.16 : H * 0.075;
  const halo = g.createRadialGradient(mx, my, mr * 0.5, mx, my, mr * 4);
  halo.addColorStop(0, stage === "mai" ? "rgba(255,210,150,.55)" : stage === "truc" ? "rgba(190,255,210,.25)" : "rgba(200,210,255,.35)");
  halo.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = halo;
  g.fillRect(0, 0, W, H);
  g.fillStyle = stage === "mai" ? "#ffd9a0" : stage === "truc" ? "#d8f5dc" : "#e8ecff";
  g.beginPath();
  g.arc(mx, my, mr, 0, Math.PI * 2);
  g.fill();
  if (stage === "den") {
    for (let i = 0; i < 90; i++) {
      g.fillStyle = `rgba(255,255,255,${0.2 + hash(i) * 0.6})`;
      g.fillRect(hash(i + 1) * W, hash(i + 2) * H * 0.55, 1.5, 1.5);
    }
  }
  // Núi xa.
  const ranges = stage === "mai" ? ["#5a2a45", "#3b1a33"] : stage === "truc" ? ["#1f3b2e", "#142a21"] : ["#1d2340", "#121630"];
  ranges.forEach((col, r) => {
    g.fillStyle = col;
    g.beginPath();
    g.moveTo(0, H);
    const base = H * (0.62 + r * 0.08);
    for (let x = 0; x <= W; x += W / 40) {
      const h = Math.sin(x / W * 7 + r * 2) * 0.06 + Math.sin(x / W * 17 + r) * 0.025 + hash(Math.floor(x) + r * 99) * 0.01;
      g.lineTo(x, base - h * H - H * 0.04);
    }
    g.lineTo(W, H);
    g.fill();
  });
  return cv;
}

/** Lớp giữa (cuộn chậm theo camera) và sàn. */
function drawMid(g: CanvasRenderingContext2D, stage: StageId, camX: number, S: number, W: number, H: number, gy: number, now: number) {
  const par = 0.55;
  const sx = (x: number) => W / 2 + (x - camX) * S * par;
  if (stage === "den") {
    // Cổng đền và cột đèn lồng.
    g.fillStyle = "#0b0c16";
    for (const x of [300, 1300]) {
      const X = sx(x);
      const w = 60 * S;
      const top = gy - 330 * S;
      g.fillRect(X - 150 * S, top, 26 * S, gy - top);
      g.fillRect(X + 124 * S, top, 26 * S, gy - top);
      g.fillRect(X - 200 * S, top - 10 * S, 400 * S, 24 * S);
      g.beginPath();
      g.moveTo(X - 230 * S, top - 14 * S);
      g.quadraticCurveTo(X, top - 50 * S, X + 230 * S, top - 14 * S);
      g.lineTo(X + 220 * S, top - 30 * S);
      g.quadraticCurveTo(X, top - 70 * S, X - 220 * S, top - 30 * S);
      g.fill();
      g.fillRect(X - 170 * S, top + 50 * S, 340 * S, 14 * S);
      void w;
    }
    for (let i = 0; i < 6; i++) {
      const X = sx(150 + i * 260);
      const sw = Math.sin(now / 900 + i) * 4 * S;
      const Y = gy - 250 * S;
      g.strokeStyle = "#0b0c16";
      g.lineWidth = 2 * S;
      g.beginPath();
      g.moveTo(X, Y - 60 * S);
      g.lineTo(X + sw, Y);
      g.stroke();
      const gl = g.createRadialGradient(X + sw, Y + 16 * S, 2, X + sw, Y + 16 * S, 70 * S);
      gl.addColorStop(0, "rgba(255,90,60,.45)");
      gl.addColorStop(1, "rgba(255,90,60,0)");
      g.fillStyle = gl;
      g.fillRect(X + sw - 70 * S, Y - 54 * S, 140 * S, 140 * S);
      g.fillStyle = "#ff5a3c";
      g.beginPath();
      g.ellipse(X + sw, Y + 16 * S, 13 * S, 18 * S, 0, 0, Math.PI * 2);
      g.fill();
    }
  } else if (stage === "truc") {
    for (let i = 0; i < 46; i++) {
      const X = sx(-200 + i * 45 + hash(i) * 30);
      const w = (6 + hash(i + 7) * 7) * S;
      const sway = Math.sin(now / 1400 + i) * 6 * S;
      g.strokeStyle = i % 3 ? "#0f2219" : "#16301f";
      g.lineWidth = w;
      g.beginPath();
      g.moveTo(X, gy);
      g.quadraticCurveTo(X, gy - 300 * S, X + sway, gy - 700 * S);
      g.stroke();
      g.strokeStyle = "rgba(0,0,0,.35)";
      g.lineWidth = 1.5 * S;
      for (let k = 1; k < 7; k++) {
        const yy = gy - k * 90 * S - hash(i * 3 + k) * 20 * S;
        g.beginPath();
        g.moveTo(X - w / 2 + sway * (k / 8), yy);
        g.lineTo(X + w / 2 + sway * (k / 8), yy);
        g.stroke();
      }
    }
    const mist = g.createLinearGradient(0, gy - 160 * S, 0, gy);
    mist.addColorStop(0, "rgba(160,220,180,0)");
    mist.addColorStop(1, "rgba(160,220,180,.18)");
    g.fillStyle = mist;
    g.fillRect(0, gy - 160 * S, W, 160 * S);
  } else {
    // Mái ngói và cành mai.
    g.fillStyle = "#24101c";
    for (const [x, w, h] of [
      [120, 360, 160],
      [700, 300, 120],
      [1250, 420, 190],
    ] as const) {
      const X = sx(x);
      g.beginPath();
      g.moveTo(X - (w / 2) * S, gy - (h - 40) * S);
      g.quadraticCurveTo(X, gy - (h + 20) * S, X + (w / 2) * S, gy - (h - 40) * S);
      g.lineTo(X + (w / 2 - 30) * S, gy - (h - 60) * S);
      g.lineTo(X + (w / 2 - 30) * S, gy);
      g.lineTo(X - (w / 2 - 30) * S, gy);
      g.lineTo(X - (w / 2 - 30) * S, gy - (h - 60) * S);
      g.fill();
    }
    g.strokeStyle = "#1a0b14";
    g.lineWidth = 7 * S;
    const bx = sx(1500);
    g.beginPath();
    g.moveTo(bx + 200 * S, gy - 520 * S);
    g.quadraticCurveTo(bx, gy - 470 * S, bx - 260 * S, gy - 520 * S);
    g.stroke();
    g.fillStyle = "#ff9fc0";
    for (let i = 0; i < 14; i++) {
      g.beginPath();
      g.arc(bx + 180 * S - i * 32 * S, gy - 505 * S - Math.sin(i) * 14 * S, (4 + hash(i) * 3) * S, 0, Math.PI * 2);
      g.fill();
    }
  }
  // Sàn.
  const floor = g.createLinearGradient(0, gy, 0, H);
  const fc = stage === "den" ? ["#2b2733", "#0d0c12"] : stage === "truc" ? ["#2c3226", "#0e110b"] : ["#4a2a2a", "#140a0c"];
  floor.addColorStop(0, fc[0]);
  floor.addColorStop(1, fc[1]);
  g.fillStyle = floor;
  g.fillRect(0, gy, W, H - gy);
  g.strokeStyle = "rgba(255,255,255,.07)";
  g.lineWidth = 1;
  for (let x = Math.floor((camX - 900) / 120) * 120; x < camX + 900; x += 120) {
    const X0 = W / 2 + (x - camX) * S;
    const X1 = W / 2 + (x - camX) * S * 1.6;
    g.beginPath();
    g.moveTo(X0, gy);
    g.lineTo(X1, H);
    g.stroke();
  }
  for (const yy of [0.25, 0.55]) {
    g.beginPath();
    g.moveTo(0, gy + (H - gy) * yy);
    g.lineTo(W, gy + (H - gy) * yy);
    g.stroke();
  }
  g.fillStyle = "rgba(255,255,255,.12)";
  g.fillRect(0, gy, W, 2);
  // Tường biên.
  for (const x of [WALL_L - 30, WALL_R + 30]) {
    const X = W / 2 + (x - camX) * S;
    if (X < -50 || X > W + 50) continue;
    const gr = g.createLinearGradient(X - 30 * S, 0, X + 30 * S, 0);
    gr.addColorStop(0, "rgba(0,0,0,0)");
    gr.addColorStop(0.5, "rgba(0,0,0,.55)");
    gr.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = gr;
    g.fillRect(X - 30 * S, 0, 60 * S, H);
  }
}

// ---------- Bảng chọn nhân vật ----------

function Portrait({ c, color, pose }: { c: CharId; color: string; pose?: "win" }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current!;
    let n = 0;
    const draw = () => {
      const dpr = renderDpr();
      const W = cv.clientWidth * dpr;
      const H = cv.clientHeight * dpr;
      if (!W || !H) return;
      cv.width = W;
      cv.height = H;
      const g = cv.getContext("2d")!;
      g.clearRect(0, 0, W, H);
      const k = H / 380;
      const f = { ...fakeFighter(c), s: pose === "win" ? "win" : "idle", t: 60 } as Fighter;
      const p = targetPose(f, 60, 0, 0);
      const rig = solve(c, p, 0, true, false);
      g.save();
      g.translate(W * 0.46, H * 0.95);
      g.scale(k, k);
      g.shadowColor = color;
      g.shadowBlur = 14 * dpr;
      drawRig(g, c, rig, color);
      g.restore();
    };
    draw();
    const id = window.setInterval(() => {
      draw();
      if (++n > 8) window.clearInterval(id);
    }, 400);
    return () => window.clearInterval(id);
  }, [c, color, pose]);
  return <canvas ref={ref} className="vd-portrait" />;
}

function fakeFighter(c: CharId): Fighter {
  return { c, x: 0, y: 0, vx: 0, vy: 0, f: 1, hp: MAX_HP, mp: 0, s: "idle", t: 0, mv: "", hn: 0, hl: 0, con: 0, hs: 0, kd: 0, cr: 0, cmb: 0, jug: 0, cdmg: 0, cd: [0, 0], buf: 0, bt: 0, air: 0, dc: 0, dd: 0, inv: 0, bk: 0, pc: 0, arm: 0, dealt: 0 };
}

function PickScreen({ view, room, me, snapAt }: { view: VodaiView; room: GameProps<VodaiView>["room"]; me: string; snapAt: number }) {
  const idx = view.fighters.indexOf(me);
  const mine = idx >= 0 ? view.picks[idx] : null;
  const locked = idx >= 0 && view.locked[idx];
  const [, tick] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => tick((n) => n + 1), 250);
    return () => window.clearInterval(id);
  }, []);
  useEffect(() => {
    if (idx < 0) return;
    const onKey = (e: KeyboardEvent) => {
      if (typing(e) || locked) return;
      const cur = Math.max(0, CHAR_IDS.indexOf(mine ?? "kiem"));
      if (e.code === "KeyA" || e.code === "ArrowLeft") net.send({ t: "act", a: { k: "pick", c: CHAR_IDS[(cur + 3) % 4] } });
      else if (e.code === "KeyD" || e.code === "ArrowRight") net.send({ t: "act", a: { k: "pick", c: CHAR_IDS[(cur + 1) % 4] } });
      else if (e.code === "KeyJ" || e.code === "Enter") net.send({ t: "act", a: { k: "pick", c: mine ?? "kiem", lock: true } });
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [idx, mine, locked]);
  const left = Math.max(0, Math.ceil((view.snap.c - (performance.now() - snapAt)) / 1000));
  const show = (c: CharId | null, i: number) => {
    const isMe = view.fighters[i] === me;
    if (!c) return <div className="vd-slot-empty">?</div>;
    if (!isMe && !view.locked[i]) return <div className="vd-slot-empty">…</div>;
    return <Portrait c={c} color={colorOf(null, 0, c)} pose={view.locked[i] ? "win" : undefined} />;
  };
  const focus = mine ?? "kiem";
  const def = CHARS[focus];
  return (
    <div className="vd-pick">
      <div className="vd-pick-top">
        {[0, 1].map((i) => (
          <div key={i} className={`vd-slot ${view.locked[i] ? "locked" : ""} ${i ? "right" : ""}`}>
            {show(view.picks[i], i)}
            <div className="vd-slot-name">
              <b>{nameOf(room, view.fighters[i])}</b>
              <small>{view.locked[i] && view.picks[i] ? CHARS[view.picks[i]!].name : view.fighters[i] === me ? "Bạn" : "Đang chọn…"}</small>
            </div>
          </div>
        ))}
        <div className="vd-pick-mid">
          <div className="vd-vs">VS</div>
          <div className="vd-count">{left}</div>
          <small>{STAGE_NAME[view.stage]}</small>
        </div>
      </div>
      {idx >= 0 ? (
        <>
          <div className="vd-chars">
            {CHAR_IDS.map((c) => (
              <button
                key={c}
                className={`vd-char ${mine === c ? "on" : ""}`}
                style={{ ["--c" as string]: LOOK[c].color }}
                disabled={locked}
                onClick={() => net.send({ t: "act", a: { k: "pick", c } })}
                onDoubleClick={() => net.send({ t: "act", a: { k: "pick", c, lock: true } })}
              >
                <Portrait c={c} color={LOOK[c].color} />
                <b>{CHARS[c].name}</b>
                <small>{CHARS[c].weapon}</small>
              </button>
            ))}
          </div>
          <div className="vd-info" style={{ ["--c" as string]: LOOK[focus].color }}>
            <div>
              <b>{def.name}</b> · {def.desc}
            </div>
            <ul>
              {def.skills.map((s, k) => {
                const mv = def.moves[s];
                return (
                  <li key={s}>
                    <kbd>{SKILL_KEYS[k]}</kbd> {mv.name} <small>{mv.cost} nội lực{mv.cd ? ` · hồi ${Math.round(mv.cd / 60)}s` : ""}</small>
                  </li>
                );
              })}
            </ul>
            <button className="btn primary" disabled={locked} onClick={() => net.send({ t: "act", a: { k: "pick", c: focus, lock: true } })}>
              {locked ? "Đã chốt" : "Chốt nhân vật (J)"}
            </button>
          </div>
        </>
      ) : (
        <p className="vd-watch">Bạn đang xem trận này. Hàng chờ: {view.queue.map((id) => nameOf(room, id)).join(", ") || "—"}</p>
      )}
    </div>
  );
}

// ---------- Màn chơi ----------

export function Vodai({ view, room, me }: GameProps<VodaiView>) {
  const wrap = useRef<HTMLDivElement>(null);
  const cvRef = useRef<HTMLCanvasElement>(null);
  const viewRef = useRef(view);
  viewRef.current = view;
  const meIdx = view.fighters.indexOf(me);
  const netKey = `${view.fighters.join(",")}|${meIdx}|${view.match}`;
  const vnet = useMemo(() => new VodaiNet(meIdx, (a) => net.send({ t: "act", a })), [netKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const [snapAt, setSnapAt] = useState(() => performance.now());
  const isHost = room.host === me;

  useEffect(() => {
    loadArt();
  }, []);

  useEffect(() => {
    vnet.onSnap(view.snap, performance.now());
    setSnapAt(performance.now());
  }, [view.snap, vnet]);

  // Bàn phím.
  useEffect(() => {
    if (meIdx < 0) return;
    const down = (e: KeyboardEvent) => {
      if (typing(e) || e.ctrlKey || e.metaKey || e.altKey) return;
      const b = KEYS[e.code];
      if (!b) return;
      e.preventDefault();
      if (!e.repeat) vnet.press(b);
    };
    const up = (e: KeyboardEvent) => {
      const b = KEYS[e.code];
      if (b) vnet.release(b);
    };
    const blur = () => vnet.releaseAll();
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
    };
  }, [vnet, meIdx]);

  // Vòng vẽ.
  useEffect(() => {
    const cv = cvRef.current!;
    const g = cv.getContext("2d")!;
    const fs: [FState, FState] = [newFState(), newFState()];
    const fx: Fx[] = [];
    const ghosts: Ghost[] = [];
    const banners: Banner[] = [];
    let shake = 0;
    let flash = 0;
    let camX = 800;
    let viewW = 1100;
    let stageCache: StageCache | null = null;
    let last = performance.now();
    let raf = 0;
    let combo: { n: number; i: number; t0: number } | null = null;
    const ambient: Fx[] = [];

    const colorFor = (i: number) => {
      const w = vnet.pred;
      const c = w?.f[i].c ?? "kiem";
      return colorOf(w, i, c);
    };

    const banner = (txt: string, c: string, life = 1400, sub?: string, big = false) => banners.push({ txt, c, life, sub, t0: performance.now(), big });

    const onSim = (ev: SimEvent[]) => {
      const now = performance.now();
      for (const e of ev) {
        const col = colorFor(e.a);
        const vic = e.a ? 0 : 1;
        switch (e.k) {
          case "hit": {
            const big = (e.p ?? 0) >= 80;
            shake = Math.max(shake, big ? 14 : 6);
            fs[vic].flash = 1;
            fx.push({ k: "spark", x: e.x, y: e.y, t0: now, life: big ? 380 : 260, c: col, s: big ? 1.6 : 1, a: hash(now) * 6 });
            fx.push({ k: "ring", x: e.x, y: e.y, t0: now, life: 300, c: "#fff", s: big ? 1.4 : 0.8 });
            if (e.fx === "ult" || big) fx.push({ k: "burst", x: e.x, y: e.y, t0: now, life: 420, c: col, s: 1.3 });
            fx.push({ k: "text", x: e.x, y: e.y + 40, t0: now, life: 800, c: "#fff", s: big ? 1.3 : 1, txt: `${e.p}`, vy: 1 });
            if ((e.c ?? 0) >= 2) combo = { n: e.c ?? 0, i: e.a, t0: now };
            break;
          }
          case "block":
            shake = Math.max(shake, 3);
            fx.push({ k: "spark", x: e.x, y: e.y, t0: now, life: 200, c: "#9fd8ff", s: 0.7, a: hash(now) * 6 });
            fx.push({ k: "shock", x: e.x, y: e.y, t0: now, life: 240, c: "#cfe8ff", s: 0.7, f: e.a ? 1 : -1 });
            break;
          case "parry":
            shake = Math.max(shake, 9);
            flash = 0.35;
            fx.push({ k: "burst", x: e.x, y: e.y, t0: now, life: 500, c: "#fff6b0", s: 1.5 });
            fx.push({ k: "ring", x: e.x, y: e.y, t0: now, life: 500, c: "#ffe066", s: 2 });
            fx.push({ k: "text", x: e.x, y: e.y + 80, t0: now, life: 1000, c: "#ffe066", s: 1.4, txt: "PHẢN ĐÒN!", vy: 0.6 });
            break;
          case "armor":
            fx.push({ k: "ring", x: e.x, y: e.y, t0: now, life: 260, c: "#ffb347", s: 1 });
            fx.push({ k: "text", x: e.x, y: e.y + 60, t0: now, life: 700, c: "#ffb347", s: 0.9, txt: "GỒNG", vy: 0.6 });
            break;
          case "throw":
            shake = Math.max(shake, 16);
            fx.push({ k: "dust", x: e.x, y: 0, t0: now, life: 600, c: "#bbb", s: 1.6 });
            fx.push({ k: "text", x: e.x, y: 200, t0: now, life: 900, c: "#fff", s: 1.1, txt: "QUẬT NGÃ", vy: 0.6 });
            break;
          case "clash":
            shake = Math.max(shake, 8);
            fx.push({ k: "burst", x: e.x, y: e.y, t0: now, life: 400, c: "#fff", s: 1.2 });
            break;
          case "skill":
          case "ult": {
            const f = vnet.pred?.f[e.a];
            const name = f ? CHARS[f.c].moves[e.mv ?? ""]?.name : "";
            fx.push({ k: "ring", x: e.x, y: e.y, t0: now, life: 420, c: col, s: e.k === "ult" ? 2.4 : 1.2 });
            if (e.k === "ult") {
              flash = 0.25;
              banner(name ?? "", col, 1600, undefined, true);
            } else fx.push({ k: "text", x: e.x, y: e.y + 110, t0: now, life: 900, c: col, s: 1.1, txt: name, vy: 0.4 });
            break;
          }
          case "tele":
            fx.push({ k: "smoke", x: e.x, y: 90, t0: now, life: 500, c: col, s: 1 });
            fx.push({ k: "smoke", x: e.y, y: 90, t0: now, life: 500, c: col, s: 1 });
            break;
          case "dash":
          case "land":
            fx.push({ k: "dust", x: e.x, y: 0, t0: now, life: 380, c: "#999", s: e.p ? 1.4 : 0.7 });
            if (e.p) shake = Math.max(shake, 6);
            break;
          case "ko":
            shake = 22;
            flash = 0.6;
            banner("K.O.", "#ff3b3b", 2600, undefined, true);
            fx.push({ k: "burst", x: e.x, y: e.y, t0: now, life: 900, c: "#fff", s: 2.6 });
            break;
          case "proj":
            fx.push({ k: "ring", x: e.x, y: e.y, t0: now, life: 200, c: col, s: 0.5 });
            break;
        }
      }
    };
    vnet.onEvents = onSim;

    const off = net.onEvent((e: VodaiEvent) => {
      if (!e || typeof e !== "object") return;
      const v = viewRef.current;
      if (e.k === "snap") {
        vnet.onSnap(e as VodaiSnap, performance.now());
        return;
      }
      if (e.k === "go") banner("ĐẤU!", "#ffe066", 900, undefined, true);
      else if (e.k === "round") roundBanner(e.info, v);
      else if (e.k === "match") banner(`${nameOf(room, e.id)} THẮNG TRẬN`, colorFor(e.win), 4000, "Người thắng ở lại võ đài");
    });

    const roundBanner = (info: RoundInfo, v: VodaiView) => {
      if (info.why === "time") banner("HẾT GIỜ", "#fff", 1500);
      const who = info.win === -1 ? "" : nameOf(room, v.fighters[info.win]);
      setTimeout(() => {
        if (info.win === -1) banner("HÒA", "#ddd", 1800);
        else banner(`${who} thắng hiệp`, colorFor(info.win), 1800, info.perfect ? "TUYỆT ĐỐI!" : undefined);
      }, info.why === "ko" ? 1600 : 1200);
    };

    let lastPhase = "";
    let lastRound = 0;

    const toScreen = (x: number, y: number, S: number, W: number, gy: number): [number, number] => [W / 2 + (x - camX) * S, gy - y * S];

    const drawFighter = (i: number, f: Fighter, x: number, y: number, a: number, now: number, S: number, W: number, gy: number, dt: number) => {
      const st = fs[i];
      const color = colorFor(i);
      // Chọn dáng và trộn khi đổi trạng thái.
      const key = f.s + (f.s === "atk" ? f.mv : "") + (f.s === "hit" || f.s === "air" ? `:${f.cmb}` : "") + (f.s === "block" ? `:${f.cr}` : "");
      const dxw = x - st.lastX;
      st.lastX = x;
      if (Math.abs(dxw) < 30) st.walk += (dxw * f.f / strideOf(f.c)) * Math.PI * 2;
      const tf = Math.max(0, f.t - 1 + a);
      const target = targetPose(f, tf, now, st.walk);
      if (key !== st.key) {
        st.from = st.last;
        st.at = now;
        st.ms = f.s === "atk" ? 50 : f.s === "hit" ? 40 : f.s === "walk" || f.s === "idle" ? 110 : 80;
        st.key = key;
      }
      const k = clamp((now - st.at) / st.ms, 0, 1);
      const pose = { ...target };
      if (k < 1) for (const p of POSE_KEYS) pose[p] = lerp(st.from[p], target[p], k * k * (3 - 2 * k));
      st.last = pose;
      // Vải bay theo chuyển động.
      const fwd = f.vx * f.f;
      const want = f.c === "kiem" || f.c === "quyen" ? clamp(fwd * 4 - f.vy * 1.5, -20, 55) : clamp(-26 + Math.abs(f.vx) * 5 + Math.abs(f.vy) * 1.5, -30, 16);
      st.cloth = lerp(st.cloth, want + Math.sin(now / 180 + i) * 4, 1 - Math.exp(-dt / 120));
      const lying = f.s === "down" || f.s === "ko" || (f.s === "getup" && f.t < 8);
      const rig = solve(f.c, pose, st.cloth, y <= 0.5 && f.s !== "thrown", lying);
      const k2 = S * ART_SCALE;
      const [sx, sy] = toScreen(x, y, S, W, gy);
      // Bóng đổ.
      g.fillStyle = "rgba(0,0,0,.45)";
      g.beginPath();
      g.ellipse(sx, gy + 4 * S, (52 - Math.min(30, y * 0.12)) * S, 9 * S, 0, 0, Math.PI * 2);
      g.fill();
      // Vẽ vào canvas riêng rồi dán một lần có viền sáng.
      const oc = st.oc;
      const OX = 420;
      const OY = 520;
      const ow = Math.ceil(840 * k2);
      const oh = Math.ceil(600 * k2);
      if (oc.width !== ow || oc.height !== oh) {
        oc.width = ow;
        oc.height = oh;
      }
      const og = oc.getContext("2d")!;
      og.setTransform(1, 0, 0, 1, 0, 0);
      og.clearRect(0, 0, ow, oh);
      og.setTransform(k2, 0, 0, k2, OX * k2, OY * k2);
      st.flash = Math.max(0, st.flash - dt / 120);
      drawRig(og, f.c, rig, color, st.flash * 0.8);
      const mv = f.s === "atk" ? moveOf(f) : null;
      const special = !!mv && (mv.sk !== undefined || f.s === "dash");
      const glow = f.inv > 0 || special ? 26 : 12;
      g.save();
      g.translate(sx, sy);
      g.scale(f.f, 1);
      g.shadowColor = color;
      g.shadowBlur = glow * S * 1.2;
      if (f.s === "ko" || f.hp <= 0) g.globalAlpha = 0.9;
      g.drawImage(oc, -OX * k2, -OY * k2);
      g.restore();
      // Bóng mờ khi lướt / dùng kỹ năng.
      if ((f.s === "dash" || (mv && mv.sk !== undefined)) && now - st.ghostAt > 45) {
        st.ghostAt = now;
        const gc = document.createElement("canvas");
        gc.width = Math.ceil(ow / 2);
        gc.height = Math.ceil(oh / 2);
        const gg = gc.getContext("2d")!;
        gg.drawImage(oc, 0, 0, gc.width, gc.height);
        gg.globalCompositeOperation = "source-in";
        gg.fillStyle = color;
        gg.fillRect(0, 0, gc.width, gc.height);
        ghosts.push({ cv: gc, x, y, f: f.f, t0: now, w: ow, h: oh, ox: OX * k2, oy: OY * k2 });
        if (ghosts.length > 14) ghosts.shift();
      }
      // Vệt chém.
      if (mv) {
        const src = trailSource(f.c, f.mv);
        const t = f.t;
        if (src && t >= mv.su - 1 && t <= mv.su + mv.ac + 3) {
          const tip = rig.pts[src];
          const base = src === "wL" ? rig.pts.wLb : src === "wR" ? rig.pts.wRb : null;
          const conv = (p: [number, number]): [number, number] => [x + (f.f * p[0] * ART_SCALE), y - p[1] * ART_SCALE];
          if (tip) st.trail.push({ a: conv(tip), b: base ? conv(base) : conv(tip), t: now });
        }
      }
      st.trail = st.trail.filter((p) => now - p.t < 160);
      if (st.trail.length > 1) {
        g.save();
        g.globalCompositeOperation = "lighter";
        for (let k3 = 1; k3 < st.trail.length; k3++) {
          const p0 = st.trail[k3 - 1];
          const p1 = st.trail[k3];
          if (p1.t - p0.t > 60) continue;
          const al = 1 - (now - p1.t) / 160;
          const A0 = toScreen(p0.a[0], p0.a[1], S, W, gy);
          const A1 = toScreen(p1.a[0], p1.a[1], S, W, gy);
          const B0 = toScreen(p0.b[0], p0.b[1], S, W, gy);
          const B1 = toScreen(p1.b[0], p1.b[1], S, W, gy);
          g.globalAlpha = al * 0.75;
          g.fillStyle = color;
          g.strokeStyle = color;
          if (Math.hypot(B0[0] - A0[0], B0[1] - A0[1]) < 4 * S) {
            g.lineWidth = 12 * S * al;
            g.lineCap = "round";
            g.beginPath();
            g.moveTo(A0[0], A0[1]);
            g.lineTo(A1[0], A1[1]);
            g.stroke();
          } else {
            g.beginPath();
            g.moveTo(A0[0], A0[1]);
            g.lineTo(A1[0], A1[1]);
            g.lineTo(B1[0], B1[1]);
            g.lineTo(B0[0], B0[1]);
            g.closePath();
            g.fill();
            g.globalAlpha = al;
            g.strokeStyle = "#fff";
            g.lineWidth = 2 * S;
            g.beginPath();
            g.moveTo(A0[0], A0[1]);
            g.lineTo(A1[0], A1[1]);
            g.stroke();
          }
        }
        g.restore();
      }
      // Hào quang khi dùng tuyệt chiêu / choáng.
      if (mv?.sk === 2) {
        g.save();
        g.globalCompositeOperation = "lighter";
        const r = (120 + Math.sin(now / 60) * 10) * S;
        const gr = g.createRadialGradient(sx, sy - 100 * S, 10, sx, sy - 100 * S, r);
        gr.addColorStop(0, LOOK[f.c].glow + "0.35)");
        gr.addColorStop(1, LOOK[f.c].glow + "0)");
        g.fillStyle = gr;
        g.fillRect(sx - r, sy - 100 * S - r, r * 2, r * 2);
        g.restore();
      }
      if (f.s === "stun") {
        g.fillStyle = "#ffe066";
        for (let s = 0; s < 3; s++) {
          const an = now / 200 + (s * Math.PI * 2) / 3;
          g.beginPath();
          g.arc(sx + Math.cos(an) * 28 * S, sy - 200 * S + Math.sin(an) * 8 * S, 5 * S, 0, Math.PI * 2);
          g.fill();
        }
      }
    };

    const drawProj = (p: Proj, now: number, S: number, W: number, gy: number) => {
      const [sx, sy] = toScreen(p.x, p.y, S, W, gy);
      const w = vnet.pred!;
      const color = colorOf(w, p.o, w.f[p.o].c);
      g.save();
      g.globalCompositeOperation = "lighter";
      if (p.k === "dragon") {
        const dir = Math.sign(p.vx) || 1;
        const len = 260 * S;
        g.lineCap = "round";
        for (let layer = 0; layer < 3; layer++) {
          g.strokeStyle = layer === 2 ? "#fff" : color;
          g.globalAlpha = layer === 0 ? 0.25 : layer === 1 ? 0.7 : 0.9;
          g.lineWidth = (layer === 0 ? 60 : layer === 1 ? 26 : 8) * S;
          g.beginPath();
          for (let k = 0; k <= 24; k++) {
            const u = k / 24;
            const xx = sx - dir * u * len;
            const yy = sy + Math.sin(u * 9 - now / 70) * 30 * S * (0.3 + u);
            if (k === 0) g.moveTo(xx, yy);
            else g.lineTo(xx, yy);
          }
          g.stroke();
        }
        g.globalAlpha = 1;
        g.fillStyle = "#fff";
        g.beginPath();
        g.moveTo(sx + dir * 40 * S, sy);
        g.lineTo(sx - dir * 10 * S, sy - 30 * S);
        g.lineTo(sx - dir * 10 * S, sy + 30 * S);
        g.closePath();
        g.fill();
      } else {
        const r = 16 * S;
        g.translate(sx, sy);
        g.rotate(now / 40);
        g.shadowColor = color;
        g.shadowBlur = 16 * S;
        g.fillStyle = color;
        g.beginPath();
        for (let k = 0; k < 8; k++) {
          const rr = k % 2 ? r * 0.35 : r;
          const an = (k * Math.PI) / 4;
          g.lineTo(Math.cos(an) * rr, Math.sin(an) * rr);
        }
        g.closePath();
        g.fill();
        g.fillStyle = "#fff";
        g.beginPath();
        g.arc(0, 0, r * 0.22, 0, Math.PI * 2);
        g.fill();
      }
      g.restore();
    };

    const drawFx = (now: number, S: number, W: number, gy: number) => {
      for (let i = fx.length - 1; i >= 0; i--) {
        const e = fx[i];
        const u = (now - e.t0) / e.life;
        if (u >= 1) {
          fx.splice(i, 1);
          continue;
        }
        const [sx, sy] = toScreen(e.x, e.y, S, W, gy);
        g.save();
        g.globalCompositeOperation = e.k === "dust" || e.k === "smoke" || e.k === "text" ? "source-over" : "lighter";
        g.globalAlpha = 1 - u;
        switch (e.k) {
          case "spark": {
            g.strokeStyle = e.c;
            g.lineCap = "round";
            for (let k = 0; k < 10; k++) {
              const an = (e.a ?? 0) + k * 0.63 + hash(k + e.t0) * 0.4;
              const r0 = (10 + u * 60) * S * e.s;
              const r1 = r0 + (30 * (1 - u) + 8) * S * e.s;
              g.lineWidth = (k % 2 ? 2 : 4) * S;
              g.beginPath();
              g.moveTo(sx + Math.cos(an) * r0, sy + Math.sin(an) * r0);
              g.lineTo(sx + Math.cos(an) * r1, sy + Math.sin(an) * r1);
              g.stroke();
            }
            g.fillStyle = "#fff";
            g.beginPath();
            g.arc(sx, sy, (16 * (1 - u) + 2) * S * e.s, 0, Math.PI * 2);
            g.fill();
            break;
          }
          case "ring":
            g.strokeStyle = e.c;
            g.lineWidth = 4 * S * (1 - u) + 1;
            g.beginPath();
            g.arc(sx, sy, (10 + u * 70) * S * e.s, 0, Math.PI * 2);
            g.stroke();
            break;
          case "burst": {
            const r = (30 + u * 140) * S * e.s;
            const gr = g.createRadialGradient(sx, sy, 0, sx, sy, r);
            gr.addColorStop(0, "#fff");
            gr.addColorStop(0.3, e.c);
            gr.addColorStop(1, "rgba(0,0,0,0)");
            g.fillStyle = gr;
            g.fillRect(sx - r, sy - r, r * 2, r * 2);
            break;
          }
          case "shock": {
            g.strokeStyle = e.c;
            g.lineWidth = 3 * S;
            g.beginPath();
            g.arc(sx, sy, (20 + u * 30) * S, -0.9, 0.9);
            g.stroke();
            break;
          }
          case "dust":
          case "smoke": {
            g.fillStyle = e.k === "smoke" ? e.c : "rgba(180,180,190,.6)";
            g.globalAlpha = (1 - u) * (e.k === "smoke" ? 0.55 : 0.5);
            for (let k = 0; k < 7; k++) {
              const ox = (hash(k + e.t0) - 0.5) * (e.k === "smoke" ? 120 : 160) * S * e.s * (0.4 + u);
              const oy = (e.k === "smoke" ? (hash(k * 3 + e.t0) - 0.5) * 140 : -hash(k * 3 + e.t0) * 30) * S * (0.4 + u);
              g.beginPath();
              g.arc(sx + ox, sy + oy, (10 + u * 26) * S * e.s, 0, Math.PI * 2);
              g.fill();
            }
            break;
          }
          case "text": {
            const fz = Math.round(26 * S * e.s);
            g.font = `900 ${fz}px system-ui, sans-serif`;
            g.textAlign = "center";
            g.lineWidth = 5 * S;
            g.strokeStyle = "rgba(0,0,0,.8)";
            const yy = sy - (e.vy ?? 0) * u * 60 * S;
            g.strokeText(e.txt ?? "", sx, yy);
            g.fillStyle = e.c;
            g.fillText(e.txt ?? "", sx, yy);
            break;
          }
          case "petal":
          case "slash":
            break;
        }
        g.restore();
      }
    };

    const drawAmbient = (stage: StageId, now: number, W: number, H: number, dt: number) => {
      if (!ambient.length) {
        for (let i = 0; i < 36; i++) ambient.push({ k: "petal", x: hash(i) * W, y: hash(i + 9) * H, t0: 0, life: 0, c: "", s: 0.5 + hash(i + 3), vx: 0, vy: 0 });
      }
      const col = stage === "den" ? "rgba(255,140,90," : stage === "truc" ? "rgba(190,255,150," : "rgba(255,170,200,";
      g.save();
      for (const p of ambient) {
        p.x += (stage === "mai" ? -0.06 : 0.015) * dt * p.s * (W / 1000);
        p.y += (stage === "den" ? -0.02 : 0.03) * dt * p.s * (W / 1000);
        if (p.x < -10) p.x = W + 10;
        if (p.x > W + 10) p.x = -10;
        if (p.y > H + 10) p.y = -10;
        if (p.y < -10) p.y = H + 10;
        const tw = 0.4 + 0.4 * Math.sin(now / 400 + p.s * 10);
        g.fillStyle = col + tw.toFixed(2) + ")";
        g.beginPath();
        if (stage === "mai") g.ellipse(p.x, p.y, 4 * p.s * (W / 1000), 2.2 * p.s * (W / 1000), now / 500 + p.s, 0, Math.PI * 2);
        else g.arc(p.x, p.y, 2 * p.s * (W / 1000), 0, Math.PI * 2);
        g.fill();
      }
      g.restore();
    };

    const drawHud = (w: World, v: VodaiView, now: number, W: number, H: number) => {
      const u = W / 1000;
      const snap = vnet.snap ?? v.snap;
      const barW = 380 * u;
      const barH = 20 * u;
      const top = 22 * u;
      for (const i of [0, 1]) {
        const f = w.f[i];
        const st = fs[i];
        const col = colorFor(i);
        st.hpLag = f.hp < st.hpLag ? lerp(st.hpLag, f.hp, 0.035) : f.hp;
        const x0 = i ? W - 30 * u - barW : 30 * u;
        const dir = i ? -1 : 1;
        const fill = (frac: number, color: string, y: number, h: number) => {
          const ww = barW * clamp(frac, 0, 1);
          g.fillStyle = color;
          g.fillRect(dir > 0 ? x0 + barW - ww : x0, y, ww, h);
        };
        // Khung máu.
        g.fillStyle = "rgba(0,0,0,.6)";
        g.fillRect(x0 - 3 * u, top - 3 * u, barW + 6 * u, barH + 6 * u);
        fill(st.hpLag / MAX_HP, "#fff3", top, barH);
        const hpg = g.createLinearGradient(0, top, 0, top + barH);
        const low = f.hp < MAX_HP * 0.25;
        hpg.addColorStop(0, low ? "#ff6b6b" : "#ffe27a");
        hpg.addColorStop(1, low ? "#c92a2a" : "#f08c00");
        fill(f.hp / MAX_HP, hpg as unknown as string, top, barH);
        g.strokeStyle = col;
        g.lineWidth = 2 * u;
        g.strokeRect(x0 - 3 * u, top - 3 * u, barW + 6 * u, barH + 6 * u);
        // Tên.
        g.font = `800 ${Math.round(15 * u)}px system-ui, sans-serif`;
        g.textAlign = i ? "right" : "left";
        g.fillStyle = "#fff";
        g.strokeStyle = "rgba(0,0,0,.7)";
        g.lineWidth = 3 * u;
        const nm = `${nameOf(room, v.fighters[i])} · ${CHARS[f.c].name}`;
        const nx = i ? x0 + barW : x0;
        g.strokeText(nm, nx, top + barH + 20 * u);
        g.fillText(nm, nx, top + barH + 20 * u);
        // Nội lực.
        const mpY = top + barH + 28 * u;
        const mpW = barW * 0.62;
        const mx0 = i ? x0 + barW - mpW : x0;
        g.fillStyle = "rgba(0,0,0,.6)";
        g.fillRect(mx0 - 2 * u, mpY - 2 * u, mpW + 4 * u, 10 * u);
        const full = f.mp >= MAX_MP;
        g.fillStyle = full ? `hsl(${(now / 4) % 360},90%,65%)` : col;
        const mw = mpW * (f.mp / MAX_MP);
        g.fillRect(i ? mx0 + mpW - mw : mx0, mpY, mw, 6 * u);
        g.fillStyle = "rgba(0,0,0,.6)";
        for (const q of [0.25, 0.5, 0.75]) g.fillRect(mx0 + mpW * q, mpY, 1.5 * u, 6 * u);
        // Kỹ năng.
        const def = CHARS[f.c];
        def.skills.forEach((s, k) => {
          const mv = def.moves[s];
          const sz = 26 * u;
          const gx = i ? x0 + barW - (k + 1) * (sz + 6 * u) : x0 + k * (sz + 6 * u);
          const gy2 = mpY + 14 * u;
          const cd = k < 2 ? f.cd[k] : 0;
          const ready = f.mp >= (mv.cost ?? 0) && cd <= 0;
          g.fillStyle = ready ? col : "rgba(30,30,40,.85)";
          g.globalAlpha = ready ? 0.95 : 0.8;
          g.fillRect(gx, gy2, sz, sz);
          g.globalAlpha = 1;
          if (cd > 0 && mv.cd) {
            g.fillStyle = "rgba(0,0,0,.55)";
            g.fillRect(gx, gy2 + sz * (1 - cd / mv.cd), sz, sz * (cd / mv.cd));
          }
          g.strokeStyle = "rgba(255,255,255,.6)";
          g.lineWidth = 1.5 * u;
          g.strokeRect(gx, gy2, sz, sz);
          g.fillStyle = ready ? "#111" : "#aaa";
          g.textAlign = "center";
          g.font = `900 ${Math.round(13 * u)}px system-ui, sans-serif`;
          g.fillText(i === meIdx || meIdx < 0 ? SKILL_KEYS[k] : "•", gx + sz / 2, gy2 + sz * 0.68);
        });
      }
      // Đồng hồ và số hiệp.
      const live = snap.ph === "fight" && w.stop <= 0;
      const tl = snap.ph === "fight" ? snap.tl - (live ? now - vnet.snapAt : 0) : snap.ph === "intro" ? 75_000 : snap.tl;
      g.textAlign = "center";
      g.font = `900 ${Math.round(34 * u)}px system-ui, sans-serif`;
      g.fillStyle = tl < 10_000 && snap.ph === "fight" ? "#ff6b6b" : "#fff";
      g.strokeStyle = "rgba(0,0,0,.8)";
      g.lineWidth = 4 * u;
      const txt = String(Math.max(0, Math.ceil(tl / 1000)));
      g.strokeText(txt, W / 2, top + 26 * u);
      g.fillText(txt, W / 2, top + 26 * u);
      for (const i of [0, 1]) {
        for (let r = 0; r < 2; r++) {
          const cx = W / 2 + (i ? 1 : -1) * (22 + r * 16) * u;
          g.beginPath();
          g.arc(cx, top + 44 * u, 5.5 * u, 0, Math.PI * 2);
          g.fillStyle = v.wins[i] > r ? colorFor(i) : "rgba(0,0,0,.6)";
          g.fill();
          g.strokeStyle = "#fff";
          g.lineWidth = 1.2 * u;
          g.stroke();
        }
      }
      g.font = `700 ${Math.round(12 * u)}px system-ui, sans-serif`;
      g.fillStyle = "#ddd";
      g.fillText(`Hiệp ${v.round}`, W / 2, top + 64 * u);
      // Combo.
      if (combo && now - combo.t0 < 1200) {
        const al = 1 - (now - combo.t0) / 1200;
        g.save();
        g.globalAlpha = al;
        g.textAlign = combo.i ? "right" : "left";
        const cx = combo.i ? W - 40 * u : 40 * u;
        g.font = `900 ${Math.round(40 * u)}px system-ui, sans-serif`;
        g.fillStyle = colorFor(combo.i);
        g.strokeStyle = "#000";
        g.lineWidth = 5 * u;
        g.strokeText(`${combo.n}`, cx, H * 0.36);
        g.fillText(`${combo.n}`, cx, H * 0.36);
        g.font = `800 ${Math.round(16 * u)}px system-ui, sans-serif`;
        g.fillStyle = "#fff";
        g.fillText("ĐÒN LIÊN HOÀN", cx, H * 0.36 + 20 * u);
        g.restore();
      }
      // Chữ lớn giữa màn.
      for (let k = banners.length - 1; k >= 0; k--) {
        const b = banners[k];
        const t = (now - b.t0) / b.life;
        if (t >= 1) {
          banners.splice(k, 1);
          continue;
        }
        if (t < 0) continue;
        const pop = t < 0.12 ? 1.6 - (t / 0.12) * 0.6 : 1;
        const al = t > 0.8 ? (1 - t) / 0.2 : 1;
        g.save();
        g.globalAlpha = al;
        g.translate(W / 2, H * 0.44);
        g.scale(pop, pop);
        g.textAlign = "center";
        g.font = `italic 900 ${Math.round((b.big ? 84 : 46) * u)}px system-ui, sans-serif`;
        g.lineWidth = 8 * u;
        g.strokeStyle = "rgba(0,0,0,.85)";
        g.strokeText(b.txt, 0, 0);
        g.fillStyle = b.c;
        g.shadowColor = b.c;
        g.shadowBlur = 24 * u;
        g.fillText(b.txt, 0, 0);
        if (b.sub) {
          g.shadowBlur = 0;
          g.font = `800 ${Math.round(22 * u)}px system-ui, sans-serif`;
          g.lineWidth = 5 * u;
          g.strokeText(b.sub, 0, 40 * u);
          g.fillStyle = "#fff";
          g.fillText(b.sub, 0, 40 * u);
        }
        g.restore();
      }
    };

    const frame = () => {
      raf = requestAnimationFrame(frame);
      const now = performance.now();
      const dt = Math.min(100, now - last);
      last = now;
      const v = viewRef.current;
      const dpr = renderDpr();
      const cw = cv.clientWidth;
      const ch = cv.clientHeight;
      const W = Math.round(cw * dpr);
      const H = Math.round(ch * dpr);
      if (!W || !H) return;
      if (cv.width !== W || cv.height !== H) {
        cv.width = W;
        cv.height = H;
      }
      vnet.advance(now, dt);
      const w = vnet.pred;
      const prev = vnet.prev ?? w;
      if (!w || !prev) return;
      // Banner theo pha.
      if (v.phase !== lastPhase || v.round !== lastRound) {
        if (v.phase === "intro") {
          banner(`HIỆP ${v.round}`, "#fff", 1300, v.round >= 3 && v.wins[0] === v.wins[1] ? "Hiệp quyết định" : undefined, true);
        }
        lastPhase = v.phase;
        lastRound = v.round;
      }
      const a = vnet.alpha();
      const pos = [0, 1].map((i) => ({
        x: lerp(prev.f[i].x, w.f[i].x, a) + vnet.corr[i].x,
        y: Math.max(0, lerp(prev.f[i].y, w.f[i].y, a) + vnet.corr[i].y),
      }));
      // Camera: giữa hai người, kéo gần khi áp sát.
      const gap = Math.abs(pos[0].x - pos[1].x);
      const wantW = clamp(gap + 560, 880, 1150);
      viewW = lerp(viewW, wantW, 1 - Math.exp(-dt / 300));
      const S0 = W / viewW;
      const half = viewW / 2;
      const wantX = clamp((pos[0].x + pos[1].x) / 2, WALL_L - 60 + half, WALL_R + 60 - half);
      camX = lerp(camX, wantX, 1 - Math.exp(-dt / 120));
      let S = S0;
      if (w.slow > 0 && w.ko >= 0) S *= 1 + 0.08 * Math.min(1, w.slow / 30);
      const gy = H * 0.86;
      shake = Math.max(0, shake - dt * 0.05);
      const shx = (Math.random() - 0.5) * shake * S;
      const shy = (Math.random() - 0.5) * shake * S;
      g.setTransform(1, 0, 0, 1, 0, 0);
      const sk = `${v.stage}:${W}:${H}`;
      if (stageCache?.key !== sk) stageCache = { key: sk, far: drawFar(v.stage, W, H) };
      g.drawImage(stageCache.far, -((camX - 800) * S * 0.12) - W * 0.06, 0, W * 1.12, H);
      g.save();
      g.translate(shx, shy);
      drawMid(g, v.stage, camX, S, W, H, gy, now);
      drawAmbient(v.stage, now, W, H, dt);
      // Tối màn khi tung tuyệt chiêu.
      if (w.sf > 0) {
        g.fillStyle = `rgba(0,0,0,${Math.min(0.55, w.sf / 28)})`;
        g.fillRect(-20, -20, W + 40, H + 40);
      }
      // Bóng mờ.
      for (let k = ghosts.length - 1; k >= 0; k--) {
        const gh = ghosts[k];
        const t = (now - gh.t0) / 260;
        if (t >= 1) {
          ghosts.splice(k, 1);
          continue;
        }
        const [sx, sy] = toScreen(gh.x, gh.y, S, W, gy);
        g.save();
        g.globalAlpha = (1 - t) * 0.35;
        g.globalCompositeOperation = "lighter";
        g.translate(sx, sy);
        g.scale(gh.f, 1);
        g.drawImage(gh.cv, -gh.ox, -gh.oy, gh.w, gh.h);
        g.restore();
      }
      // Người đang ra đòn vẽ sau (đè lên).
      const order = w.f[0].s === "atk" && w.f[1].s !== "atk" ? [1, 0] : [0, 1];
      for (const i of order) drawFighter(i, w.f[i], pos[i].x, pos[i].y, a, now, S, W, gy, dt);
      for (const p of w.pr) drawProj(p, now, S, W, gy);
      drawFx(now, S, W, gy);
      g.restore();
      if (flash > 0) {
        g.fillStyle = `rgba(255,255,255,${flash})`;
        g.fillRect(0, 0, W, H);
        flash = Math.max(0, flash - dt / 400);
      }
      // Viền tối.
      const vg = g.createRadialGradient(W / 2, H / 2, H * 0.4, W / 2, H / 2, W * 0.7);
      vg.addColorStop(0, "rgba(0,0,0,0)");
      vg.addColorStop(1, "rgba(0,0,0,.5)");
      g.fillStyle = vg;
      g.fillRect(0, 0, W, H);
      if (v.phase !== "pick") drawHud(w, v, now, W, H);
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      off();
      vnet.onEvents = () => {};
    };
  }, [vnet, room, meIdx]);

  if (view.result) return <Result result={view.result} room={room} me={me} />;
  const queue = view.queue;
  const ranked = [...view.players].sort((a, b) => b.wins - a.wins || a.losses - b.losses);
  const myPos = queue.indexOf(me);
  return (
    <div className="vd" ref={wrap}>
      <div className="vd-screen">
        <canvas ref={cvRef} className="vd-canvas" tabIndex={0} />
        {view.phase === "pick" && <PickScreen view={view} room={room} me={me} snapAt={snapAt} />}
        {meIdx < 0 && view.phase !== "pick" && <div className="vd-tag">Đang xem{myPos >= 0 ? ` · bạn thứ ${myPos + 1} trong hàng chờ` : ""}</div>}
      </div>
      <div className="vd-bar">
        <div className="vd-keys">
          <span><kbd>A</kbd><kbd>D</kbd> đi</span>
          <span><kbd>W</kbd> nhảy</span>
          <span><kbd>S</kbd> cúi</span>
          <span><kbd>Shift</kbd> lướt</span>
          <span><kbd>J</kbd> nhẹ</span>
          <span><kbd>K</kbd> nặng</span>
          <span><kbd>L</kbd> đỡ (bấm đúng lúc = phản)</span>
          <span>Sát người: hướng về địch + <kbd>K</kbd> = ném (phá đỡ)</span>
          <span><kbd>U</kbd><kbd>I</kbd> kỹ năng · <kbd>O</kbd> tuyệt chiêu</span>
        </div>
        <div className="vd-queue">
          <b>Trận {view.match}</b>
          {queue.length > 0 && <span>Hàng chờ: {queue.map((id, i) => `${i + 1}. ${nameOf(room, id)}`).join("  ")}</span>}
          <span className="vd-rank">
            {ranked.slice(0, 6).map((p) => (
              <i key={p.id} className={p.online ? "" : "off"}>
                {p.name} {p.wins}T{p.streak > 1 ? ` (chuỗi ${p.streak})` : ""}
              </i>
            ))}
          </span>
          {isHost && (
            <button className="btn small" onClick={() => net.send({ t: "act", a: { k: "stop" } })}>
              Kết thúc
            </button>
          )}
        </div>
      </div>
    </div>
  );
}


