import { useEffect, useRef, useState } from "react";
import {
  buildTerrain,
  carveCrater,
  CHAR_CENTER_Y,
  CHAR_IDS,
  CHARS,
  type CharId,
  GRID_H,
  GRID_W,
  ITEM_IDS,
  ITEMS,
  type ItemId,
  MAP_IDS,
  MAPS,
  type MapId,
  WORLD_H,
  WORLD_W,
} from "../../../server/games/phao-maps.ts";
import type { PhaoPlayerView, PhaoView, ProjectilePath } from "../../../server/games/phao.ts";
import { GAMES } from "../../../shared/protocol.ts";
import { BOT_LABEL, BOT_LEVELS } from "../../../server/games/bots.ts";
import { type GameProps, Result, useSecondsLeft } from "../common.tsx";
import { net } from "../net.ts";
import { cancelSfx, sfx, sfxAt } from "../sound.ts";
import { CHAR_ART, FX, MAP_ART } from "./phao-art.ts";
import "./phao.css";
import { bgScale, img, renderDpr, whenLoaded } from "./sprite.ts";

export function PhaoIcon() {
  return (
    <>
      <path d="M7 22l12-10 5 5-12 10H7z" />
      <circle cx="10" cy="24" r="3.5" fill="#fff" />
      <path d="M22 9l3-3M26 11h3M21 5V3" />
    </>
  );
}

function getImg(src: string, onLoad?: () => void, scale?: number): HTMLCanvasElement | null {
  const c = img(src, scale);
  if (!c && onLoad) whenLoaded(src, onLoad);
  return c;
}

function preloadAssets(mapId: MapId, onReady: () => void) {
  const urls: string[] = [
    MAP_ART[mapId].sky,
    MAP_ART[mapId].far,
    MAP_ART[mapId].ground,
    FX.meteor,
    FX.ice,
    FX.heal,
    FX.smoke,
    ...FX.explosion,
  ];
  for (const cid of CHAR_IDS) {
    const a = CHAR_ART[cid];
    urls.push(a.body, a.hurt, a.arm, a.avatar, a.shell);
  }
  for (const u of urls) getImg(u, onReady);
}

async function enterLandscapeFullscreen() {
  try {
    if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
      await document.documentElement.requestFullscreen();
    }
  } catch {
    // Ignore if blocked by browser
  }
  try {
    const orient = screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> };
    if (orient?.lock) await orient.lock("landscape");
  } catch {
    // iOS Safari and some desktop browsers do not support orientation.lock
  }
}

const PHAO_MAX_PLAYERS = GAMES.find((g) => g.id === "phao")!.max;
const shownName = (p: PhaoPlayerView) => (p.bot ? `🤖 ${p.name}` : p.name);

function botNames(view: PhaoView): Record<string, string> {
  return Object.fromEntries(view.players.filter((p) => p.bot).map((p) => [p.id, shownName(p)]));
}

export function Phao({ view, room, me }: GameProps<PhaoView>) {
  const inBattle = view.phase !== "setup";
  useEffect(() => {
    document.body.classList.add("phao-active");
    return () => {
      document.body.classList.remove("phao-active");
      document.body.classList.remove("phao-battle-active");
    };
  }, []);
  useEffect(() => {
    document.body.classList.toggle("phao-battle-active", inBattle);
  }, [inBattle]);

  if (view.phase === "setup") {
    return <PhaoSetup view={view} room={room} me={me} />;
  }
  return <PhaoBattle view={view} room={room} me={me} />;
}

function PhaoSetup({ view, room, me }: GameProps<PhaoView>) {
  const secs = useSecondsLeft();
  const isHost = room.host === me;
  const mePlayer = view.players.find((p) => p.id === me);
  const canDuo = view.players.length === 4;
  const allPicked = view.players.every((p) => p.charId !== null);
  const countA = view.players.filter((p) => p.team === "A").length;
  const countB = view.players.filter((p) => p.team === "B").length;
  // Bots are moved between teams on start, so only people need to fit 2 per side.
  const humansOn = (t: "A" | "B") => view.players.filter((p) => !p.bot && p.team === t).length;
  const duoBalanced = view.mode !== "duo" || (humansOn("A") <= 2 && humansOn("B") <= 2);
  const enough = view.players.length >= 2;
  const canBegin = isHost && allPicked && duoBalanced && enough;
  const seatsLeft = view.players.length < PHAO_MAX_PLAYERS;

  return (
    <div className="phao-setup">
      <div className="phao-setup-head">
        <h2>Bắn pháo — Chuẩn bị vào trận</h2>
        <span className={`pill ${secs <= 10 ? "low" : ""}`}>Tự động vào sau {secs}s</span>
      </div>

      <div className="phao-setup-grid">
        <div className="phao-box">
          <h3>Chế độ chơi {isHost ? "" : "(chủ phòng chọn)"}</h3>
          <div className="phao-seg">
            <button
              className={view.mode === "solo" ? "on" : ""}
              disabled={!isHost}
              onClick={() => net.act({ k: "mode", mode: "solo" })}
            >
              Đơn ({view.players.length} người)
            </button>
            <button
              className={view.mode === "duo" ? "on" : ""}
              disabled={!isHost || !canDuo}
              title={canDuo ? "Đấu 2 vs 2" : "Cần đúng 4 người để chơi đôi"}
              onClick={() => net.act({ k: "mode", mode: "duo" })}
            >
              Đôi 2v2 {!canDuo && "(cần 4 người)"}
            </button>
          </div>

          {view.mode === "duo" && mePlayer && (
            <>
              <h3>Chọn đội của bạn (cần 2A – 2B)</h3>
              <div className="phao-seg">
                <button
                  className={mePlayer.team === "A" ? "on" : ""}
                  onClick={() => net.act({ k: "team", team: "A" })}
                >
                  <span className="phao-team-badge A">A</span> Đội A ({countA}/2)
                </button>
                <button
                  className={mePlayer.team === "B" ? "on" : ""}
                  onClick={() => net.act({ k: "team", team: "B" })}
                >
                  <span className="phao-team-badge B">B</span> Đội B ({countB}/2)
                </button>
              </div>
            </>
          )}
        </div>

        <div className="phao-box">
          <h3>Bản đồ {isHost ? "" : "(chủ phòng chọn)"}</h3>
          <div className="phao-seg">
            <button
              className={view.mapPick === "random" ? "on" : ""}
              disabled={!isHost}
              onClick={() => net.act({ k: "map", map: "random" })}
            >
              Ngẫu nhiên
            </button>
            {MAP_IDS.map((mid) => (
              <button
                key={mid}
                className={view.mapPick === mid ? "on" : ""}
                disabled={!isHost}
                onClick={() => net.act({ k: "map", map: mid })}
              >
                {MAPS[mid].name}
              </button>
            ))}
          </div>
          <p className="muted">
            {view.mapPick === "random" ? "Chọn ngẫu nhiên 1 trong 4 bản đồ." : MAPS[view.mapPick].desc}
          </p>
        </div>
      </div>

      <div className="phao-box">
        <h3>Chọn nhân vật</h3>
        <div className="phao-chars">
          {CHAR_IDS.map((cid) => {
            const spec = CHARS[cid];
            const art = CHAR_ART[cid];
            const selected = mePlayer?.charId === cid;
            return (
              <button
                key={cid}
                className={`phao-char-card ${selected ? "on" : ""}`}
                disabled={!mePlayer}
                onClick={() => net.act({ k: "char", charId: cid })}
              >
                <div className="phao-char-top">
                  <img src={art.avatar} alt={spec.name} />
                  <div>
                    <div className="phao-char-name">{spec.name}</div>
                    <div className="phao-char-role">{spec.role}</div>
                  </div>
                </div>
                <div className="phao-char-ult">
                  <b>{spec.ultName}:</b> {spec.ultDesc}
                </div>
                <div className="phao-char-stats">
                  <span>HP {spec.maxHp}</span>
                  <span>Sát thương {spec.atk}</span>
                  <span>Thể lực {spec.stamina}</span>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      <div className="phao-box">
        <h3>Trạng thái phòng</h3>
        <div className="phao-roster">
          {view.players.map((p) => (
            <div key={p.id} className={`phao-roster-item ${p.charId ? "ready" : ""} ${p.bot ? "bot" : ""}`}>
              {view.mode === "duo" && p.team && <span className={`phao-team-badge ${p.team}`}>{p.team}</span>}
              <span>{shownName(p)}</span>
              <span className="muted">→ {p.charId ? CHARS[p.charId].name : "Đang chọn…"}</span>
              {p.bot && isHost && (
                <button className="phao-bot-x" title="Bỏ máy" onClick={() => net.act({ k: "removeBot", id: p.id })}>
                  ✕
                </button>
              )}
            </div>
          ))}
        </div>
        {isHost && (
          <div className="phao-seg phao-add-bot">
            <span className="muted">Thêm máy:</span>
            {BOT_LEVELS.map((lv) => (
              <button key={lv} disabled={!seatsLeft} onClick={() => net.act({ k: "addBot", level: lv })}>
                🤖 {BOT_LABEL[lv]}
              </button>
            ))}
            {!seatsLeft && <span className="muted">(đủ {PHAO_MAX_PLAYERS} ghế)</span>}
          </div>
        )}
        {isHost && !enough && <p className="muted">Một mình thì thêm máy để vào trận nhé.</p>}
        <div className="row center" style={{ marginTop: 6 }}>
          {isHost ? (
            <button
              className="btn primary big"
              disabled={!canBegin}
              onClick={() => {
                void enterLandscapeFullscreen();
                net.act({ k: "begin" });
              }}
            >
              Vào trận
            </button>
          ) : (
            <p className="muted">
              {allPicked ? "Đang chờ chủ phòng bấm Vào trận…" : "Hãy chọn nhân vật của bạn."}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

interface AnimState {
  shotSeq: number;
  startTime: number;
  appliedCraters: number;
  shakeUntil: number;
  hurtUntil: Record<string, number>;
  healSeq: number;
  healUntil: Record<string, number>;
  healFloats: { x: number; y: number; text: string; color: string; start: number }[];
}

function PhaoBattle({ view, room, me }: GameProps<PhaoView>) {
  const secs = useSecondsLeft();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const terrainCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const gridRef = useRef<Uint8Array | null>(null);
  const terrainMetaRef = useRef<{ mapId: MapId | null; craterCount: number; patternReady: boolean }>({
    mapId: null,
    craterCount: -1,
    patternReady: false,
  });

  const viewRef = useRef(view);
  viewRef.current = view;

  const camRef = useRef({ x: WORLD_W / 2, y: WORLD_H / 2, manual: false, dragId: -1, lastX: 0, lastY: 0 });
  const animRef = useRef<AnimState>({
    shotSeq: 0,
    startTime: 0,
    appliedCraters: 0,
    shakeUntil: 0,
    hurtUntil: {},
    healSeq: 0,
    healUntil: {},
    healFloats: [],
  });

  const mePlayer = view.players.find((p) => p.id === me);
  const isMyTurn = view.phase === "turn" && view.turn === me && !!mePlayer?.alive;
  const mySpec = mePlayer?.charId ? CHARS[mePlayer.charId] : null;

  // Local responsive angle & charging power
  const [localAngle, setLocalAngle] = useState(mePlayer?.angle ?? 35);
  const [power, setPower] = useState(0);
  const [charging, setCharging] = useState(false);
  const powerRef = useRef(0);
  const chargeDirRef = useRef(1);
  const chargingRef = useRef(false);
  const angleRef = useRef(localAngle);
  angleRef.current = localAngle;

  // Sync localAngle when server angle changes
  useEffect(() => {
    if (mePlayer) setLocalAngle(mePlayer.angle);
  }, [mePlayer?.angle, view.turnCount]);

  // Reset camera auto-follow on turn change or new shot
  useEffect(() => {
    camRef.current.manual = false;
  }, [view.turn, view.turnCount, view.shot?.seq]);

  // Preload SVG assets for this map
  useEffect(() => {
    preloadAssets(view.mapId, () => {
      terrainMetaRef.current.patternReady = false;
    });
  }, [view.mapId]);

  // Track new shot replay start time
  useEffect(() => {
    if (view.shot && view.shot.seq !== animRef.current.shotSeq) {
      animRef.current.shotSeq = view.shot.seq;
      animRef.current.startTime = performance.now();
      animRef.current.appliedCraters = 0;
      sfx("fire");
      for (const p of view.shot.paths) if (p.hit) sfxAt("explode", p.startMs + p.durMs);
    }
  }, [view.shot?.seq]);
  useEffect(() => () => cancelSfx(), []);

  // Track heal events
  useEffect(() => {
    if (view.healEv && view.healEv.seq !== animRef.current.healSeq) {
      animRef.current.healSeq = view.healEv.seq;
      const now = performance.now();
      for (const t of view.healEv.targets) {
        animRef.current.healUntil[t.id] = now + 900;
        if (t.amount > 0) {
          animRef.current.healFloats.push({
            x: t.x,
            y: t.y - CHAR_CENTER_Y - 18,
            text: `+${t.amount}`,
            color: "#2f9e44",
            start: now,
          });
        }
      }
    }
  }, [view.healEv?.seq]);

  // Power bar oscillation while holding fire button / Space
  useEffect(() => {
    if (!charging) return;
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      let next = powerRef.current + chargeDirRef.current * dt * 88;
      if (next >= 100) {
        next = 100;
        chargeDirRef.current = -1;
      } else if (next <= 5) {
        next = 5;
        chargeDirRef.current = 1;
      }
      powerRef.current = next;
      setPower(Math.round(next));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [charging]);

  // Cancel charge if turn ends
  useEffect(() => {
    if (!isMyTurn && chargingRef.current) {
      chargingRef.current = false;
      setCharging(false);
    }
  }, [isMyTurn]);

  const startCharge = () => {
    if (!isMyTurn || chargingRef.current) return;
    chargingRef.current = true;
    powerRef.current = 5;
    chargeDirRef.current = 1;
    setPower(5);
    setCharging(true);
  };

  const releaseFire = () => {
    if (!chargingRef.current) return;
    chargingRef.current = false;
    setCharging(false);
    const v = viewRef.current;
    const p = v.players.find((pl) => pl.id === me);
    if (!p || v.phase !== "turn" || v.turn !== me) return;
    const firedPower = Math.max(5, Math.min(100, Math.round(powerRef.current)));
    net.act({ k: "fire", angle: angleRef.current, power: firedPower, facing: p.facing });
  };

  const sendMove = (dir: -1 | 1) => {
    if (!isMyTurn) return;
    net.act({ k: "move", dir, steps: 10 });
  };

  const adjustAngle = (delta: number) => {
    if (!isMyTurn || !mySpec) return;
    const next = Math.max(mySpec.minAngle, Math.min(mySpec.maxAngle, angleRef.current + delta));
    angleRef.current = next;
    setLocalAngle(next);
    net.act({ k: "aim", angle: next });
  };

  // Hold-repeat helper for move/angle touch buttons
  const holdTimerRef = useRef<number | null>(null);
  const startHold = (fn: () => void, intervalMs = 85) => {
    fn();
    if (holdTimerRef.current !== null) window.clearInterval(holdTimerRef.current);
    holdTimerRef.current = window.setInterval(fn, intervalMs);
  };
  const stopHold = () => {
    if (holdTimerRef.current !== null) {
      window.clearInterval(holdTimerRef.current);
      holdTimerRef.current = null;
    }
  };
  useEffect(() => () => stopHold(), []);

  // Keyboard controls (Desktop convenience)
  useEffect(() => {
    const isInteractiveEl = (el: Element | null) =>
      !!el &&
      !el.classList.contains("phao-fire-btn") &&
      /^(INPUT|TEXTAREA|SELECT|BUTTON|A)$/.test(el.tagName);
    const onKeyDown = (e: KeyboardEvent) => {
      const active = document.activeElement;
      if (active?.tagName === "INPUT" || active?.tagName === "TEXTAREA") return;
      if (!isMyTurn) return;
      if (e.key === "ArrowLeft" || e.key === "a" || e.key === "A") {
        e.preventDefault();
        sendMove(-1);
      } else if (e.key === "ArrowRight" || e.key === "d" || e.key === "D") {
        e.preventDefault();
        sendMove(1);
      } else if (e.key === "ArrowUp" || e.key === "w" || e.key === "W") {
        e.preventDefault();
        adjustAngle(2);
      } else if (e.key === "ArrowDown" || e.key === "s" || e.key === "S") {
        e.preventDefault();
        adjustAngle(-2);
      } else if (e.code === "Space" && !e.repeat) {
        if (isInteractiveEl(active) || isInteractiveEl(e.target as Element | null)) return;
        e.preventDefault();
        startCharge();
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === "Space" && chargingRef.current) {
        e.preventDefault();
        releaseFire();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, [isMyTurn, mySpec]);

  // Main Canvas 2D render loop
  useEffect(() => {
    let raf = 0;

    const rebuildTerrainCanvas = (mapId: MapId, craterLimit: number) => {
      const v = viewRef.current;
      const grid = buildTerrain(mapId);
      const craters = v.craters;
      const count = Math.min(craters.length, craterLimit);
      for (let i = 0; i < count; i++) {
        carveCrater(grid, craters[i].x, craters[i].y, craters[i].r);
      }
      gridRef.current = grid;

      let tc = terrainCanvasRef.current;
      if (!tc) {
        tc = document.createElement("canvas");
        tc.width = GRID_W;
        tc.height = GRID_H;
        terrainCanvasRef.current = tc;
      }
      const tctx = tc.getContext("2d")!;
      tctx.clearRect(0, 0, GRID_W, GRID_H);

      // Build alpha mask from bitmap
      const mask = tctx.createImageData(GRID_W, GRID_H);
      const data = mask.data;
      for (let i = 0; i < grid.length; i++) {
        if (grid[i] === 1) {
          const p = i * 4;
          data[p] = 140;
          data[p + 1] = 100;
          data[p + 2] = 70;
          data[p + 3] = 255;
        }
      }
      tctx.putImageData(mask, 0, 0);

      // Composite tileable ground texture inside the mask
      const groundImg = getImg(MAP_ART[mapId].ground, undefined, 1);
      if (groundImg) {
        tctx.save();
        tctx.globalCompositeOperation = "source-in";
        const pat = tctx.createPattern(groundImg, "repeat");
        if (pat) {
          tctx.scale(0.5, 0.5); // 256px texture covers 256 world units (128 grid cells)
          tctx.fillStyle = pat;
          tctx.fillRect(0, 0, GRID_W * 2, GRID_H * 2);
        }
        tctx.restore();
      }

      // Draw crisp top grass/snow/sand edge along top surface cells
      tctx.fillStyle = MAP_ART[mapId].edge;
      for (let gx = 0; gx < GRID_W; gx++) {
        for (let gy = 1; gy < GRID_H; gy++) {
          if (grid[gy * GRID_W + gx] === 1 && grid[(gy - 1) * GRID_W + gx] === 0) {
            tctx.fillRect(gx, gy, 1, 3);
          }
        }
      }

      terrainMetaRef.current = { mapId, craterCount: count, patternReady: !!groundImg };
    };

    const draw = (now: number) => {
      const canvas = canvasRef.current;
      if (!canvas) {
        raf = requestAnimationFrame(draw);
        return;
      }
      const rect = canvas.getBoundingClientRect();
      const dpr = renderDpr();
      const cw = Math.max(1, Math.round(rect.width * dpr));
      const ch = Math.max(1, Math.round(rect.height * dpr));
      if (canvas.width !== cw || canvas.height !== ch) {
        canvas.width = cw;
        canvas.height = ch;
      }

      const ctx = canvas.getContext("2d")!;
      ctx.save();
      ctx.scale(dpr, dpr);
      const vw = rect.width;
      const vh = rect.height;

      const v = viewRef.current;
      const anim = animRef.current;
      const mapArt = MAP_ART[v.mapId];
      const mapSpec = MAPS[v.mapId];

      // Determine how many craters should currently be visible (syncs carving with impact time during anim!)
      const shot = v.shot;
      const elapsed = shot ? now - anim.startTime : 0;
      const inShotAnim = v.phase === "anim" && !!shot && elapsed >= 0;

      let targetCraterCount = v.craters.length;
      if (inShotAnim && shot) {
        const hitCratersInShot = shot.paths.filter((p) => p.hit && p.hit.craterR > 0);
        const alreadyExploded = hitCratersInShot.filter((p) => elapsed >= p.startMs + p.durMs).length;
        const baseCraters = Math.max(0, v.craters.length - hitCratersInShot.length);
        targetCraterCount = baseCraters + alreadyExploded;
        if (alreadyExploded > anim.appliedCraters) {
          anim.appliedCraters = alreadyExploded;
          anim.shakeUntil = now + 260;
        }
      }

      const meta = terrainMetaRef.current;
      if (
        meta.mapId !== v.mapId ||
        meta.craterCount !== targetCraterCount ||
        (!meta.patternReady && !!getImg(mapArt.ground, undefined, 1))
      ) {
        rebuildTerrainCanvas(v.mapId, targetCraterCount);
      }

      // Compute viewport scale: zoom slightly in so camera panning feels like Gunny,
      // while always fitting vertically nicely on both desktop and mobile landscape.
      const zoom = Math.max(vw / WORLD_W, vh / WORLD_H) * 1.18;
      const viewWorldW = vw / zoom;
      const viewWorldH = vh / zoom;

      // Camera target
      let targetX = WORLD_W / 2;
      let targetY = WORLD_H * 0.56;
      if (inShotAnim && shot) {
        // Track active flying projectile
        let activePt: [number, number] | null = null;
        for (const path of shot.paths) {
          const pt = samplePath(path, elapsed);
          if (pt) {
            activePt = pt;
            break;
          }
        }
        if (activePt) {
          targetX = activePt[0];
          targetY = activePt[1];
        } else {
          // Focus last explosion
          const lastHit = [...shot.paths].reverse().find((p) => p.hit && elapsed >= p.startMs + p.durMs)?.hit;
          if (lastHit) {
            targetX = lastHit.x;
            targetY = lastHit.y;
          }
        }
      } else {
        const curP = v.players.find((p) => p.id === v.turn && p.alive);
        if (curP) {
          targetX = curP.x;
          targetY = curP.y - 60;
        }
      }

      const cam = camRef.current;
      if (!cam.manual) {
        cam.x += (targetX - cam.x) * 0.1;
        cam.y += (targetY - cam.y) * 0.1;
      }
      const halfW = viewWorldW / 2;
      const halfH = viewWorldH / 2;
      cam.x = Math.max(halfW, Math.min(WORLD_W - halfW, cam.x));
      cam.y = Math.max(halfH, Math.min(WORLD_H - halfH, cam.y));

      const shake = anim.shakeUntil > now ? ((anim.shakeUntil - now) / 260) * 6 : 0;
      const shakeX = shake ? (Math.random() - 0.5) * 2 * shake : 0;
      const shakeY = shake ? (Math.random() - 0.5) * 2 * shake : 0;

      const camLeft = cam.x - halfW + shakeX;
      const camTop = cam.y - halfH + shakeY;

      // 1. Parallax Sky
      const skyImg = getImg(mapArt.sky, undefined, bgScale((Math.max(vw + 220, vw * 1.15) / 1600) * dpr));
      if (skyImg) {
        const skyOffX = -(camLeft * 0.12);
        ctx.drawImage(skyImg, skyOffX, 0, Math.max(vw + 220, vw * 1.15), vh);
      } else {
        ctx.fillStyle = "#8ecae6";
        ctx.fillRect(0, 0, vw, vh);
      }

      // 2. Parallax Far layer (horizontally seamless 1600×900)
      const farImg = getImg(mapArt.far, undefined, bgScale(zoom * dpr));
      if (farImg) {
        const farW = WORLD_W * zoom;
        const farH = WORLD_H * zoom;
        const rawOff = -((camLeft * 0.42 * zoom) % farW);
        const startX = rawOff > 0 ? rawOff - farW : rawOff;
        const farY = -camTop * 0.35 * zoom;
        ctx.drawImage(farImg, startX, farY, farW, farH);
        ctx.drawImage(farImg, startX + farW, farY, farW, farH);
      }

      // Enter world coordinates
      ctx.save();
      ctx.scale(zoom, zoom);
      ctx.translate(-camLeft, -camTop);

      // 3. Destructible terrain
      if (terrainCanvasRef.current) {
        ctx.drawImage(terrainCanvasRef.current, 0, 0, WORLD_W, WORLD_H);
      }

      // 4. Water layer (Đảo hải tặc)
      if (mapSpec.waterY !== null) {
        const wy = mapSpec.waterY;
        ctx.fillStyle = mapArt.water ?? "rgba(31, 79, 138, 0.78)";
        ctx.globalAlpha = 0.82;
        ctx.fillRect(0, wy, WORLD_W, WORLD_H - wy);
        ctx.globalAlpha = 1;
        // Animated wave crest
        ctx.strokeStyle = "rgba(255,255,255,0.55)";
        ctx.lineWidth = 3;
        ctx.beginPath();
        for (let wx = 0; wx <= WORLD_W; wx += 24) {
          const waveY = wy + Math.sin(wx * 0.035 + now * 0.004) * 3.5;
          if (wx === 0) ctx.moveTo(wx, waveY);
          else ctx.lineTo(wx, waveY);
        }
        ctx.stroke();
      }

      // 5. Characters
      const spriteScale = 0.56; // 128 * 0.56 ≈ 72 world units tall
      for (const p of v.players) {
        if (!p.charId) continue;

        // During shot animation, interpolate falls and pre-death visibility
        let drawX = p.x;
        let drawY = p.y;
        let drawAlive = p.alive;
        if (inShotAnim && shot) {
          const fall = shot.falls.find((f) => f.targetId === p.id);
          if (fall) {
            if (elapsed < fall.atMs) {
              drawY = fall.fromY;
              drawAlive = true;
            } else {
              const ft = Math.min(1, (elapsed - fall.atMs) / 260);
              drawY = fall.fromY + (fall.toY - fall.fromY) * ft;
              if (ft < 1) drawAlive = true;
            }
          }
          // Keep freshly killed target visible until impact time
          const lethal = shot.damages.find((d) => d.targetId === p.id && d.hpAfter === 0);
          if (lethal && elapsed < lethal.atMs + 180) drawAlive = true;

          // Mark hurt frame right after damage
          for (const d of shot.damages) {
            if (d.targetId === p.id && elapsed >= d.atMs && elapsed <= d.atMs + 360) {
              anim.hurtUntil[p.id] = now + 120;
            }
          }
          // Teleport animation for Fly item
          if (shot.teleport && shot.shooterId === p.id && elapsed < shot.teleport.atMs) {
            const firstPt = shot.paths[0]?.pts[0];
            if (firstPt) {
              drawX = firstPt[0] - p.facing * 18;
              drawY = firstPt[1] + CHAR_CENTER_Y + 4;
            }
          }
        }

        if (!drawAlive) continue;

        const art = CHAR_ART[p.charId];
        const isHurt = (anim.hurtUntil[p.id] ?? 0) > now;
        const bodyImg = getImg(isHurt ? art.hurt : art.body);
        const armImg = getImg(art.arm);
        const iceImg = p.frozen ? getImg(FX.ice) : null;
        const healLeft = (anim.healUntil[p.id] ?? 0) - now;
        const healImg = healLeft > 0 ? getImg(FX.heal) : null;
        const displayAngle = p.id === me && v.phase === "turn" && v.turn === me ? angleRef.current : p.angle;

        // Draw aim arc for active player during turn
        if (v.phase === "turn" && p.id === v.turn) {
          drawAimArc(ctx, p, displayAngle, CHARS[p.charId]);
        }

        // Draw character sprite (feet at 64, 120; arm rotates around pivot)
        ctx.save();
        ctx.translate(drawX, drawY);
        ctx.scale(p.facing * spriteScale, spriteScale);
        ctx.translate(-64, -120);
        if (bodyImg) ctx.drawImage(bodyImg, 0, 0, 128, 128);
        if (armImg) {
          ctx.save();
          ctx.translate(art.pivot[0], art.pivot[1]);
          ctx.rotate((-displayAngle * Math.PI) / 180);
          ctx.drawImage(armImg, -art.pivot[0], -art.pivot[1], 128, 128);
          ctx.restore();
        }
        if (iceImg) ctx.drawImage(iceImg, 0, 0, 128, 128);
        if (healImg && healLeft > 0) {
          ctx.globalAlpha = Math.min(1, healLeft / 450);
          ctx.drawImage(healImg, 0, 0, 128, 128);
          ctx.globalAlpha = 1;
        }
        ctx.restore();

        // Name, team badge & HP bar
        drawPlayerPlate(ctx, p, drawX, drawY - 76, v.phase === "turn" && p.id === v.turn, v.mode === "duo");
      }

      // 6. Active projectiles, smoke trails, and explosions
      if (inShotAnim && shot) {
        const smokeImg = getImg(FX.smoke);
        const shellImg = getImg(CHAR_ART[shot.charId].shell);
        const meteorImg = getImg(FX.meteor);

        for (const path of shot.paths) {
          // Flying projectile + smoke trail
          const sample = samplePathWithAngle(path, elapsed);
          if (sample) {
            // Smoke trail behind projectile
            for (let k = 1; k <= 5; k++) {
              const trailPt = samplePath(path, elapsed - k * 42);
              if (!trailPt) continue;
              ctx.save();
              ctx.globalAlpha = 0.55 - k * 0.09;
              const sz = 22 - k * 2.5;
              if (smokeImg) ctx.drawImage(smokeImg, trailPt[0] - sz / 2, trailPt[1] - sz / 2, sz, sz);
              else {
                ctx.fillStyle = "#fff";
                ctx.beginPath();
                ctx.arc(trailPt[0], trailPt[1], sz / 3, 0, Math.PI * 2);
                ctx.fill();
              }
              ctx.restore();
            }

            // Projectile sprite rotated along velocity
            ctx.save();
            ctx.translate(sample.x, sample.y);
            ctx.rotate(sample.rad);
            if (path.kind === "meteor" && meteorImg) {
              ctx.drawImage(meteorImg, -22, -22, 44, 44);
            } else if (path.kind === "fly") {
              ctx.fillStyle = "#4dabf7";
              ctx.strokeStyle = "#1f1a2e";
              ctx.lineWidth = 2.5;
              ctx.beginPath();
              ctx.moveTo(14, 0);
              ctx.lineTo(-10, -8);
              ctx.lineTo(-6, 0);
              ctx.lineTo(-10, 8);
              ctx.closePath();
              ctx.fill();
              ctx.stroke();
            } else if (shellImg) {
              const s = path.kind === "ult" || path.kind === "drill" ? 32 : 24;
              ctx.drawImage(shellImg, -s / 2, -s / 2, s, s);
            }
            ctx.restore();
          }

          // Explosion frames (8 frames 128×128, center at 64,64)
          if (path.hit && elapsed >= path.startMs + path.durMs) {
            const expElapsed = elapsed - (path.startMs + path.durMs);
            const expDur = 480;
            if (expElapsed <= expDur) {
              const frameIdx = Math.min(FX.explosion.length - 1, Math.floor((expElapsed / expDur) * FX.explosion.length));
              const expImg = getImg(FX.explosion[frameIdx]);
              if (expImg) {
                const sz = Math.max(76, path.hit.blastR * 2.4);
                ctx.drawImage(expImg, path.hit.x - sz / 2, path.hit.y - sz / 2, sz, sz);
              }
            }
          }
        }

        // Floating damage numbers
        for (const d of shot.damages) {
          if (elapsed < d.atMs || elapsed > d.atMs + 1100) continue;
          const dt = (elapsed - d.atMs) / 1100;
          const fy = d.y - 26 - dt * 42;
          ctx.save();
          ctx.globalAlpha = 1 - dt * dt;
          ctx.font = "900 22px 'Be Vietnam Pro', system-ui, sans-serif";
          ctx.textAlign = "center";
          ctx.lineWidth = 4;
          ctx.strokeStyle = "#1f1a2e";
          const label = d.frozen ? `-${d.dmg} ❄` : `-${d.dmg}`;
          ctx.strokeText(label, d.x, fy);
          ctx.fillStyle = d.frozen ? "#66d9e8" : "#ff5a4e";
          ctx.fillText(label, d.x, fy);
          ctx.restore();
        }
      }

      // Floating heal numbers
      anim.healFloats = anim.healFloats.filter((h) => now - h.start < 1000);
      for (const h of anim.healFloats) {
        const dt = (now - h.start) / 1000;
        ctx.save();
        ctx.globalAlpha = 1 - dt * dt;
        ctx.font = "900 20px 'Be Vietnam Pro', system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.lineWidth = 4;
        ctx.strokeStyle = "#1f1a2e";
        ctx.strokeText(h.text, h.x, h.y - dt * 36);
        ctx.fillStyle = h.color;
        ctx.fillText(h.text, h.x, h.y - dt * 36);
        ctx.restore();
      }

      ctx.restore(); // exit world coords

      // 7. Minimap (top-right corner of canvas)
      drawMinimap(ctx, vw, vh, v, terrainCanvasRef.current, camLeft, camTop, viewWorldW, viewWorldH);

      ctx.restore();
      raf = requestAnimationFrame(draw);
    };

    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [me]);

  // Pointer drag to pan camera (or click minimap to jump camera)
  const onCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const lx = e.clientX - rect.left;
    const ly = e.clientY - rect.top;

    // Check minimap click (top-right)
    const mmW = rect.height < 260 ? 112 : 152;
    const mmH = rect.height < 260 ? 63 : 86;
    const mmX = rect.width - mmW - 10;
    const mmY = 10;
    if (lx >= mmX && lx <= mmX + mmW && ly >= mmY && ly <= mmY + mmH) {
      camRef.current.manual = true;
      camRef.current.x = ((lx - mmX) / mmW) * WORLD_W;
      camRef.current.y = ((ly - mmY) / mmH) * WORLD_H;
      return;
    }

    canvas.setPointerCapture(e.pointerId);
    camRef.current.dragId = e.pointerId;
    camRef.current.lastX = e.clientX;
    camRef.current.lastY = e.clientY;
    camRef.current.manual = true;
  };

  const onCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (camRef.current.dragId !== e.pointerId) return;
    const dx = e.clientX - camRef.current.lastX;
    const dy = e.clientY - camRef.current.lastY;
    camRef.current.lastX = e.clientX;
    camRef.current.lastY = e.clientY;
    camRef.current.x -= dx * 1.4;
    camRef.current.y -= dy * 1.4;
  };

  const onCanvasPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (camRef.current.dragId === e.pointerId) {
      camRef.current.dragId = -1;
    }
  };

  const windText =
    view.wind === 0
      ? "Gió lặng"
      : view.wind > 0
        ? `Gió ${view.wind} ►`
        : `◄ Gió ${Math.abs(view.wind)}`;

  return (
    <div className="phao-battle">
      {/* Portrait phone rotation prompt */}
      <div className="phao-rotate-overlay" role="dialog" aria-label="Xoay ngang điện thoại">
        <svg width="64" height="64" viewBox="0 0 64 64" fill="none" stroke="currentColor" strokeWidth="3.5">
          <rect x="18" y="10" width="28" height="44" rx="6" />
          <path d="M48 22a16 16 0 0 1 6 16" strokeLinecap="round" />
          <path d="M54 32v6h-6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        <h2>Xoay ngang điện thoại để chơi</h2>
        <p>Trò Bắn pháo chơi trên màn hình ngang để ngắm góc và kéo lực thoải mái nhất.</p>
        <button className="btn primary" onClick={() => void enterLandscapeFullscreen()}>
          Mở toàn màn hình ngang
        </button>
      </div>

      {/* Top HUD: Delay turn order + Wind + Turn counter & timer */}
      <div className="phao-hud-top">
        <div className="phao-order" title="Thứ tự lượt theo delay (thấp nhất đi trước)">
          {view.order.map((pid) => {
            const p = view.players.find((pl) => pl.id === pid);
            if (!p || !p.charId) return null;
            return (
              <span key={pid} className={`phao-order-chip ${pid === view.turn ? "cur" : ""}`}>
                <img src={CHAR_ART[p.charId].avatar} alt={p.name} />
                {view.mode === "duo" && p.team && <span className={`phao-team-badge ${p.team}`}>{p.team}</span>}
                <span>{shownName(p)}</span>
                <small className="muted">D{p.delay}</small>
              </span>
            );
          })}
        </div>

        <span className="phao-wind">{windText}</span>
        <span className="phao-turn-meta">
          <span>
            Lượt {view.turnCount}/{view.maxTurns}
          </span>
          <span className={`secs ${secs <= 5 ? "low" : ""}`}>{secs}s</span>
        </span>
      </div>

      {/* Canvas 2D Battlefield */}
      <div className="phao-canvas-box">
        <canvas
          ref={canvasRef}
          onPointerDown={onCanvasPointerDown}
          onPointerMove={onCanvasPointerMove}
          onPointerUp={onCanvasPointerUp}
          onPointerCancel={onCanvasPointerUp}
        />
        <button
          className="phao-fs-btn"
          title="Toàn màn hình ngang"
          onClick={() => void enterLandscapeFullscreen()}
        >
          ⛶ Ngang
        </button>
      </div>

      {view.phase === "over" && view.result && (
        <div className="phao-result-overlay">
          <Result result={view.result} room={room} me={me} names={botNames(view)} />
        </div>
      )}

      {/* Bottom Controls */}
      <div className="phao-controls">
        {/* Move & Angle pads */}
        <div className="phao-pad">
          <div className="phao-ctrl-group">
            <div className="phao-ctrl-row">
              <button
                className="phao-btn"
                disabled={!isMyTurn}
                aria-label="Đi trái"
                onPointerDown={() => startHold(() => sendMove(-1))}
                onPointerUp={stopHold}
                onPointerLeave={stopHold}
                onPointerCancel={stopHold}
              >
                ◀
              </button>
              <button
                className="phao-btn"
                disabled={!isMyTurn}
                aria-label="Đi phải"
                onPointerDown={() => startHold(() => sendMove(1))}
                onPointerUp={stopHold}
                onPointerLeave={stopHold}
                onPointerCancel={stopHold}
              >
                ▶
              </button>
            </div>
            <span className="phao-ctrl-lbl">Di chuyển</span>
          </div>

          <div className="phao-ctrl-group">
            <div className="phao-ctrl-row">
              <button
                className="phao-btn"
                disabled={!isMyTurn}
                aria-label="Giảm góc"
                onPointerDown={() => startHold(() => adjustAngle(-1), 65)}
                onPointerUp={stopHold}
                onPointerLeave={stopHold}
                onPointerCancel={stopHold}
              >
                ▼
              </button>
              <button
                className="phao-btn"
                disabled={!isMyTurn}
                aria-label="Tăng góc"
                onPointerDown={() => startHold(() => adjustAngle(1), 65)}
                onPointerUp={stopHold}
                onPointerLeave={stopHold}
                onPointerCancel={stopHold}
              >
                ▲
              </button>
            </div>
            <span className="phao-ctrl-lbl">Góc {localAngle}°</span>
          </div>
        </div>

        {/* Center: Items + Ult + Power bar + Stamina/Rage */}
        <div className="phao-bars">
          <div className="phao-items-row">
            {ITEM_IDS.map((iid: ItemId) => {
              const cd = mePlayer?.cooldowns[iid] ?? 0;
              const isActive = view.activeItem === iid;
              const disabled = !isMyTurn || view.usedItem !== null || cd > 0;
              return (
                <button
                  key={iid}
                  className={`phao-item-btn ${isActive ? "on" : ""}`}
                  disabled={disabled}
                  title={`${ITEMS[iid].name}: ${ITEMS[iid].desc}`}
                  onClick={() => net.act({ k: "item", item: iid })}
                >
                  {ITEMS[iid].short}
                  {cd > 0 ? ` (${cd})` : ""}
                </button>
              );
            })}

            {mySpec && (
              <button
                className={`phao-item-btn ult ${(mePlayer?.rage ?? 0) >= 100 ? "ready" : ""} ${view.ultArmed ? "armed" : ""}`}
                disabled={!isMyTurn || (mePlayer?.rage ?? 0) < 100 || (view.activeItem === "fly" && mySpec.id !== "thaythuoc")}
                title={`${mySpec.ultName}: ${mySpec.ultDesc}`}
                onClick={() => net.act({ k: "ult" })}
              >
                ★ {mySpec.ultName} ({mePlayer?.rage ?? 0}%)
              </button>
            )}
          </div>

          <div className="phao-meter" aria-label="Thanh lực bắn">
            <div className="phao-meter-fill" style={{ width: `${charging ? power : 0}%` }} />
            {mePlayer?.lastPower !== null && mePlayer?.lastPower !== undefined && (
              <div
                className="phao-meter-last"
                style={{ left: `${mePlayer.lastPower}%` }}
                title={`Lực lần trước: ${mePlayer.lastPower}%`}
              />
            )}
            <div className="phao-meter-txt">
              {charging
                ? `Lực: ${power}%`
                : mePlayer?.lastPower
                  ? `Giữ nút Bắn (lần trước: ${mePlayer.lastPower}%)`
                  : "Giữ nút Bắn (hoặc Space) để nạp lực"}
            </div>
          </div>

          {mePlayer && (
            <div className="phao-sub-bars">
              <span>Thể lực</span>
              <div className="phao-mini-bar">
                <i
                  style={{
                    width: `${Math.round((mePlayer.stamina / Math.max(1, mePlayer.maxStamina)) * 100)}%`,
                    background: "#37b24d",
                  }}
                />
              </div>
              <span>Nộ {mePlayer.rage}%</span>
              <div className="phao-mini-bar">
                <i style={{ width: `${mePlayer.rage}%`, background: "#ff5a4e" }} />
              </div>
            </div>
          )}
        </div>

        {/* Right: Hold-to-Fire button */}
        <button
          className={`phao-fire-btn ${charging ? "charging" : ""}`}
          disabled={!isMyTurn}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            startCharge();
          }}
          onPointerUp={releaseFire}
          onPointerCancel={releaseFire}
        >
          {charging ? `${power}%` : "GIỮ\nBẮN"}
        </button>
      </div>
    </div>
  );
}

function samplePath(path: ProjectilePath, elapsed: number): [number, number] | null {
  if (elapsed < path.startMs || elapsed > path.startMs + path.durMs) return null;
  const pts = path.pts;
  if (pts.length === 0) return null;
  if (pts.length === 1) return pts[0];
  const frac = (elapsed - path.startMs) / Math.max(1, path.durMs);
  const idx = frac * (pts.length - 1);
  const i0 = Math.floor(idx);
  const i1 = Math.min(pts.length - 1, i0 + 1);
  const t = idx - i0;
  return [pts[i0][0] + (pts[i1][0] - pts[i0][0]) * t, pts[i0][1] + (pts[i1][1] - pts[i0][1]) * t];
}

function samplePathWithAngle(
  path: ProjectilePath,
  elapsed: number,
): { x: number; y: number; rad: number } | null {
  const cur = samplePath(path, elapsed);
  if (!cur) return null;
  const prev = samplePath(path, Math.max(path.startMs, elapsed - 25)) ?? path.pts[0];
  const dx = cur[0] - prev[0];
  const dy = cur[1] - prev[1];
  const rad = Math.hypot(dx, dy) > 0.2 ? Math.atan2(dy, dx) : path.kind === "meteor" ? Math.PI / 2 : 0;
  return { x: cur[0], y: cur[1], rad };
}

function drawAimArc(
  ctx: CanvasRenderingContext2D,
  p: PhaoPlayerView,
  angle: number,
  spec: { minAngle: number; maxAngle: number },
) {
  const cx = p.x;
  const cy = p.y - CHAR_CENTER_Y;
  const r = 56;
  ctx.save();
  ctx.strokeStyle = "rgba(255, 255, 255, 0.55)";
  ctx.lineWidth = 2;

  const toCanvasRad = (deg: number) => (p.facing === 1 ? (-deg * Math.PI) / 180 : Math.PI + (deg * Math.PI) / 180);
  const aMin = toCanvasRad(spec.minAngle);
  const aMax = toCanvasRad(spec.maxAngle);
  ctx.beginPath();
  ctx.arc(cx, cy, r, Math.min(aMin, aMax), Math.max(aMin, aMax));
  ctx.stroke();

  // Current aim ray
  const curRad = toCanvasRad(angle);
  ctx.strokeStyle = "#ffc93c";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx + Math.cos(curRad) * (r + 14), cy + Math.sin(curRad) * (r + 14));
  ctx.stroke();

  // Angle label
  ctx.font = "800 14px 'Be Vietnam Pro', system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.lineWidth = 3;
  ctx.strokeStyle = "#1f1a2e";
  const lx = cx + Math.cos(curRad) * (r + 28);
  const ly = cy + Math.sin(curRad) * (r + 28);
  ctx.strokeText(`${angle}°`, lx, ly);
  ctx.fillStyle = "#ffc93c";
  ctx.fillText(`${angle}°`, lx, ly);
  ctx.restore();
}

function drawPlayerPlate(
  ctx: CanvasRenderingContext2D,
  p: PhaoPlayerView,
  x: number,
  y: number,
  active: boolean,
  isDuo: boolean,
) {
  ctx.save();
  const barW = 58;
  const barH = 7;

  // Active turn arrow
  if (active) {
    ctx.fillStyle = "#ffc93c";
    ctx.strokeStyle = "#1f1a2e";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x, y - 16);
    ctx.lineTo(x - 7, y - 27);
    ctx.lineTo(x + 7, y - 27);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  // Name
  ctx.font = "800 13px 'Be Vietnam Pro', system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.lineWidth = 3.5;
  ctx.strokeStyle = "#1f1a2e";
  const nameText = isDuo && p.team ? `[${p.team}] ${shownName(p)}` : shownName(p);
  ctx.strokeText(nameText, x, y - 4);
  ctx.fillStyle = isDuo ? (p.team === "A" ? "#ff8787" : "#74c0fc") : "#fff";
  ctx.fillText(nameText, x, y - 4);

  // HP bar
  const ratio = Math.max(0, Math.min(1, p.hp / Math.max(1, p.maxHp)));
  ctx.fillStyle = "#1f1a2e";
  ctx.fillRect(x - barW / 2 - 1.5, y + 1, barW + 3, barH + 3);
  ctx.fillStyle = "#495057";
  ctx.fillRect(x - barW / 2, y + 2.5, barW, barH);
  ctx.fillStyle = ratio > 0.45 ? "#51cf66" : ratio > 0.2 ? "#ffc93c" : "#ff5a4e";
  ctx.fillRect(x - barW / 2, y + 2.5, barW * ratio, barH);
  ctx.restore();
}

function drawMinimap(
  ctx: CanvasRenderingContext2D,
  vw: number,
  vh: number,
  v: PhaoView,
  terrainCanvas: HTMLCanvasElement | null,
  camLeft: number,
  camTop: number,
  viewW: number,
  viewH: number,
) {
  const mmW = vh < 260 ? 112 : 152;
  const mmH = vh < 260 ? 63 : 86;
  const mx = vw - mmW - 10;
  const my = 10;

  ctx.save();
  ctx.fillStyle = "rgba(31, 26, 46, 0.72)";
  ctx.strokeStyle = "#1f1a2e";
  ctx.lineWidth = 2;
  ctx.fillRect(mx, my, mmW, mmH);

  if (terrainCanvas) {
    ctx.drawImage(terrainCanvas, mx, my, mmW, mmH);
  }

  for (const p of v.players) {
    if (!p.alive || !p.charId) continue;
    const px = mx + (p.x / WORLD_W) * mmW;
    const py = my + ((p.y - 16) / WORLD_H) * mmH;
    ctx.fillStyle = p.id === v.turn ? "#ffc93c" : CHAR_ART[p.charId].color;
    ctx.strokeStyle = "#1f1a2e";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(px, py, p.id === v.turn ? 4.5 : 3.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // Camera viewport box
  ctx.strokeStyle = "#fff";
  ctx.lineWidth = 1.5;
  ctx.strokeRect(
    mx + (camLeft / WORLD_W) * mmW,
    my + (camTop / WORLD_H) * mmH,
    Math.min(mmW, (viewW / WORLD_W) * mmW),
    Math.min(mmH, (viewH / WORLD_H) * mmH),
  );

  ctx.strokeStyle = "#1f1a2e";
  ctx.lineWidth = 2;
  ctx.strokeRect(mx, my, mmW, mmH);
  ctx.restore();
}
