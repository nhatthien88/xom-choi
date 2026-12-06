import type { ReactNode } from "react";
import type { Action, EndingId, EventId, Food, Species, Stat } from "../../../server/games/nuoithu.ts";

export const INK = "#5b4636";
export type Mood = "happy" | "normal" | "sad" | "sleep" | "eat" | "sick" | "love" | "pout";

const PAL: Record<Species, { body: string; belly: string; ear: string; mark: string }> = {
  meo: { body: "#ffd3a1", belly: "#fff4e3", ear: "#ffc9de", mark: "#f3ad66" },
  tho: { body: "#fffaf6", belly: "#ffffff", ear: "#ffc9de", mark: "#ffdbe8" },
  khunglong: { body: "#b8ebcd", belly: "#fff0b8", ear: "#ffd9c2", mark: "#8fd9b0" },
};

const MIRROR = "translate(200 0) scale(-1 1)";

function Eye({ x, mood, r, flip }: { x: number; mood: Mood; r: number; flip: boolean }) {
  const side = flip ? -1 : 1;
  return (
    <g transform={`translate(${x} 88)`}>
      {(mood === "normal" || mood === "eat" || mood === "sad" || mood === "pout") && (
        <g className="nuoithu-eye">
          <circle r={mood === "sad" ? r * 0.88 : r} fill={INK} stroke="none" />
          <circle cx={mood === "pout" ? side * r * 0.3 : -r * 0.3} cy={-r * 0.35} r={r * 0.34} fill="#fff" stroke="none" />
          <circle cx={r * 0.38} cy={r * 0.34} r={r * 0.16} fill="#fff" stroke="none" />
        </g>
      )}
      {mood === "happy" && <path d={`M${-r} 3 Q0 ${-r * 1.3} ${r} 3`} fill="none" />}
      {mood === "sleep" && <path d={`M${-r} -2 Q0 ${r * 0.8} ${r} -2`} fill="none" />}
      {mood === "sick" && <path d={`M${-side * 7} -6 L${side * 5} 0 L${-side * 7} 6`} fill="none" />}
      {mood === "love" && <path className="nuoithu-beat" d="M0 8 C-13 -2 -7 -12 0 -4 C7 -12 13 -2 0 8Z" fill="#ff7fa5" />}
      {mood === "sad" && <path d={`M${-side * 10} ${-r - 3} L${side * 7} ${-r - 9}`} fill="none" />}
      {mood === "pout" && <path d={`M${-side * 10} ${-r - 8} L${side * 8} ${-r - 2}`} fill="none" />}
    </g>
  );
}

export interface PetProps {
  species: Species;
  stage: number;
  mood?: Mood;
  dirty?: boolean;
  hungry?: boolean;
  tired?: boolean;
  /** A little too well fed. */
  round?: boolean;
}

/** The pet, drawn in a 200x224 box that starts at y = -34; its feet rest on y = 188. */
export function Pet({ species, stage, mood = "normal", dirty, hungry, tired, round }: PetProps) {
  const c = PAL[species];
  const k = [0.74, 0.88, 1][stage] ?? 1;
  const sb = [0.78, 0.9, 1][stage] ?? 1;
  const r = [11.5, 10.5, 9.5][stage] ?? 9.5;
  const headY = (1 - sb) * 56;
  const open = mood === "happy" || mood === "love";
  const down = mood === "sad" || mood === "sick" || mood === "pout";
  return (
    <g className={`nuoithu-pet m-${mood} sp-${species}`} transform={`translate(100 188) scale(${k * (round ? 1.12 : 1)} ${k}) translate(-100 -188)`} stroke={INK} strokeWidth={4 / k} strokeLinecap="round" strokeLinejoin="round">
      <ellipse cx="100" cy="189" rx="52" ry="7" fill={INK} opacity=".13" stroke="none" />
      <g className="nuoithu-breathe">
        {species === "meo" && <path className="nuoithu-tail" d="M134 170 Q176 174 170 140 Q168 128 158 132" fill="none" stroke={INK} strokeWidth={19 / k} />}
        {species === "meo" && <path className="nuoithu-tail" d="M134 170 Q176 174 170 140 Q168 128 158 132" fill="none" stroke={c.body} strokeWidth={11 / k} />}
        {species === "tho" && <circle cx="140" cy="168" r="11" fill={c.belly} />}
        {species === "khunglong" && <path className="nuoithu-tail" d="M128 148 Q172 146 184 172 Q156 190 126 178 Z" fill={c.body} />}
        <g transform={`translate(100 186) scale(${sb}) translate(-100 -186)`}>
          <ellipse cx="80" cy="182" rx="15" ry="8" fill={c.body} />
          <ellipse cx="120" cy="182" rx="15" ry="8" fill={c.body} />
          <ellipse cx="100" cy="150" rx="41" ry="36" fill={c.body} />
          <ellipse cx="100" cy="155" rx="25" ry="24" fill={c.belly} stroke="none" />
          <g className="nuoithu-arm l"><ellipse cx="63" cy="148" rx="9" ry="14" fill={c.body} transform="rotate(24 63 148)" /></g>
          <g className="nuoithu-arm r"><ellipse cx="137" cy="148" rx="9" ry="14" fill={c.body} transform="rotate(-24 137 148)" /></g>
          {dirty && <path d="M78 164 q6 -8 13 -2 q4 7 -4 9 q-9 1 -9 -7z M116 138 q6 -3 8 3 q-1 6 -7 4 q-4 -3 -1 -7z" fill="#a98467" opacity=".6" stroke="none" />}
          {hungry && <path className="nuoithu-rumble" d="M148 140 q4 -5 8 0 q4 5 8 0 M150 152 q3 -4 6 0 q3 4 6 0" fill="none" strokeWidth={3 / k} />}
        </g>
        <g transform={`translate(0 ${headY})`}>
          <g className={`nuoithu-ears ${down ? "down" : ""}`}>
            {species === "meo" && [0, 1].map((i) => (
              <g key={i} transform={i ? MIRROR : undefined}>
                <path d="M50 68 Q39 28 49 20 Q56 15 86 42 Z" fill={c.body} />
                <path d="M56 54 Q50 35 54 31 Q60 30 72 43 Z" fill={c.ear} stroke="none" />
              </g>
            ))}
            {species === "tho" && [0, 1].map((i) => (
              <g key={i} transform={i ? MIRROR : undefined}>
                <g transform="rotate(-9 78 50)">
                  <g className="nuoithu-ear">
                    <ellipse cx="78" cy="20" rx="13.5" ry="37" fill={c.body} />
                    <ellipse cx="78" cy="22" rx="6" ry="25" fill={c.ear} stroke="none" />
                  </g>
                </g>
              </g>
            ))}
            {species === "khunglong" && [[72, 44], [100, 37], [128, 44]].map(([x, y]) => (
              <path key={x} d={`M${x - 14} ${y + 8} Q${x} ${y - 34} ${x + 14} ${y + 8} Z`} fill="#ffb38a" />
            ))}
          </g>
          <ellipse cx="100" cy="85" rx="58" ry="50" fill={c.body} />
          {species === "meo" && <path d="M88 43v10M100 41v13M112 43v10" fill="none" stroke={c.mark} strokeWidth={5 / k} />}
          {species === "khunglong" && <path d="M56 66h.1M64 58h.1M144 66h.1M136 58h.1" fill="none" stroke={c.mark} strokeWidth={7 / k} />}
          {dirty && <path d="M128 110 q7 -5 11 1 q1 7 -6 7 q-7 -1 -5 -8z M62 62 q5 -4 8 1 q0 5 -5 5 q-5 -1 -3 -6z" fill="#a98467" opacity=".6" stroke="none" />}
          <ellipse cx="61" cy="103" rx={mood === "pout" ? 11 : 9} ry="6" fill="#ffa9c0" opacity=".85" stroke="none" />
          <ellipse cx="139" cy="103" rx={mood === "pout" ? 11 : 9} ry="6" fill="#ffa9c0" opacity=".85" stroke="none" />
          {mood === "sick" && <ellipse cx="100" cy="62" rx="34" ry="9" fill="#bfe7c9" opacity=".7" stroke="none" />}
          <Eye x={76} mood={mood} r={r} flip={false} />
          <Eye x={124} mood={mood} r={r} flip />
          {tired && mood !== "sleep" && <path d="M68 102q8 4 16 0M116 102q8 4 16 0" fill="none" strokeWidth={2.5 / k} opacity=".55" />}
          {mood === "sad" && <path className="nuoithu-tear" d="M131 100 q-5 8 0 11 q5 -3 0 -11z" fill="#9fd0ff" strokeWidth={2.5 / k} />}
          {species === "khunglong" ? <path d="M93 98h.1M107 98h.1" fill="none" strokeWidth={4 / k} /> : <path d="M96 97h8l-4 5z" fill="#ff9fb6" strokeWidth={2.5 / k} />}
          {species === "meo" && <path d="M46 98l-17-4M46 105l-17 3M154 98l17-4M154 105l17 3" fill="none" strokeWidth={2.5 / k} />}
          {mood === "normal" && <path d="M91 105 Q95.5 111 100 105 Q104.5 111 109 105" fill="none" />}
          {mood === "normal" && species === "tho" && <path d="M96.5 109h7v6q-3.5 2 -7 0z" fill="#fff" strokeWidth={2.5 / k} />}
          {open && <path d="M89 104 Q100 123 111 104 Z" fill="#f2788a" />}
          {open && <ellipse cx="100" cy="113" rx="5" ry="3" fill="#ffb3c7" stroke="none" />}
          {(mood === "sad" || mood === "sick") && <path d="M92 112 Q100 105 108 112" fill="none" />}
          {mood === "pout" && <path d="M94 111 Q100 106 106 111" fill="none" />}
          {mood === "sleep" && <circle cx="100" cy="109" r="3.5" fill="#f2788a" />}
          {mood === "eat" && <ellipse className="nuoithu-chew" cx="100" cy="109" rx="7" ry="6" fill="#f2788a" />}
          {tired && <path className="nuoithu-sweat" d="M150 50 q-6 10 0 14 q6 -4 0 -14z" fill="#bfe0ff" strokeWidth={2.5 / k} />}
          {stage === 0 && <path d="M57 54 L68 41 L79 54 L90 39 L100 54 L110 39 L121 54 L132 41 L143 54 Q141 21 100 17 Q59 21 57 54 Z" fill="#fffdf5" />}
          {stage >= 1 && species !== "khunglong" && <path d="M99 37 Q94 22 106 21 Q100 27 105 37" fill={c.body} />}
          {stage === 2 && (
            <g>
              <path d="M70 130 Q100 147 130 130" fill="none" stroke={INK} strokeWidth={12 / k} />
              <path d="M70 130 Q100 147 130 130" fill="none" stroke={species === "meo" ? "#ff9fb6" : species === "tho" ? "#b9a8ff" : "#ffb38a"} strokeWidth={6 / k} />
              {species === "meo" && <circle cx="100" cy="144" r="6.5" fill="#ffd95e" />}
              {species === "tho" && <path d="M100 143 l-12 -7 v14 z M100 143 l12 -7 v14 z" fill="#e0d8ff" />}
              {species === "khunglong" && <path d="M100 150 l2.8 5.6 6.2 .9 -4.5 4.4 1 6.1 -5.5 -2.9 -5.5 2.9 1 -6.1 -4.5 -4.4 6.2 -.9z" fill="#fff0b8" strokeWidth={2.5 / k} />}
            </g>
          )}
        </g>
      </g>
      {dirty && [0, 1].map((i) => (
        <g key={i} className={`nuoithu-fly f${i}`} stroke="none">
          <ellipse cx="-3" cy="-3" rx="4" ry="2.5" fill="#fff" opacity=".9" />
          <ellipse cx="3" cy="-3" rx="4" ry="2.5" fill="#fff" opacity=".9" />
          <circle r="3" fill={INK} />
        </g>
      ))}
    </g>
  );
}

/** A pet in its own svg, for cards and photos. */
export function PetSvg(p: PetProps & { className?: string }) {
  return (
    <svg viewBox="0 -34 200 224" className={p.className} aria-hidden="true">
      <Pet {...p} />
    </svg>
  );
}

const EGG: Record<Species, { fill: string; mark: string }> = {
  meo: { fill: "#ffd9c2", mark: "#f3ad66" },
  tho: { fill: "#ffe3ee", mark: "#ff9fb6" },
  khunglong: { fill: "#c9f5dc", mark: "#7fcfa5" },
};

export function Egg({ species, crack = 0 }: { species: Species; crack?: number }) {
  const c = EGG[species];
  return (
    <svg viewBox="0 0 100 120" className="nuoithu-eggsvg" aria-hidden="true" stroke={INK} strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round">
      <ellipse cx="50" cy="112" rx="30" ry="5" fill={INK} opacity=".13" stroke="none" />
      <path d="M50 8 C24 8 12 48 12 72 C12 96 28 110 50 110 C72 110 88 96 88 72 C88 48 76 8 50 8 Z" fill={c.fill} />
      {species === "meo" && <path d="M16 62l10-9 10 9 10-9 10 9 10-9 10 9 9-8M20 86l9-8 10 8 11-8 11 8 10-8 9 8" fill="none" stroke={c.mark} />}
      {species === "tho" && <path d="M34 40h.1M62 36h.1M26 66h.1M50 60h.1M74 66h.1M36 88h.1M64 90h.1" fill="none" stroke={c.mark} strokeWidth="9" />}
      {species === "khunglong" && <path d="M30 46q6-6 12 0t-6 9q-8-1-6-9zM60 34q5-3 8 2t-5 6q-5-2-3-8zM56 70q8-5 13 2t-7 10q-9-2-6-12zM26 78q5-3 8 2t-5 6q-5-2-3-8z" fill={c.mark} stroke="none" />}
      <path d="M30 30 Q36 18 46 16" fill="none" stroke="#fff" strokeWidth="5" opacity=".8" />
      {crack > 0 && <path d="M14 60 L28 52 L38 64 L50 50 L60 64 L72 52 L86 62" fill="none" strokeWidth="3" />}
      {crack > 1 && <path d="M50 50 L46 38 L54 30 M38 64 L36 76 M60 64 L66 74" fill="none" strokeWidth="3" />}
    </svg>
  );
}

// ---- Icons, all drawn in a 48x48 box ----

function Svg48({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <svg viewBox="0 0 48 48" className={className ?? "nuoithu-ico"} aria-hidden="true" stroke={INK} strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" fill="none">
      {children}
    </svg>
  );
}

export function FoodArt({ food }: { food: Food }) {
  if (food === "ca")
    return (
      <>
        <path d="M33 24l10-8v16z" fill="#a9cdf7" />
        <path d="M5 24c5-9 13-12 20-10 5 1.5 8 5.5 10 10-2 4.5-5 8.5-10 10-7 2-15-1-20-10z" fill="#cfe4ff" />
        <path d="M20 16c2.5 5 2.5 11 0 16" />
        <circle cx="12.5" cy="22" r="1.8" fill={INK} stroke="none" />
      </>
    );
  if (food === "carot")
    return (
      <>
        <path d="M27 14c-1-5 1-9 4-10 1 3 0 6-1 8 3-3 7-3 9-1-2 3-6 4-9 4z" fill="#a8e0b8" />
        <path d="M17 13c6-3 14 3 13 9-2 8-13 17-22 21 1-11 2-25 9-30z" fill="#ffb37a" />
        <path d="M17 22l5 3M13 30l5 2" />
      </>
    );
  return (
    <>
      <path d="M7 27h34v11a3 3 0 0 1-3 3H10a3 3 0 0 1-3-3z" fill="#fff0b8" />
      <path d="M7 27c0-8 7-12 17-12s17 4 17 12c-3 4-6 4-8.5 0-3 4-6 4-8.5 0-3 4-6 4-8.5 0-3 4-6 4-8.5 0z" fill="#ffc9de" />
      <circle cx="24" cy="11" r="4.5" fill="#ff8fa3" />
      <path d="M24 6.5c1-2 3-3 5-3" />
    </>
  );
}

export function ActionArt({ a }: { a: Action }) {
  if (a === "feed")
    return (
      <>
        <path d="M12 22c1-6 6-9 12-9s11 3 12 9z" fill="#f3c08a" />
        <path d="M5 22h38c0 11-8 18-19 18S5 33 5 22z" fill="#ffc9de" />
        <path d="M17 31c2 2 4 3 7 3s5-1 7-3" stroke="#fff" />
      </>
    );
  if (a === "bath")
    return (
      <>
        <path d="M5 24h38v4c0 8-6 13-14 13H19c-8 0-14-5-14-13z" fill="#cfe4ff" />
        <path d="M13 41l-2 4M35 41l2 4" />
        <circle cx="15" cy="19" r="5" fill="#fff" />
        <circle cx="25" cy="16" r="6.5" fill="#fff" />
        <circle cx="34" cy="20" r="4.5" fill="#fff" />
        <circle cx="38" cy="8" r="3" fill="#fff" />
      </>
    );
  if (a === "play")
    return (
      <>
        <circle cx="24" cy="25" r="17" fill="#fff0b8" />
        <path d="M9 19c9 5 21 5 30 0M9 31c9-5 21-5 30 0" stroke="#ff9fb6" strokeWidth="4" />
        <circle cx="24" cy="25" r="17" />
      </>
    );
  if (a === "sleep")
    return (
      <>
        <path d="M32 6c-10 1-18 9-18 19 0 9 7 17 17 17 5 0 9-2 12-5-12 1-20-10-11-31z" fill="#fff0b8" />
        <path d="M6 9h7l-7 8h7M17 4h5l-5 6h5" strokeWidth="2.2" />
      </>
    );
  return (
    <>
      <ellipse cx="36" cy="27" rx="5" ry="8.5" fill="#ffd9c2" transform="rotate(-28 36 27)" />
      <path d="M11 43V21c0-7 5-12 11-12s11 5 11 12v22z" fill="#ffd9c2" />
      <path d="M11 36h22" />
      <path d="M41 13c-6-4-4-9 0-6 4-3 6 2 0 6z" fill="#ff9fb6" />
    </>
  );
}

export function StatArt({ s }: { s: Stat }) {
  if (s === "no") return <ActionArt a="feed" />;
  if (s === "khoe") return <ActionArt a="sleep" />;
  if (s === "sach") return <path d="M24 5c8 10 13 17 13 24a13 13 0 0 1-26 0c0-7 5-14 13-24z M18 30c0 4 2 6 5 7" fill="#cfe4ff" />;
  return <path d="M24 5l5.6 12 13 1.6-9.6 9 2.6 13L24 34.2 12.4 40.6l2.6-13-9.6-9 13-1.6z" fill="#fff0b8" />;
}

export function EventArt({ e }: { e: EventId }) {
  if (e === "mua")
    return (
      <>
        <path d="M13 27a8 8 0 0 1 1-16 11 11 0 0 1 21 2 7 7 0 0 1 0 14z" fill="#e0d8ff" />
        <path d="M15 33l-2 5M24 33l-2 8M33 33l-2 5" stroke="#7fb2f0" />
      </>
    );
  if (e === "om")
    return (
      <>
        <path d="M30 6a4.5 4.5 0 0 1 6 6L20 30l-7 1 1-7z" fill="#fff" />
        <circle cx="12" cy="35" r="6.5" fill="#ff8fa3" />
        <path d="M25 17l4 4M21 21l4 4" />
      </>
    );
  if (e === "nang")
    return (
      <>
        <circle cx="24" cy="24" r="10" fill="#ffe27a" />
        <path d="M24 4v6M24 38v6M4 24h6M38 24h6M10 10l4 4M34 34l4 4M38 10l-4 4M14 34l-4 4" />
      </>
    );
  return <FoodArt food="banh" />;
}

export function ToyArt({ t }: { t: number }) {
  switch (t) {
    case 0:
      return <ActionArt a="play" />;
    case 1:
      return (
        <>
          <path d="M8 30c0-5 5-6 11-6 2-9 15-9 15 0 0 3-1 4-2 5 5 1 8 3 8 6 0 5-7 8-16 8S8 37 8 30z" fill="#ffe27a" />
          <path d="M34 22l7 2-7 3" fill="#ffb37a" />
          <circle cx="28" cy="20" r="1.6" fill={INK} stroke="none" />
        </>
      );
    case 2:
      return (
        <>
          <circle cx="23" cy="24" r="15" fill="#ffc9de" />
          <path d="M11 17c8 2 17 8 22 17M9 26c6 1 12 5 16 12M19 10c7 2 14 8 18 16M34 36c3 3 6 4 10 3" />
        </>
      );
    case 3:
      return (
        <>
          <path d="M8 15l16-8 16 8v18l-16 8-16-8z" fill="#c9f5dc" />
          <path d="M8 15l16 8 16-8M24 23v18" />
          <path d="M13 31l3-9 3 9M14 28h4" strokeWidth="2.2" />
        </>
      );
    case 4:
      return (
        <>
          <path d="M26 4l14 14-16 12L12 16z" fill="#cfe4ff" />
          <path d="M26 4l-2 26M12 16l28 2M24 30c-4 3 2 6-3 9s0 4-4 6" />
        </>
      );
    default:
      return (
        <>
          <circle cx="12" cy="12" r="6" fill="#e8c39e" />
          <circle cx="36" cy="12" r="6" fill="#e8c39e" />
          <circle cx="24" cy="25" r="16" fill="#e8c39e" />
          <ellipse cx="24" cy="30" rx="7" ry="5.5" fill="#fff4e3" />
          <path d="M22 28h4l-2 2.5zM17 21h.1M31 21h.1" fill={INK} strokeWidth="3.2" />
        </>
      );
  }
}

export const Ico = {
  Action: ({ a }: { a: Action }) => <Svg48><ActionArt a={a} /></Svg48>,
  Food: ({ food }: { food: Food }) => <Svg48><FoodArt food={food} /></Svg48>,
  Stat: ({ s }: { s: Stat }) => <Svg48><StatArt s={s} /></Svg48>,
  Event: ({ e }: { e: EventId }) => <Svg48><EventArt e={e} /></Svg48>,
  Toy: ({ t }: { t: number }) => <Svg48><ToyArt t={t} /></Svg48>,
};

/** A 48x48 drawing placed inside a larger svg. */
export function Place({ x, y, size, children, className }: { x: number; y: number; size: number; children: ReactNode; className?: string }) {
  return (
    <svg x={x - size / 2} y={y - size / 2} width={size} height={size} viewBox="0 0 48 48" className={className} overflow="visible" stroke={INK} strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" fill="none">
      {children}
    </svg>
  );
}

const HEART = "M0 6 C-11 -2 -6 -10 0 -4 C6 -10 11 -2 0 6Z";
const STAR = "M0 -8l2.4 5 5.4 .7-4 3.8 1 5.4L0 4.3l-4.8 2.6 1-5.4-4-3.8 5.4-.7z";

export function Floaties({ kind, n = 6, cx = 200, cy = 130, spread = 150 }: { kind: "heart" | "star" | "bubble" | "z" | "note"; n?: number; cx?: number; cy?: number; spread?: number }) {
  return (
    <g className="nuoithu-floaties" stroke={INK} strokeWidth="2.2" strokeLinejoin="round" strokeLinecap="round">
      {[...Array(n).keys()].map((i) => {
        const x = cx - spread / 2 + ((i * 53) % 100) * (spread / 100);
        const y = cy + ((i * 37) % 40) - 20;
        return (
          <g key={i} transform={`translate(${x} ${y})`}>
            <g className="nuoithu-float" style={{ animationDelay: `${i * 0.17}s` }}>
              {kind === "heart" && <path d={HEART} fill="#ff8fb0" transform="scale(1.3)" />}
              {kind === "star" && <path d={STAR} fill="#ffe27a" transform="scale(1.2)" />}
              {kind === "bubble" && <circle r={5 + (i % 3) * 3} fill="#fff" fillOpacity=".75" stroke="#8fbff0" />}
              {kind === "z" && <path d="M-5 -5h10l-10 10h10" fill="none" strokeWidth="3" transform={`scale(${0.8 + (i % 3) * 0.3})`} />}
              {kind === "note" && <path d="M-3 6a3 3 0 1 1 0-.1V-7l8-2v11a3 3 0 1 1 0-.1" fill="#e0d8ff" />}
            </g>
          </g>
        );
      })}
    </g>
  );
}

const WALL = ["#ffe6d2", "#fff3dc", "#d6cff3"];
const FLOOR = ["#f4d3ab", "#f8ddb5", "#c8b0c6"];

/** The little room; `slot` 0 morning, 1 noon, 2 evening. Children are drawn on the rug in a 400x300 box. */
export function Room({ slot, event, party, children }: { slot: number; event?: EventId | null; party?: boolean; children?: ReactNode }) {
  const rain = event === "mua";
  return (
    <svg viewBox="0 0 400 300" preserveAspectRatio="xMidYMid slice" className={`nuoithu-room s${slot}`} stroke={INK} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
      <defs>
        <clipPath id="nuoithu-win"><rect x="36" y="34" width="118" height="100" rx="14" /></clipPath>
        <linearGradient id="nuoithu-dawn" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#cfe4ff" />
          <stop offset="1" stopColor="#ffd9c2" />
        </linearGradient>
        <radialGradient id="nuoithu-glow">
          <stop offset="0" stopColor="#fff0b8" stopOpacity=".95" />
          <stop offset="1" stopColor="#fff0b8" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect x="0" y="0" width="400" height="216" fill={WALL[slot]} stroke="none" />
      <path d="M20 20h.1M90 12h.1M190 24h.1M250 100h.1M330 30h.1M380 96h.1M200 150h.1M300 160h.1M24 160h.1M120 170h.1M370 170h.1" stroke="#fff" strokeWidth="9" opacity=".55" fill="none" />
      <rect x="0" y="214" width="400" height="86" fill={FLOOR[slot]} stroke="none" />
      <path d="M0 214h400" />
      <path d="M0 242h400M0 272h400M60 214v28M180 242v30M300 214v28M110 272v28M250 272v28M350 242v30" strokeWidth="1.5" opacity=".25" fill="none" />

      <g clipPath="url(#nuoithu-win)">
        <rect x="36" y="34" width="118" height="100" fill={rain ? "#c9cfe4" : slot === 0 ? "url(#nuoithu-dawn)" : slot === 1 ? "#bfe0ff" : "#3f3d78"} stroke="none" />
        {slot === 0 && !rain && <circle className="nuoithu-sun" cx="70" cy="112" r="20" fill="#ffc98a" />}
        {slot === 1 && !rain && (
          <g className="nuoithu-sun">
            <circle cx="116" cy="62" r="16" fill="#ffe27a" />
            <path d="M116 38v-6M116 92v-6M92 62h-6M146 62h-6M99 45l-4-4M133 79l4 4M133 45l4-4M99 79l-4 4" strokeWidth="2.5" />
          </g>
        )}
        {slot === 2 && (
          <>
            <path d="M118 46a18 18 0 1 0 12 30 15 15 0 0 1-12-30z" fill="#fff0b8" />
            {[[56, 52], [84, 44], [70, 82], [100, 96], [134, 102], [52, 112]].map(([x, y], i) => (
              <path key={i} className="nuoithu-twinkle" style={{ animationDelay: `${i * 0.4}s` }} d={STAR} fill="#fff8d6" stroke="none" transform={`translate(${x} ${y}) scale(.6)`} />
            ))}
          </>
        )}
        {slot < 2 && (
          <g className="nuoithu-cloud" strokeWidth="2.5">
            <path d="M52 66a9 9 0 0 1 3-17 12 12 0 0 1 22 1 8 8 0 0 1 2 16z" fill="#fff" />
            {slot === 1 && <path d="M96 112a7 7 0 0 1 2-13 9 9 0 0 1 17 1 6 6 0 0 1 1 12z" fill="#fff" />}
          </g>
        )}
        {rain && <path className="nuoithu-rain" d="M50 40l-5 14M72 52l-5 14M96 38l-5 14M120 54l-5 14M140 40l-5 14M58 84l-5 14M84 96l-5 14M108 82l-5 14M134 94l-5 14M146 70l-5 14" stroke="#7fb2f0" strokeWidth="2.5" fill="none" />}
      </g>
      <rect x="36" y="34" width="118" height="100" rx="14" fill="none" strokeWidth="5" />
      <path d="M95 34v100M36 84h118" fill="none" />
      <path d="M28 136h134" strokeWidth="7" />
      <path d="M26 28h138" strokeWidth="5" />
      <path d="M30 30c-2 30 2 62 16 84 4-30 0-60-4-84zM160 30c2 30-2 62-16 84-4-30 0-60 4-84z" fill="#ffc9de" />

      <rect x="206" y="40" width="50" height="42" rx="6" fill="#fff8ef" />
      <path d={HEART} fill="#ff9fb6" transform="translate(231 60) scale(1.5)" strokeWidth="1.8" />
      <path d="M231 40l-8-12h16z" fill="none" strokeWidth="2" />

      <g>
        <path d="M352 214v-62" strokeWidth="5" />
        <path d="M336 214h32" strokeWidth="6" />
        <path d="M330 152l8-34h28l8 34z" fill="#fff0b8" />
        {slot === 2 && <circle cx="352" cy="150" r="78" fill="url(#nuoithu-glow)" stroke="none" />}
      </g>
      <g>
        <ellipse cx="62" cy="246" rx="46" ry="15" fill="#e0d8ff" />
        <path d="M24 240c4-12 72-12 76 0" fill="#f0ebff" />
      </g>
      <ellipse cx="205" cy="258" rx="136" ry="30" fill="#ffc9de" />
      <ellipse cx="205" cy="258" rx="118" ry="23" fill="none" stroke="#fff" strokeWidth="3" strokeDasharray="2 10" />

      {party && (
        <g strokeWidth="2.5">
          <path d="M170 6c40 22 150 22 226 -2" fill="none" />
          {[["#ffc9de", 192, 17], ["#fff0b8", 226, 22], ["#c9f5dc", 260, 24], ["#cfe4ff", 294, 23], ["#e0d8ff", 328, 19], ["#ffd9c2", 362, 12]].map(([c, x, y]) => (
            <path key={x} className="nuoithu-flag" d={`M${Number(x) - 11} ${y} h22 l-11 22z`} fill={String(c)} />
          ))}
        </g>
      )}
      {children}
      {slot === 2 && <rect className="nuoithu-night" x="0" y="0" width="400" height="300" fill="#3a3566" opacity=".16" stroke="none" pointerEvents="none" />}
    </svg>
  );
}

/** The props of one act of care, drawn in the room around the pet. */
export function ActProps({ a, food }: { a: Action; food?: Food }) {
  if (a === "feed")
    return (
      <g>
        <g className="nuoithu-drop"><Place x={200} y={236} size={40}><FoodArt food={food ?? "ca"} /></Place></g>
        <path d="M164 252h72c0 14-14 24-36 24s-36-10-36-24z" fill="#ffc9de" />
        <path d="M184 266c5 3 27 3 32 0" stroke="#fff" fill="none" />
        <Floaties kind="heart" n={4} cy={120} />
      </g>
    );
  if (a === "bath")
    return (
      <g>
        <path d="M118 222h164v16c0 26-20 40-46 40h-72c-26 0-46-14-46-40z" fill="#fff" />
        <path d="M118 238h164" stroke="#cfe4ff" strokeWidth="8" />
        <path d="M118 222h164v16c0 26-20 40-46 40h-72c-26 0-46-14-46-40z" fill="none" />
        <g fill="#fff" strokeWidth="2.5">
          <circle cx="136" cy="218" r="13" /><circle cx="160" cy="212" r="16" /><circle cx="188" cy="218" r="12" />
          <circle cx="214" cy="212" r="15" /><circle cx="242" cy="216" r="14" /><circle cx="266" cy="220" r="11" />
        </g>
        <g className="nuoithu-duck"><Place x={292} y={206} size={34}><ToyArt t={1} /></Place></g>
        <Floaties kind="bubble" n={8} cy={130} spread={220} />
      </g>
    );
  if (a === "play")
    return (
      <g>
        <g className="nuoithu-ball"><Place x={300} y={246} size={40}><ActionArt a="play" /></Place></g>
        <Floaties kind="star" n={6} cy={110} spread={240} />
      </g>
    );
  if (a === "sleep")
    return (
      <g>
        <path d="M128 232c20-16 124-16 144 0l6 38c-40 12-116 12-156 0z" fill="#e0d8ff" />
        <path d="M150 244h.1M184 256h.1M220 244h.1M252 256h.1M168 266h.1M236 268h.1" stroke="#fff" strokeWidth="8" fill="none" />
        <Floaties kind="z" n={4} cx={268} cy={96} spread={70} />
      </g>
    );
  return (
    <g>
      <g className="nuoithu-hand"><Place x={200} y={62} size={54}><ActionArt a="pet" /></Place></g>
      <Floaties kind="heart" n={6} cy={110} spread={220} />
    </g>
  );
}

/** One picture per ending, drawn in a 240x200 box. */
export function EndingArt({ id, species, stage }: { id: EndingId; species: Species; stage: number }) {
  const bg: Record<EndingId, string> = { hanhphuc: "#fff0b8", ngoan: "#c9f5dc", mummim: "#ffd9c2", canthuong: "#cfe4ff", hangxom: "#e0d8ff" };
  const mood: Record<EndingId, Mood> = { hanhphuc: "love", ngoan: "happy", mummim: "happy", canthuong: "sad", hangxom: "pout" };
  return (
    <svg viewBox="0 0 240 200" className="nuoithu-endart" aria-hidden="true" stroke={INK} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
      <rect x="0" y="0" width="240" height="200" fill={bg[id]} stroke="none" />
      <path d="M0 160c60-14 180-14 240 0v40H0z" fill="#fff8ef" stroke="none" />
      {id === "hangxom" && (
        <g>
          <path d="M150 92l36-30 36 30v62h-72z" fill="#fff8ef" />
          <path d="M142 96l44-38 44 38" fill="none" strokeWidth="6" stroke="#ff9fb6" />
          <path d="M142 96l44-38 44 38" fill="none" />
          <rect x="176" y="118" width="22" height="36" rx="8" fill="#ffd9c2" />
          <rect x="204" y="104" width="14" height="14" rx="3" fill="#cfe4ff" />
        </g>
      )}
      {(id === "hanhphuc" || id === "ngoan") && <Floaties kind={id === "hanhphuc" ? "heart" : "star"} n={7} cx={120} cy={56} spread={210} />}
      <svg x={id === "hangxom" ? 14 : 45} y="18" width="150" height="168" viewBox="0 -34 200 224" overflow="visible">
        <Pet species={species} stage={stage} mood={mood[id]} round={id === "mummim"} />
        {id === "hanhphuc" && <path d="M72 30l6-22 12 13 10-17 10 17 12-13 6 22z" fill="#ffe27a" strokeWidth="4" transform={`translate(0 ${[48, 26, 0][stage] ?? 0})`} />}
        {id === "hangxom" && (
          <g strokeWidth="4">
            <path d="M150 170L186 96" />
            <path d="M176 86c8-8 22-4 22 8s-12 20-22 14-8-14 0-22z" fill="#ffc9de" />
          </g>
        )}
      </svg>
      {id === "mummim" && <Place x={196} y={150} size={46}><FoodArt food="banh" /></Place>}
      {id === "ngoan" && (
        <g strokeWidth="2.5">
          <path d="M204 176v-28" />
          <circle cx="204" cy="140" r="6" fill="#ffe27a" />
          {[0, 72, 144, 216, 288].map((d) => <circle key={d} cx="204" cy="128" r="6.5" fill="#ffc9de" transform={`rotate(${d} 204 140)`} />)}
          <circle cx="204" cy="140" r="5" fill="#ffe27a" />
        </g>
      )}
      {id === "canthuong" && <path d={HEART} fill="#ff9fb6" transform="translate(198 60) scale(2.2) rotate(12)" strokeWidth="1.4" strokeDasharray="3 3" />}
    </svg>
  );
}
