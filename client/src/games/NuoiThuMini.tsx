import { useEffect, useRef } from "react";
import type { CatchView, MemoryView, Species } from "../../../server/games/nuoithu.ts";
import type { RoomInfo } from "../../../shared/protocol.ts";
import { COLORS, nameOf } from "../common.tsx";
import { net } from "../net.ts";
import { FoodArt, INK, Ico, Pet, Place } from "./NuoiThuArt.tsx";

const FOODS = ["ca", "carot", "banh"] as const;
const FLOOR_Y = 236;
const TOY_NAME = ["quả bóng", "vịt cao su", "cuộn len", "khối gỗ", "con diều", "gấu bông"];

export function CatchGame({ mini, order, room, me, species, stage }: { mini: CatchView; order: string[]; room: RoomInfo; me: string; species: Species; stage: number }) {
  // The server clock, taken from the message that arrived with the least delay.
  const base = useRef<number | null>(null);
  const off = performance.now() - mini.now;
  if (base.current === null || off < base.current) base.current = off;
  const now = performance.now() - base.current;
  // When each item was first drawn, so its fall keeps one timing however often we render.
  const delays = useRef(new Map<number, number>());
  const sent = useRef(0);
  const target = useRef(mini.bowls[me]?.to ?? 0.5);
  const playing = order.includes(me);

  const later = useRef(0);
  const aim = (x: number) => {
    target.current = Math.max(0, Math.min(1, x));
    clearTimeout(later.current);
    const wait = 50 - (performance.now() - sent.current);
    // The last position of a quick swipe is still sent, a moment later.
    if (wait > 0) return void (later.current = window.setTimeout(() => aim(target.current), wait));
    sent.current = performance.now();
    net.act({ k: "bowl", x: target.current });
  };
  useEffect(() => () => clearTimeout(later.current), []);
  useEffect(() => {
    if (!playing) return;
    const key = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement) return;
      if (e.key === "ArrowLeft") aim(target.current - 0.12);
      else if (e.key === "ArrowRight") aim(target.current + 0.12);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [playing]);

  const point = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!playing) return;
    const r = e.currentTarget.getBoundingClientRect();
    aim((e.clientX - r.left) / r.width);
  };

  return (
    <svg viewBox="0 0 400 300" preserveAspectRatio="xMidYMid slice" className="nuoithu-room nuoithu-catch" stroke={INK} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" onPointerDown={point} onPointerMove={point}>
      <rect x="0" y="0" width="400" height="300" fill="#cfe4ff" stroke="none" />
      <path d="M40 60a12 12 0 0 1 4-23 16 16 0 0 1 30 1 11 11 0 0 1 2 22zM290 96a10 10 0 0 1 3-19 13 13 0 0 1 25 1 9 9 0 0 1 2 18z" fill="#fff" strokeWidth="2.5" />
      <path d="M0 262c80-22 320-22 400 0v38H0z" fill="#c9f5dc" />
      <ellipse cx="200" cy="200" rx="70" ry="14" fill="#fff" strokeWidth="2.5" />
      <svg x="155" y="98" width="90" height="101" viewBox="0 -34 200 224" overflow="visible">
        <Pet species={species} stage={stage} mood="happy" />
      </svg>
      {mini.items.map((it) => {
        if (!delays.current.has(it.id)) delays.current.set(it.id, Math.round(it.t - now));
        const landed = it.by !== undefined;
        return (
          <g key={it.id} transform={`translate(${it.x * 400} 0)`}>
            <g className={`nuoithu-fall ${landed ? (it.by ? "caught" : "missed") : ""}`} style={{ animationDuration: `${mini.fall}ms`, animationDelay: `${delays.current.get(it.id)}ms` }}>
              {it.bad ? (
                <g transform="translate(0 -22)">
                  <path d="M-9 -6c-6 12 0 24 12 26 6-2 6-8 0-10-6-4-6-10-4-16z" fill="#ff7a6b" />
                  <path d="M-4 -8c0-5 3-8 8-8" fill="none" stroke="#6fbf8e" strokeWidth="4" />
                </g>
              ) : (
                <Place x={0} y={-22} size={34}><FoodArt food={FOODS[it.id % 3]} /></Place>
              )}
            </g>
            {it.by && <text className={`nuoithu-plus ${it.bad ? "bad" : ""}`} x="0" y={FLOOR_Y - 34} textAnchor="middle" stroke="none">{it.bad ? "-1" : "+1"}</text>}
          </g>
        );
      })}
      {order.map((id, i) => {
        const b = mini.bowls[id];
        if (!b) return null;
        return (
          <g key={id} className="nuoithu-bowl" style={{ transform: `translateX(${b.x * 400}px)` }}>
            <path d={`M-40 ${FLOOR_Y - 14}h80c0 20-16 32-40 32s-40-12-40-32z`} fill={COLORS[i % COLORS.length]} />
            <path d={`M-40 ${FLOOR_Y - 14}h80`} strokeWidth="6" />
            <text x="0" y={FLOOR_Y + 12} textAnchor="middle" className="nuoithu-bowlname" stroke="none">{id === me ? "Bạn" : [...nameOf(room, id)].slice(0, 6).join("")}</text>
            {id === me && <path d={`M-7 ${FLOOR_Y + 30}l7-8 7 8z`} fill="#fff" strokeWidth="2.5" />}
          </g>
        );
      })}
    </svg>
  );
}

export function MemoryGame({ mini, order, me, canPlay }: { mini: MemoryView; order: string[]; me: string; canPlay: boolean }) {
  const mine = mini.turn === me && canPlay;
  return (
    <div className={`nuoithu-memory ${mine ? "mine" : ""}`}>
      {mini.cards.map((face, i) => {
        const owner = mini.matched[i];
        return (
          <button
            key={i}
            className={`nuoithu-mcard ${face !== null ? "up" : ""} ${owner ? "done" : ""}`}
            style={owner ? { borderColor: COLORS[order.indexOf(owner) % COLORS.length] } : undefined}
            disabled={!mine || face !== null}
            aria-label={face !== null ? `Thẻ ${i + 1}: ${TOY_NAME[face]}` : `Thẻ ${i + 1}, đang úp`}
            onClick={() => net.act({ k: "flip", i })}
          >
            <span className="nuoithu-mback" />
            <span className="nuoithu-mface">{face !== null && <Ico.Toy t={face} />}</span>
          </button>
        );
      })}
    </div>
  );
}
