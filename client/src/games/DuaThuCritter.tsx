import type { ReactNode } from "react";

export const LINE = "#5b4636";
export const ANIMAL_NAMES = ["Thỏ", "Mèo", "Vịt", "Gấu", "Cáo", "Ếch", "Heo", "Cún"];
/** Main coat colour of each animal, also used for its lane marker. */
export const COATS = ["#fffdf8", "#ffcf9e", "#ffe680", "#d9a97f", "#ffab73", "#a8e6a1", "#ffc2d6", "#fbe9c8"];

export type Mood = "happy" | "normal" | "sad" | "dizzy";

/** A fat line with an outline, for tails. */
function Tube({ d, color, w = 6 }: { d: string; color: string; w?: number }) {
  return (
    <>
      <path d={d} fill="none" stroke={LINE} strokeWidth={w + 5} />
      <path d={d} fill="none" stroke={color} strokeWidth={w} />
    </>
  );
}

interface Look {
  /** Centres of the two eyes. */
  eyes: [number, number, number, number];
  mouth: [number, number];
  tail?: ReactNode;
  /** Drawn behind the body. */
  back?: ReactNode;
  /** Drawn on the body, under the face. */
  front?: ReactNode;
  /** Replaces the mouth (beaks). */
  beak?: ReactNode;
  feet?: string;
}

const PINK = "#ffa9c4";
const LOOKS: Look[] = [
  // Thỏ
  {
    eyes: [49, 57, 70, 56],
    mouth: [60, 67],
    tail: <circle cx="19" cy="70" r="7.5" fill="#fff" />,
    back: (
      <>
        <g className="duathu-ear duathu-ear-b">
          <path d="M33 40C27 24 28 6 36 5s11 16 10 30z" fill={COATS[0]} />
          <path d="M36 32c-3-9-3-19 1-20s5 10 4 18z" fill={PINK} stroke="none" />
        </g>
        <g className="duathu-ear duathu-ear-a">
          <path d="M52 34c-2-16 2-31 10-30s8 18 3 32z" fill={COATS[0]} />
          <path d="M57 30c-1-9 1-19 5-18s3 11 0 19z" fill={PINK} stroke="none" />
        </g>
      </>
    ),
    front: <path d="M58 62.5h4l-2 2.5z" fill={PINK} strokeWidth="1.5" />,
  },
  // Mèo
  {
    eyes: [49, 57, 70, 56],
    mouth: [60, 67],
    tail: <Tube d="M24 74c-12 2-17-8-12-18" color={COATS[1]} />,
    back: (
      <>
        <g className="duathu-ear duathu-ear-b">
          <path d="M26 46l2-25 20 12z" fill={COATS[1]} />
          <path d="M31 38l1-10 9 6z" fill={PINK} stroke="none" />
        </g>
        <g className="duathu-ear duathu-ear-a">
          <path d="M56 32l19-14 3 26z" fill={COATS[1]} />
          <path d="M64 31l8-6 1 12z" fill={PINK} stroke="none" />
        </g>
      </>
    ),
    front: (
      <>
        <path d="M46 34.5v6M52 33.5v7M58 34v6" fill="none" stroke="#f0a868" strokeWidth="3" />
        <path d="M58 62.5h4l-2 2.5z" fill={PINK} strokeWidth="1.5" />
        <path d="M79 62l8-2M79 66l8 1M40 64l-8-2M40 68l-8 1" fill="none" strokeWidth="1.6" />
      </>
    ),
  },
  // Vịt
  {
    eyes: [50, 54, 69, 53],
    mouth: [60, 67],
    feet: "#ffa94d",
    tail: <path d="M24 60l-13-9 4 17z" fill={COATS[2]} />,
    back: <path className="duathu-ear duathu-ear-a" d="M47 34c-4-9 0-14 5-11 1-6 9-5 8 2 5-1 6 5 1 9z" fill={COATS[2]} />,
    front: <path d="M30 62c1 11 9 15 18 11" fill="none" stroke="#f2c94c" />,
    beak: (
      <>
        <path d="M72 60c9-3 18-1 19 3s-8 8-19 6z" fill="#ffa94d" />
        <path d="M74 64.5c5 1 11 0 16-1.5" fill="none" strokeWidth="1.6" />
      </>
    ),
  },
  // Gấu
  {
    eyes: [48, 55, 72, 54],
    mouth: [61, 68],
    tail: <circle cx="20" cy="72" r="5.5" fill={COATS[3]} />,
    back: (
      <>
        <g className="duathu-ear duathu-ear-b">
          <circle cx="31" cy="38" r="9" fill={COATS[3]} />
          <circle cx="31" cy="38" r="4" fill="#f6dfc4" stroke="none" />
        </g>
        <g className="duathu-ear duathu-ear-a">
          <circle cx="69" cy="35" r="9" fill={COATS[3]} />
          <circle cx="69" cy="35" r="4" fill="#f6dfc4" stroke="none" />
        </g>
      </>
    ),
    front: (
      <>
        <ellipse cx="61" cy="66" rx="10.5" ry="7.5" fill="#f6dfc4" stroke="none" />
        <ellipse cx="61" cy="61.5" rx="3.2" ry="2.3" fill={LINE} stroke="none" />
      </>
    ),
  },
  // Cáo
  {
    eyes: [48, 55, 71, 54],
    mouth: [61, 69],
    tail: (
      <>
        <path d="M26 74C10 78 0 64 8 48c3 8 10 12 20 12z" fill={COATS[4]} />
        <path d="M8 48c-3 6-3 11-1 15 4-1 7-3 8-7-3-2-5-4-7-8z" fill="#fff" />
      </>
    ),
    back: (
      <>
        <g className="duathu-ear duathu-ear-b">
          <path d="M25 46l1-28 22 15z" fill={COATS[4]} />
          <path d="M25.5 30l.5-12 9 6z" fill={LINE} />
        </g>
        <g className="duathu-ear duathu-ear-a">
          <path d="M55 32l21-16 2 28z" fill={COATS[4]} />
          <path d="M66 23.5l10-7.5 1 12z" fill={LINE} />
        </g>
      </>
    ),
    front: (
      <>
        <path d="M37 64c7 4 12 0 23 0s15 4 21 0c0 12-10 21-22 21S37 76 37 64z" fill="#fff" stroke="none" />
        <ellipse cx="61" cy="63" rx="3" ry="2.2" fill={LINE} stroke="none" />
      </>
    ),
  },
  // Ếch
  {
    eyes: [41, 38, 65, 36],
    mouth: [58, 62],
    back: (
      <>
        <circle cx="41" cy="38" r="10.5" fill={COATS[5]} />
        <circle cx="65" cy="36" r="10.5" fill={COATS[5]} />
      </>
    ),
    front: (
      <>
        <ellipse cx="52" cy="76" rx="17" ry="8.5" fill="#dcf8d2" stroke="none" />
        <path d="M70 50.5v.1M75 51.5v.1" fill="none" strokeWidth="2.2" />
      </>
    ),
  },
  // Heo
  {
    eyes: [47, 54, 73, 53],
    mouth: [62, 74],
    tail: <Tube d="M22 68c-8-1-10-9-5-11s8 5 2 7" color={COATS[6]} w={3.5} />,
    back: (
      <>
        <path className="duathu-ear duathu-ear-b" d="M27 44c-5-12 0-20 11-19 1 9-3 16-11 19z" fill="#ff9fbd" />
        <path className="duathu-ear duathu-ear-a" d="M60 31c1-10 9-15 18-11 0 10-5 17-13 19z" fill="#ff9fbd" />
      </>
    ),
    front: (
      <>
        <ellipse cx="62" cy="64" rx="10" ry="7" fill="#ff9fbd" strokeWidth="2.4" />
        <path d="M58.5 63v2.5M65.5 63v2.5" fill="none" strokeWidth="2.4" />
      </>
    ),
  },
  // Cún
  {
    eyes: [48, 55, 71, 54],
    mouth: [61, 68],
    tail: <path d="M24 66c-10-4-14-13-9-20 6 3 10 9 12 16z" fill={COATS[7]} />,
    front: (
      <>
        <circle cx="48" cy="55" r="10" fill="#eec99a" stroke="none" />
        <path className="duathu-ear duathu-ear-b" d="M30 38c-11 3-13 20-5 30 7-5 11-16 11-28z" fill="#b98558" />
        <path className="duathu-ear duathu-ear-a" d="M73 36c11 1 14 17 8 27-7-3-11-14-12-25z" fill="#b98558" />
        <ellipse cx="61" cy="62" rx="3.4" ry="2.5" fill={LINE} stroke="none" />
      </>
    ),
  },
];

function Eye({ x, y, mood }: { x: number; y: number; mood: Mood }) {
  if (mood === "happy") return <path d={`M${x - 5.5} ${y + 2}q5.5-8 11 0`} fill="none" strokeWidth="3.2" />;
  if (mood === "dizzy") {
    return (
      <g transform={`translate(${x} ${y})`}>
        <path className="duathu-swirl" d="M0 0a1.7 1.7 0 1 1 1.7 1.7a3.4 3.4 0 1 1-3.4-3.4a5.1 5.1 0 1 1 5.1 5.1" fill="none" strokeWidth="2" />
      </g>
    );
  }
  return (
    <>
      <circle cx={x} cy={y} r="5.8" fill={LINE} stroke="none" />
      <circle cx={x - 1.8} cy={y - 2} r="2.1" fill="#fff" stroke="none" />
      <circle cx={x + 2} cy={y + 2} r="1" fill="#fff" stroke="none" opacity=".8" />
      {mood === "sad" && <path d={`M${x - 7} ${y - 8.5}l${x < 60 ? "11 -4" : "11 4"}`} fill="none" strokeWidth="2.4" transform={x < 60 ? `rotate(38 ${x} ${y - 9})` : `rotate(-38 ${x} ${y - 9})`} />}
    </>
  );
}

/** One animal, looking right. Poses come from classes on an ancestor (run, cheer, clap…). */
export function Critter({ kind, mood = "normal", crown, className = "" }: { kind: number; mood?: Mood; crown?: boolean; className?: string }) {
  const k = ((kind % LOOKS.length) + LOOKS.length) % LOOKS.length;
  const look = LOOKS[k];
  const coat = COATS[k];
  const feet = look.feet ?? coat;
  const [lx, ly, rx, ry] = look.eyes;
  const [mx, my] = look.mouth;
  return (
    <svg viewBox="0 0 100 100" className={`duathu-critter duathu-mood-${mood} ${className}`} stroke={LINE} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <ellipse className="duathu-shadow" cx="50" cy="94" rx="25" ry="4" fill={LINE} stroke="none" opacity=".16" />
      <g className="duathu-body">
        {look.tail && <g className="duathu-tail">{look.tail}</g>}
        <g className="duathu-leg duathu-leg-b">
          <ellipse cx="40" cy="88" rx="8.5" ry="5.5" fill={feet} />
        </g>
        {look.back}
        <path className="duathu-torso" d="M50 31c19 0 32 12 32 29S69 88 50 88 18 77 18 60s13-29 32-29z" fill={coat} />
        {look.front}
        <g className="duathu-leg duathu-leg-a">
          <ellipse cx="61" cy="89" rx="8.5" ry="5.5" fill={feet} />
        </g>
        <ellipse cx={lx - 7} cy={Math.max(ly + 10, 63)} rx="5" ry="3.2" fill="#ff8fb0" stroke="none" opacity=".6" />
        <ellipse cx={Math.min(rx + 6, 77)} cy={Math.max(ry + 10, 62)} rx="4.5" ry="3.2" fill="#ff8fb0" stroke="none" opacity=".6" />
        <g className="duathu-eyes">
          <Eye x={lx} y={ly} mood={mood} />
          <Eye x={rx} y={ry} mood={mood} />
        </g>
        {look.beak ??
          (mood === "happy" ? (
            <path d={`M${mx - 5.5} ${my - 1.5}q5.5 9 11 0z`} fill="#e8627a" strokeWidth="2.4" />
          ) : mood === "sad" || mood === "dizzy" ? (
            <path d={`M${mx - 4.5} ${my + 2.5}q4.5-5 9 0`} fill="none" strokeWidth="2.4" />
          ) : (
            <path d={`M${mx - 5} ${my}q2.5 3.5 5 0q2.5 3.5 5 0`} fill="none" strokeWidth="2.4" />
          ))}
        {mood === "sad" && <path className="duathu-sweat" d="M27 40c-3.5 5.5-3.5 9 0 9s3.5-3.5 0-9z" fill="#bfe3ff" strokeWidth="2" />}
        <g className="duathu-arm">
          <ellipse cx="78" cy="74" rx="6" ry="4.5" fill={feet} />
        </g>
        {crown && (
          <g className="duathu-crown">
            <path d="M34 31l-4-17 10 8 8-13 8 13 10-8-4 17z" fill="#ffd54a" />
            <circle cx="48" cy="24" r="2.3" fill="#ff8fb0" strokeWidth="1.5" />
          </g>
        )}
      </g>
    </svg>
  );
}

export function Star({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <path d="M12 2.5l2.7 6 6.5.7-4.9 4.4 1.4 6.4L12 16.7 6.3 20l1.4-6.4-4.9-4.4 6.5-.7z" fill="#ffd54a" stroke={LINE} strokeWidth="1.8" strokeLinejoin="round" />
    </svg>
  );
}

export function Heart({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <path d="M12 20.5C5 15.5 2.5 12 2.5 8.5a4.8 4.8 0 0 1 9.5-1 4.8 4.8 0 0 1 9.5 1c0 3.5-2.5 7-9.5 12z" fill="#ff8fb0" stroke={LINE} strokeWidth="1.8" strokeLinejoin="round" />
    </svg>
  );
}

export function Paw() {
  return (
    <svg viewBox="0 0 48 48" className="duathu-paw" aria-hidden="true" fill="#fff" stroke={LINE} strokeWidth="2.6" strokeLinejoin="round">
      <path d="M24 22c-7 0-12 6-12 11 0 4 3 6 6 6 2 0 4-1 6-1s4 1 6 1c3 0 6-2 6-6 0-5-5-11-12-11z" />
      <ellipse cx="11" cy="20" rx="4" ry="5" />
      <ellipse cx="19.5" cy="12" rx="4" ry="5.5" />
      <ellipse cx="28.5" cy="12" rx="4" ry="5.5" />
      <ellipse cx="37" cy="20" rx="4" ry="5" />
    </svg>
  );
}

/** Mud puddle (0) or log (1). */
export function Obstacle({ kind }: { kind: number }) {
  return (
    <svg viewBox="0 0 60 36" stroke={LINE} strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {kind === 0 ? (
        <>
          <path d="M4 27c0-6 9-9 14-8 3-5 15-6 19-1 6-2 19 1 19 8 0 6-13 7-26 7S4 33 4 27z" fill="#c9a27e" />
          <path d="M17 26c4-2 9-2 12 0M36 28c3-1 6-1 8 0" fill="none" stroke="#a37e5c" />
          <circle cx="48" cy="14" r="3" fill="#c9a27e" />
          <circle cx="12" cy="13" r="2" fill="#c9a27e" />
        </>
      ) : (
        <>
          <rect x="6" y="11" width="46" height="21" rx="10.5" fill="#d9a97f" />
          <ellipse cx="46" cy="21.5" rx="7" ry="10.5" fill="#f6dfc4" />
          <path d="M46 17.5a4 4 0 1 0 .1 0M15 18h14M19 25h12" fill="none" strokeWidth="2" />
          <path d="M24 11c-1-5 2-8 6-8 0 4-2 7-6 8z" fill="#a8e6a1" />
        </>
      )}
    </svg>
  );
}

/** Road sign announcing a change of rhythm. */
export function RoadSign({ kind }: { kind: "double" | "sync" | "normal" }) {
  const fill = kind === "double" ? "#ffc9de" : kind === "sync" ? "#e0d8ff" : "#c9f5dc";
  return (
    <svg viewBox="0 0 64 64" stroke={LINE} strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M32 40v22" fill="none" strokeWidth="4" />
      <rect x="5" y="4" width="54" height="38" rx="10" fill={fill} />
      <g fill={LINE} stroke="none">
        {kind === "double" && (
          <>
            <path d="M14 13l12 10-12 10zM27 13l12 10-12 10zM40 13l12 10-12 10z" />
          </>
        )}
        {kind === "sync" && (
          <>
            <circle cx="15" cy="23" r="5" />
            <circle cx="33" cy="23" r="5" />
            <circle cx="47" cy="23" r="5" />
            <circle cx="24" cy="23" r="1.8" opacity=".45" />
          </>
        )}
        {kind === "normal" && (
          <>
            <circle cx="16" cy="23" r="4.5" />
            <circle cx="32" cy="23" r="4.5" />
            <circle cx="48" cy="23" r="4.5" />
          </>
        )}
      </g>
    </svg>
  );
}

export function Flag({ children }: { children: ReactNode }) {
  return (
    <svg viewBox="0 0 120 120" className="duathu-flag" aria-hidden="true" stroke={LINE} strokeWidth="4" strokeLinecap="round" strokeLinejoin="round">
      <path d="M22 12v100" fill="none" strokeWidth="6" />
      <path d="M22 14c18-8 30 8 48 2s24-6 38 0v58c-14-6-20-6-38 0s-30-10-48-2z" fill="#fff0b8" />
      <text x="64" y="64" textAnchor="middle" fontSize="50" fontWeight="800" fill={LINE} stroke="none">{children}</text>
    </svg>
  );
}

const CONFETTI = ["#ff8fb0", "#ffd54a", "#8fd9b0", "#9ec5ff", "#c3b3ff", "#ffb48a"];

/** Paper falling over whatever it is placed in. */
export function Confetti({ n = 36 }: { n?: number }) {
  return (
    <div className="duathu-confetti" aria-hidden="true">
      {Array.from({ length: n }, (_, i) => {
        const left = (i * 61.8) % 100;
        const style = { left: `${left}%`, background: CONFETTI[i % CONFETTI.length], animationDelay: `${(i * 137) % 900}ms`, animationDuration: `${1500 + ((i * 271) % 1300)}ms`, ["--sway" as string]: `${((i * 53) % 60) - 30}px` };
        return <i key={i} className={i % 3 === 0 ? "round" : ""} style={style} />;
      })}
    </div>
  );
}
