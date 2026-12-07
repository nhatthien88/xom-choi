import { useEffect, useRef, useState } from "react";
import type { CaNguaView } from "../../../shared/protocol.ts";
import { type GameProps, nameOf, Result, TurnBar } from "../common.tsx";
import { net } from "../net.ts";
import "./cangua.css";

const HUES = ["#ff5a4e", "#2f80ed", "#f5a623", "#17a673"];
const HUES_LIGHT = ["#ffe1de", "#dcebff", "#fff0c7", "#d4f5e7"];
const HUES_DARK = ["#c9352b", "#1b5cb8", "#c27b0c", "#0e7a52"];
const C = 40;
const BOARD = 15 * C;
const HOME = 56;

// The shared ring as [row, col] on a 15x15 grid, starting at colour 0's start cell.
const RING: [number, number][] = [];
{
  const run = (r: number, c: number, dr: number, dc: number, n: number) => {
    for (let i = 0; i < n; i++) RING.push([r + dr * i, c + dc * i]);
  };
  run(6, 1, 0, 1, 5); run(5, 6, -1, 0, 6); run(0, 7, 0, 1, 2);
  run(1, 8, 1, 0, 5); run(6, 9, 0, 1, 6); run(7, 14, 1, 0, 2);
  run(8, 13, 0, -1, 5); run(9, 8, 1, 0, 6); run(14, 7, 0, -1, 2);
  run(13, 6, -1, 0, 5); run(8, 5, 0, -1, 6); run(7, 0, -1, 0, 2);
}

// Home lanes, outermost cell first, then the cell in the middle where a horse is home.
const LANE: [number, number][][] = [
  [1, 2, 3, 4, 5, 6].map((c) => [7, c]),
  [1, 2, 3, 4, 5, 6].map((r) => [r, 7]),
  [13, 12, 11, 10, 9, 8].map((c) => [7, c]),
  [13, 12, 11, 10, 9, 8].map((r) => [r, 7]),
];

const STABLE: [number, number][] = [[0, 0], [0, 9], [9, 9], [9, 0]];
const SLOT: [number, number][] = [[1.5, 1.5], [1.5, 3.5], [3.5, 1.5], [3.5, 3.5]];

// Ring index where each colour turns into its home lane (pos 50 -> pos 51).
const TURN_IN_RING: Record<number, { color: number; angle: number }> = {
  50: { color: 0, angle: 0 },
  11: { color: 1, angle: 90 },
  24: { color: 2, angle: 180 },
  37: { color: 3, angle: 270 },
};

// Selected ring indices to show subtle clockwise direction chevrons.
const RING_ARROWS = new Set([3, 7, 16, 20, 29, 33, 42, 46]);

// Offsets from board center (300, 300) for the 4 finished horses in colour 0's left triangle.
const BASE_HOME_OFFSETS: [number, number][] = [
  [-46, -22],
  [-46, 22],
  [-30, -9],
  [-30, 9],
];

function homePx(color: number, h: number): [number, number] {
  const [dx, dy] = BASE_HOME_OFFSETS[h];
  const cx = 7.5 * C;
  const cy = 7.5 * C;
  if (color === 0) return [cx + dx, cy + dy];
  if (color === 1) return [cx - dy, cy + dx];
  if (color === 2) return [cx - dx, cy - dy];
  return [cx + dy, cy - dx];
}

function spotPx(color: number, pos: number, h: number): [number, number] {
  if (pos < 0) {
    const r = STABLE[color][0] + SLOT[h][0];
    const c = STABLE[color][1] + SLOT[h][1];
    return [(c + 0.5) * C, (r + 0.5) * C];
  }
  if (pos <= 50) {
    const [r, c] = RING[(color * 13 + pos) % 52];
    return [(c + 0.5) * C, (r + 0.5) * C];
  }
  if (pos === HOME) return homePx(color, h);
  const [r, c] = LANE[color][pos - 51];
  return [(c + 0.5) * C, (r + 0.5) * C];
}

function ringAngle(i: number): number {
  const [r1, c1] = RING[i];
  const [r2, c2] = RING[(i + 1) % 52];
  return (Math.atan2(r2 - r1, c2 - c1) * 180) / Math.PI;
}

const PIPS: Record<number, [number, number][]> = {
  1: [[1, 1]],
  2: [[0, 0], [2, 2]],
  3: [[0, 0], [1, 1], [2, 2]],
  4: [[0, 0], [0, 2], [2, 0], [2, 2]],
  5: [[0, 0], [0, 2], [1, 1], [2, 0], [2, 2]],
  6: [[0, 0], [0, 2], [1, 0], [1, 2], [2, 0], [2, 2]],
};

function Die({ n, roll }: { n: number; roll: number }) {
  const isSix = n === 6;
  return (
    <div className="cangua-die-wrap">
      <svg key={roll} viewBox="0 0 64 64" className={`cangua-die ${isSix ? "is-six" : ""}`} aria-label={`Xúc xắc ${n}`}>
        <rect x="4" y="6" width="56" height="56" rx="13" fill="#1f1a2e" />
        <rect x="4" y="3" width="56" height="55" rx="13" fill={isSix ? "#fff3b0" : "#ffffff"} stroke="#1f1a2e" strokeWidth="3" />
        <rect x="9" y="8" width="46" height="45" rx="9" fill="none" stroke="rgba(255,255,255,0.7)" strokeWidth="2" />
        {PIPS[n].map(([r, c], i) => (
          <circle
            key={i}
            cx={18 + c * 14}
            cy={16.5 + r * 14}
            r={n === 1 ? 6.5 : 5}
            fill={n === 1 || n === 4 ? "#ff5a4e" : "#1f1a2e"}
          />
        ))}
      </svg>
    </div>
  );
}

function HorseIcon({ color }: { color: number }) {
  return (
    <svg viewBox="-14 -19 28 32" aria-hidden="true">
      <path
        d="M -9 10 C -10 5, -7 2, -5 1 L -5 -1 C -8 -3, -8 -9, -4 -13 L -3 -17 L 1 -14 C 5 -14, 10 -10, 10 -5 C 10 -3, 8 -2, 6 -3 L 3 -5 C 2 -3, 4 0, 5 1 C 7 2, 10 5, 9 10 Z"
        fill={HUES[color]}
        stroke="#1f1a2e"
        strokeWidth="2.2"
        strokeLinejoin="round"
      />
      <circle cx="3.5" cy="-10" r="1.4" fill="#1f1a2e" />
    </svg>
  );
}

function HorsePiece({ color, h, home, can }: { color: number; h: number; home: boolean; can: boolean }) {
  const hue = HUES[color];
  const dark = HUES_DARK[color];
  const scale = home ? 0.58 : 1;
  return (
    <g transform={scale === 1 ? undefined : `scale(${scale})`}>
      {can && (
        <>
          <circle cx="0" cy="7" r="17" className="cangua-halo" stroke="#ffffff" />
          <circle cx="0" cy="7" r="14.5" className="cangua-halo" stroke={hue} />
        </>
      )}
      <ellipse cx="0" cy="11.5" rx="11.5" ry="4.5" fill="rgba(31,26,46,0.22)" />
      <g className="cangua-horse-body">
        <path
          d="M -10 10 C -11 5, -8 2, -6 1 L -6 -1 C -9 -3, -9 -9, -5 -13 L -4 -17 L 0 -14 C 5 -14, 10 -10, 10 -5 C 10 -3, 8 -2, 6 -3 L 3 -5 C 2 -3, 4 0, 6 1 C 8 2, 11 5, 10 10 Z"
          fill={hue}
          stroke="#1f1a2e"
          strokeWidth="2.2"
          strokeLinejoin="round"
        />
        <path d="M -9 9.2 L 9 9.2 L 8.2 6.2 L -8.2 6.2 Z" fill={dark} opacity="0.55" />
        <path
          d="M -5.5 -2.5 C -6.5 -6, -5.5 -10, -2.5 -12.5"
          fill="none"
          stroke="rgba(255,255,255,0.65)"
          strokeWidth="1.7"
          strokeLinecap="round"
        />
        <circle cx="3.8" cy="-10.2" r="1.4" fill="#1f1a2e" />
        {!home && (
          <>
            <circle cx="0" cy="3.5" r="7.2" fill="#fffaf0" stroke="#1f1a2e" strokeWidth="1.6" />
            <text y="7.5" className="cangua-horse-num">
              {h + 1}
            </text>
          </>
        )}
      </g>
    </g>
  );
}

interface AnimState {
  seat: number;
  h: number;
  pos: number;
  hopKey: number;
  long?: boolean;
  holdKicked: { seat: number; h: number; pos: number }[];
}

interface BannerState {
  id: number;
  kind: "out" | "six" | "kick" | "home";
  text: string;
}

export function CaNgua({ view, room, me }: GameProps<CaNguaView>) {
  const seat = view.order.indexOf(view.turn);
  const mySeat = view.order.indexOf(me);
  const myTurn = view.turn === me && !view.result;

  const [previewH, setPreviewH] = useState<number | null>(null);
  const [anim, setAnim] = useState<AnimState | null>(null);
  const [banner, setBanner] = useState<BannerState | null>(null);

  const lastPointerTouch = useRef(false);
  const lastMoveN = useRef<number>(view.lastMove?.n ?? 0);
  const lastRollN = useRef<number>(view.lastRoll?.n ?? 0);
  const prevHorses = useRef<number[][]>(view.horses.map((hs) => [...hs]));
  const bannerSeq = useRef(0);

  // Reset hovered/selected preview when leaving move phase or turn changes.
  useEffect(() => {
    if (!myTurn || view.phase !== "move") setPreviewH(null);
  }, [myTurn, view.phase, view.turn, view.lastRoll?.n]);

  // Step-by-step hop animation & floating event banner on new moves.
  useEffect(() => {
    const m = view.lastMove;
    const prev = prevHorses.current;
    prevHorses.current = view.horses.map((hs) => [...hs]);

    if (!m) {
      lastMoveN.current = 0;
      setAnim(null);
      setBanner(null);
      return;
    }
    if (m.n < lastMoveN.current) lastMoveN.current = 0;
    if (m.n <= lastMoveN.current) return;
    lastMoveN.current = m.n;

    const actor = view.order[m.seat] === me ? "Bạn" : nameOf(room, view.order[m.seat]);
    const extraSuffix = m.extraTurn ? " (+ thêm lượt)" : "";

    let nextBanner: Omit<BannerState, "id"> | null = null;
    if (m.kicked.length > 0) {
      const victims = [...new Set(m.kicked.map((k) => (view.order[k.seat] === me ? "bạn" : nameOf(room, view.order[k.seat]))))].join(", ");
      nextBanner = { kind: "kick", text: `${actor} đá ngựa của ${victims} về chuồng!${extraSuffix}` };
    } else if (m.to === HOME) {
      const done = view.horses[m.seat].filter((p) => p === HOME).length;
      nextBanner = { kind: "home", text: `${actor} đưa ngựa #${m.h + 1} về đích! (${done}/4)${extraSuffix}` };
    } else if (m.from < 0 && m.to === 0) {
      nextBanner = { kind: "out", text: `${actor} ra quân ngựa #${m.h + 1}!${extraSuffix}` };
    } else if (m.extraTurn) {
      nextBanner = { kind: "six", text: `${actor} đổ 6 — được thêm lượt!` };
    }

    if (nextBanner) {
      const id = ++bannerSeq.current;
      setBanner({ id, ...nextBanner });
    }

    const holdKicked = m.kicked
      .map((k) => ({ seat: k.seat, h: k.h, pos: prev[k.seat]?.[k.h] ?? -1 }))
      .filter((k) => k.pos >= 0);

    const timers: ReturnType<typeof setTimeout>[] = [];
    if (m.from < 0 && m.to === 0) {
      setAnim({ seat: m.seat, h: m.h, pos: m.from, hopKey: 0, long: true, holdKicked });
      timers.push(
        setTimeout(() => setAnim({ seat: m.seat, h: m.h, pos: 0, hopKey: 1, long: true, holdKicked: [] }), 20),
        setTimeout(() => setAnim(null), 260),
      );
    } else if (m.from >= 0 && m.to > m.from) {
      const steps: number[] = [];
      for (let p = m.from + 1; p <= m.to; p++) steps.push(p);
      setAnim({ seat: m.seat, h: m.h, pos: m.from, hopKey: 0, holdKicked });
      steps.forEach((pos, idx) => {
        const isLast = idx === steps.length - 1;
        timers.push(
          setTimeout(() => {
            setAnim({
              seat: m.seat,
              h: m.h,
              pos,
              hopKey: idx + 1,
              holdKicked: isLast ? [] : holdKicked,
            });
          }, 20 + idx * 115),
        );
      });
      timers.push(setTimeout(() => setAnim(null), 20 + steps.length * 115 + 40));
    }

    return () => {
      for (const t of timers) clearTimeout(t);
    };
  }, [view.lastMove?.n]);

  // Show extra-turn banner when rolling a 6 with no legal moves (auto extra turn).
  useEffect(() => {
    const r = view.lastRoll;
    if (!r) {
      lastRollN.current = 0;
      return;
    }
    if (r.n < lastRollN.current) lastRollN.current = 0;
    if (r.n <= lastRollN.current) return;
    lastRollN.current = r.n;
    if (r.die === 6 && view.phase === "roll" && !view.result) {
      const actor = r.by === me ? "Bạn" : nameOf(room, r.by);
      const id = ++bannerSeq.current;
      setBanner({ id, kind: "six", text: `${actor} đổ 6 — được thêm lượt!` });
    }
  }, [view.lastRoll?.n, view.phase, view.result]);

  // Auto-hide floating banner after 2.6s.
  useEffect(() => {
    if (!banner) return;
    const t = setTimeout(() => setBanner((cur) => (cur?.id === banner.id ? null : cur)), 2600);
    return () => clearTimeout(t);
  }, [banner?.id]);

  // Determine active preview horse (server-computed destination in view.targets).
  const activePreview =
    myTurn && view.phase === "move"
      ? previewH !== null && view.legal.includes(previewH)
        ? previewH
        : view.legal.length === 1
          ? view.legal[0]
          : null
      : null;

  const previewTarget = activePreview !== null ? view.targets?.[activePreview] : undefined;
  const previewPathPoints = (() => {
    if (activePreview === null || !previewTarget || mySeat < 0) return null;
    const color = view.colors[mySeat];
    const from = view.horses[mySeat][activePreview];
    const pts: [number, number][] = [spotPx(color, from, activePreview)];
    if (from < 0) {
      pts.push(spotPx(color, previewTarget.to, activePreview));
    } else {
      for (let p = from + 1; p <= previewTarget.to; p++) {
        pts.push(spotPx(color, p, activePreview));
      }
    }
    return pts.map(([x, y]) => `${x},${y}`).join(" ");
  })();

  const handleHorseClick = (h: number) => {
    if (lastPointerTouch.current && view.legal.length > 1 && previewH !== h) {
      setPreviewH(h);
      return;
    }
    setPreviewH(null);
    net.act({ k: "move", h });
  };

  // Render horses with legal & currently animated horses on top so they're easy to see/tap.
  const horseItems = view.horses.flatMap((hs, i) =>
    hs.map((actualPos, h) => {
      const isAnim = anim?.seat === i && anim.h === h;
      const held = anim?.holdKicked.find((k) => k.seat === i && k.h === h);
      const pos = isAnim ? anim.pos : held ? held.pos : actualPos;
      const can = myTurn && view.phase === "move" && view.order[i] === me && view.legal.includes(h);
      const selected = can && activePreview === h;
      const z = isAnim ? 3 : selected ? 2 : can ? 1 : 0;
      return { i, h, pos, can, selected, isAnim, hopKey: isAnim ? anim.hopKey : 0, long: isAnim ? !!anim.long : false, z };
    }),
  );
  horseItems.sort((a, b) => a.z - b.z);

  return (
    <div className="cangua">
      {!view.result && (
        <TurnBar room={room} me={me} turn={view.turn} color={HUES[view.colors[seat]]}>
          <span className="muted">{view.phase === "roll" ? "đổ xúc xắc" : "chọn ngựa để đi"}</span>
        </TurnBar>
      )}

      {/* Player progress cards */}
      <div className="cangua-players">
        {view.order.map((pid, i) => {
          const color = view.colors[i];
          const done = view.horses[i].filter((p) => p === HOME).length;
          const isTurn = !view.result && view.turn === pid;
          const player = room.players.find((p) => p.id === pid);
          const off = player ? !player.online : false;
          return (
            <div key={pid} className={`cangua-pcard ${isTurn ? "turn" : ""} ${off ? "off" : ""}`}>
              <span className="cangua-pcolor" style={{ background: HUES_LIGHT[color] }}>
                <HorseIcon color={color} />
              </span>
              <div className="cangua-pinfo">
                <div className="cangua-pname">
                  {nameOf(room, pid)}
                  {pid === me && <i> (bạn)</i>}
                </div>
                <div className="cangua-pmeta">
                  <span className="cangua-pips" aria-label={`Đã về đích ${done} trên 4 ngựa`}>
                    {[0, 1, 2, 3].map((k) => (
                      <span
                        key={k}
                        className="cangua-pip"
                        style={k < done ? { background: HUES[color] } : undefined}
                      />
                    ))}
                  </span>
                  <span className="cangua-pcount">{done}/4</span>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Board */}
      <div className="cangua-boardwrap">
        {banner && (
          <div key={banner.id} className={`cangua-banner is-${banner.kind}`} role="status">
            {banner.text}
          </div>
        )}
        <svg viewBox={`0 0 ${BOARD} ${BOARD}`} className="cangua-board">
          <rect x="2" y="2" width={BOARD - 4} height={BOARD - 4} rx="22" className="bg" />

          {/* 4 Stables with 4 clear parking slots */}
          {STABLE.map(([r, c], color) => {
            const seatIdx = view.colors.indexOf(color);
            const active = seatIdx >= 0;
            const ownerName = active ? nameOf(room, view.order[seatIdx]) : "";
            const isTurnStable = active && !view.result && view.order[seatIdx] === view.turn;
            return (
              <g key={color} opacity={active ? 1 : 0.28}>
                <rect
                  x={c * C + 8}
                  y={r * C + 8}
                  width={6 * C - 16}
                  height={6 * C - 16}
                  rx="20"
                  fill={HUES[color]}
                  stroke="#1f1a2e"
                  strokeWidth={isTurnStable ? 3.5 : 2.5}
                />
                <rect
                  x={c * C + 28}
                  y={r * C + 36}
                  width={6 * C - 56}
                  height={6 * C - 64}
                  rx="14"
                  fill="#fffaf0"
                  stroke="#1f1a2e"
                  strokeWidth="2"
                />
                {active && (
                  <text x={(c + 3) * C} y={r * C + 27} className="owner">
                    {ownerName.length > 14 ? `${ownerName.slice(0, 13)}…` : ownerName}
                  </text>
                )}
                {SLOT.map(([sr, sc], sIdx) => {
                  const sx = (c + sc + 0.5) * C;
                  const sy = (r + sr + 0.5) * C;
                  return (
                    <g key={sIdx}>
                      <circle
                        cx={sx}
                        cy={sy}
                        r="17"
                        fill={HUES_LIGHT[color]}
                        stroke={HUES[color]}
                        strokeWidth="2"
                        strokeDasharray="4 3"
                      />
                      <text x={sx} y={sy + 4} className="slot-num">
                        {sIdx + 1}
                      </text>
                    </g>
                  );
                })}
              </g>
            );
          })}

          {/* 52 shared ring cells */}
          {RING.map(([r, c], i) => {
            const cx = (c + 0.5) * C;
            const cy = (r + 0.5) * C;
            const isStart = i % 13 === 0;
            const startColor = isStart ? i / 13 : -1;
            const turnIn = TURN_IN_RING[i];
            const angle = ringAngle(i);
            return (
              <g key={i}>
                <rect
                  x={c * C + 2}
                  y={r * C + 2}
                  width={C - 4}
                  height={C - 4}
                  rx="8"
                  className="cell"
                  style={
                    isStart
                      ? { fill: HUES[startColor] }
                      : turnIn
                        ? { fill: HUES_LIGHT[turnIn.color] }
                        : undefined
                  }
                />
                {isStart && (
                  <g transform={`translate(${cx}, ${cy})`}>
                    {/* Star badge marking the colour's start cell */}
                    <path
                      d="M 0 -10 L 2.9 -3.6 L 9.8 -3.1 L 4.5 1.4 L 6.1 8.2 L 0 4.6 L -6.1 8.2 L -4.5 1.4 L -9.8 -3.1 L -2.9 -3.6 Z"
                      fill="#fffaf0"
                      stroke="#1f1a2e"
                      strokeWidth="1.3"
                      strokeLinejoin="round"
                    />
                    {/* Small directional indicator toward track direction */}
                    <g transform={`rotate(${angle}) translate(13.5, 0)`}>
                      <path d="M -2.5 -3.5 L 2.5 0 L -2.5 3.5 Z" fill="#1f1a2e" />
                    </g>
                  </g>
                )}
                {turnIn && (
                  <g transform={`translate(${cx}, ${cy}) rotate(${turnIn.angle})`}>
                    <path
                      d="M -8 0 L 5 0 M 1 -5.5 L 7.5 0 L 1 5.5"
                      fill="none"
                      stroke={HUES[turnIn.color]}
                      strokeWidth="3.2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </g>
                )}
                {RING_ARROWS.has(i) && (
                  <g transform={`translate(${cx}, ${cy}) rotate(${angle})`} opacity="0.32">
                    <path
                      d="M -3 -5 L 3.5 0 L -3 5"
                      fill="none"
                      stroke="#1f1a2e"
                      strokeWidth="2.4"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </g>
                )}
              </g>
            );
          })}

          {/* 4 Home lanes (5 cells each leading into the center finish triangles) */}
          {LANE.map((cells, color) =>
            cells.slice(0, 5).map(([r, c], idx) => (
              <g key={`${color}-${idx}`}>
                <rect
                  x={c * C + 2}
                  y={r * C + 2}
                  width={C - 4}
                  height={C - 4}
                  rx="8"
                  fill={HUES[color]}
                  fillOpacity={0.32 + idx * 0.13}
                  stroke="#1f1a2e"
                  strokeWidth="1.6"
                />
                <text x={(c + 0.5) * C} y={(r + 0.5) * C + 4} className="lane-num">
                  {idx + 1}
                </text>
              </g>
            )),
          )}

          {/* Traditional 4-triangle finish center with trophy */}
          <g>
            <polygon points={`${6 * C},${6 * C} ${7.5 * C},${7.5 * C} ${6 * C},${9 * C}`} fill={HUES[0]} stroke="#1f1a2e" strokeWidth="2.2" />
            <polygon points={`${6 * C},${6 * C} ${9 * C},${6 * C} ${7.5 * C},${7.5 * C}`} fill={HUES[1]} stroke="#1f1a2e" strokeWidth="2.2" />
            <polygon points={`${9 * C},${6 * C} ${9 * C},${9 * C} ${7.5 * C},${7.5 * C}`} fill={HUES[2]} stroke="#1f1a2e" strokeWidth="2.2" />
            <polygon points={`${6 * C},${9 * C} ${7.5 * C},${7.5 * C} ${9 * C},${9 * C}`} fill={HUES[3]} stroke="#1f1a2e" strokeWidth="2.2" />
            <rect x={6 * C} y={6 * C} width={3 * C} height={3 * C} fill="none" stroke="#1f1a2e" strokeWidth="2.6" />
            <circle cx={7.5 * C} cy={7.5 * C} r="18" fill="#ffc93c" stroke="#1f1a2e" strokeWidth="2.4" />
            {/* Trophy emblem */}
            <g transform={`translate(${7.5 * C}, ${7.5 * C})`}>
              <path
                d="M -6 -7 L 6 -7 L 5 0 C 4.5 3.2, 2.5 5, 0 5 C -2.5 5, -4.5 3.2, -5 0 Z"
                fill="#fffaf0"
                stroke="#1f1a2e"
                strokeWidth="1.7"
                strokeLinejoin="round"
              />
              <path d="M -6 -5 C -10 -5, -10 0, -5 0 M 6 -5 C 10 -5, 10 0, 5 0" fill="none" stroke="#1f1a2e" strokeWidth="1.6" strokeLinecap="round" />
              <path d="M 0 5 L 0 8.5 M -4.5 8.5 L 4.5 8.5" stroke="#1f1a2e" strokeWidth="1.9" strokeLinecap="round" />
            </g>
          </g>

          {/* Server-calculated destination preview path & target ring */}
          {previewPathPoints && previewTarget && activePreview !== null && mySeat >= 0 && (
            <g>
              <polyline
                points={previewPathPoints}
                className="cangua-preview-path"
                stroke={previewTarget.kick ? "#ff5a4e" : HUES[view.colors[mySeat]]}
              />
              {(() => {
                const [tx, ty] = spotPx(view.colors[mySeat], previewTarget.to, activePreview);
                const ringColor = previewTarget.kick ? "#ff5a4e" : HUES[view.colors[mySeat]];
                return (
                  <g
                    className="cangua-target"
                    transform={`translate(${tx}, ${ty})`}
                    onClick={() => {
                      setPreviewH(null);
                      net.act({ k: "move", h: activePreview });
                    }}
                  >
                    <circle
                      r="16"
                      className="cangua-target-ring"
                      fill={previewTarget.kick ? "rgba(255,90,78,0.28)" : "rgba(255,201,60,0.42)"}
                      stroke={ringColor}
                      strokeWidth="3.2"
                    />
                    <circle r="5" fill={ringColor} stroke="#1f1a2e" strokeWidth="1.6" />
                    {previewTarget.kick && (
                      <g transform="translate(0, -24)">
                        <rect x="-17" y="-9" width="34" height="17" rx="8.5" fill="#ff5a4e" stroke="#1f1a2e" strokeWidth="1.8" />
                        <text y="3.5" className="cangua-kick-tag">
                          ĐÁ!
                        </text>
                      </g>
                    )}
                  </g>
                );
              })()}
            </g>
          )}

          {/* Horses */}
          {horseItems.map(({ i, h, pos, can, selected, isAnim, hopKey, long }) => {
            const color = view.colors[i];
            const [x, y] = spotPx(color, pos, h);
            return (
              <g
                key={`${i}-${h}`}
                className={`cangua-horse ${can ? "can" : ""} ${selected ? "selected" : ""} ${long ? "long" : ""} ${isAnim && !long ? "hop" : ""}`}
                style={{ transform: `translate(${x}px, ${y}px)` }}
                onPointerDown={can ? (e) => { lastPointerTouch.current = e.pointerType === "touch"; } : undefined}
                onMouseEnter={can ? () => setPreviewH(h) : undefined}
                onMouseLeave={can ? () => setPreviewH((cur) => (cur === h ? null : cur)) : undefined}
                onClick={can ? () => handleHorseClick(h) : undefined}
              >
                <g key={hopKey}>
                  <HorsePiece color={color} h={h} home={pos === HOME} can={can} />
                </g>
              </g>
            );
          })}
        </svg>

        {view.result && (
          <div className="overlay">
            <Result result={view.result} room={room} me={me} />
          </div>
        )}
      </div>

      {/* Dice & turn action bar */}
      {!view.result && (
        <div className="cangua-dierow">
          {view.lastRoll && (
            <>
              <Die n={view.lastRoll.die} roll={view.lastRoll.n} />
              <div className="cangua-roll-info">
                <div className="cangua-roll-main">
                  {view.lastRoll.by === me ? "Bạn" : nameOf(room, view.lastRoll.by)} đổ được <strong>{view.lastRoll.die}</strong>
                  {view.lastRoll.die === 6 && <span className="cangua-six-pill">+1 lượt</span>}
                </div>
                {myTurn && view.phase === "move" && (
                  <div className="cangua-roll-sub">
                    {activePreview !== null && previewTarget
                      ? previewTarget.kick
                        ? `Ngựa #${activePreview + 1} sẽ đá ngựa đối thủ về chuồng!`
                        : previewTarget.to === HOME
                          ? `Ngựa #${activePreview + 1} sẽ về đích!`
                          : `Bấm ngựa #${activePreview + 1} hoặc ô đích để đi.`
                      : "Rê chuột hoặc chạm vào ngựa nhấp nháy để xem ô đích."}
                  </div>
                )}
              </div>
            </>
          )}
          {myTurn && view.phase === "roll" && (
            <button className="btn primary big" onClick={() => net.act({ k: "roll" })}>
              Đổ xúc xắc
            </button>
          )}
          {myTurn && view.phase === "move" && !view.lastRoll && (
            <span className="cangua-roll-main">Chọn con ngựa đang nhấp nháy.</span>
          )}
        </div>
      )}

      <p className="cangua-hint">
        Đổ 1 hoặc 6 để ra quân · Đổ 6 được thêm lượt · Đứng trúng ô đối thủ sẽ đá về chuồng.
      </p>
    </div>
  );
}
