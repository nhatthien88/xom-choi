import type { CSSProperties } from "react";

export type Mood = "happy" | "calm" | "tired";

/** The painter cat in a beret. It blinks and breathes on its own; `mood` picks the face. */
export function Cat({ mood, className = "" }: { mood: Mood; className?: string }) {
  return (
    <svg viewBox="0 0 96 96" className={`vechung-cat is-${mood} ${className}`} aria-hidden="true">
      <ellipse cx="48" cy="91" rx="26" ry="3.5" className="vechung-cat-shadow" />
      <path className="vechung-cat-tail" d="M66 80c10 2 17-4 15-13" fill="none" strokeWidth="7" stroke="#5b4636" />
      <path className="vechung-cat-tail" d="M66 80c10 2 17-4 15-13" fill="none" strokeWidth="3.4" stroke="#ffd9c2" />
      <g className="vechung-cat-body">
        <path d="M30 70c0-12 8-18 18-18s18 6 18 18c0 11-6 19-18 19s-18-8-18-19z" fill="#ffd9c2" />
        <ellipse cx="48" cy="76" rx="9.5" ry="10" fill="#fff8ef" stroke="none" />
        <path d="M39 88v-5M57 88v-5" fill="none" />
        <g className="vechung-cat-arm">
          <path d="M76 40l-9 30" fill="none" stroke="#5b4636" strokeWidth="6" />
          <path d="M76 40l-9 30" fill="none" stroke="#fff0b8" strokeWidth="2.6" />
          <path d="M74 44c-2-6 1-10 5-13 1 5 2 9-1 14z" fill="#ffc9de" />
          <ellipse cx="66" cy="70" rx="5.5" ry="5" fill="#ffd9c2" />
        </g>
        <g className="vechung-cat-head">
          <path d="M25 33l-3-17 15 8z" fill="#ffd9c2" />
          <path d="M71 33l3-17-15 8z" fill="#ffd9c2" />
          <path d="M26.5 28l-1.5-7 6 3.5z" fill="#ffc9de" stroke="none" />
          <path d="M69.5 28l1.5-7-6 3.5z" fill="#ffc9de" stroke="none" />
          <ellipse cx="48" cy="44" rx="27" ry="22" fill="#ffd9c2" />
          <path d="M22 24c-3-9 9-16 24-15 13 1 22 6 20 13-1 5-11 7-23 7-11 0-19-1-21-5z" fill="#e0d8ff" />
          <path d="M45 9c0-3 1-5 3-6" fill="none" />
          <path d="M28 20c6-4 16-5 26-4" fill="none" stroke="#fff" strokeWidth="2" opacity=".7" />
          <ellipse cx="29" cy="53" rx="5" ry="3" fill="#ffc9de" stroke="none" />
          <ellipse cx="67" cy="53" rx="5" ry="3" fill="#ffc9de" stroke="none" />
          {mood === "happy" ? (
            <>
              <path d="M32 47c2-5 8-5 10 0M54 47c2-5 8-5 10 0" fill="none" strokeWidth="2.8" />
              <path d="M43 54c0 6 10 6 10 0z" fill="#ff9ec4" />
            </>
          ) : (
            <>
              <g className="vechung-cat-eyes">
                <circle cx="37" cy="46" r="5" fill="#5b4636" stroke="none" />
                <circle cx="59" cy="46" r="5" fill="#5b4636" stroke="none" />
                <circle cx="38.8" cy="44" r="1.9" fill="#fff" stroke="none" />
                <circle cx="60.8" cy="44" r="1.9" fill="#fff" stroke="none" />
                <circle cx="35.5" cy="48" r=".9" fill="#fff" stroke="none" />
                <circle cx="57.5" cy="48" r=".9" fill="#fff" stroke="none" />
              </g>
              {mood === "tired" ? (
                <>
                  <path d="M30 39l11 3M66 39l-11 3" fill="none" />
                  <path d="M44 58c2.5-3 5.5-3 8 0" fill="none" />
                  <path className="vechung-cat-sweat" d="M76 30c2 3 3 5 3 6.5a3 3 0 0 1-6 0c0-1.5 1-3.5 3-6.5z" fill="#cfe4ff" />
                </>
              ) : (
                <path d="M44 54c0 3 4 3 4 0c0 3 4 3 4 0" fill="none" />
              )}
            </>
          )}
          <path d="M46.5 51.5h3l-1.5 1.8z" fill="#ff9ec4" strokeWidth="1.5" />
          <path d="M16 46l8 1M16 52l8-1M80 46l-8 1M80 52l-8-1" fill="none" strokeWidth="1.5" opacity=".6" />
        </g>
      </g>
    </svg>
  );
}

export function Heart({ on = true, className = "" }: { on?: boolean; className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={`vechung-heart ${on ? "is-on" : ""} ${className}`} aria-hidden="true">
      <path d="M16 27C6 20 3.5 15 3.5 10.8 3.5 7 6.4 4.5 9.8 4.5c2.6 0 4.8 1.4 6.2 3.7 1.4-2.3 3.6-3.7 6.2-3.7 3.4 0 6.3 2.5 6.3 6.3C28.5 15 26 20 16 27z" />
      <path d="M8.5 10.5c.2-1.6 1.3-2.6 2.7-2.7" className="vechung-heart-shine" />
    </svg>
  );
}

export function Star({ style, className = "" }: { style?: CSSProperties; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={`vechung-star ${className}`} style={style} aria-hidden="true">
      <path d="M12 1.5c.8 5.6 3.1 8.2 9 9-5.9.8-8.2 3.4-9 9-.8-5.6-3.1-8.2-9-9 5.9-.8 8.2-3.4 9-9z" />
    </svg>
  );
}

export function Pencil({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={`vechung-pencil ${className}`} aria-hidden="true">
      <path d="M6 26l2-7.5L21 5.5l5.5 5.5-13 13z" fill="#fff0b8" />
      <path d="M21 5.5l2-2c1.4-1.4 3.2-1.4 4.5 0l1 1c1.4 1.4 1.4 3.1 0 4.5l-2 2z" fill="#ffc9de" />
      <path d="M6 26l2-7.5 5.5 5.5z" fill="#ffd9c2" />
      <path d="M6 26l.8-3 2.2 2.2z" fill="#5b4636" />
    </svg>
  );
}

const ICONS = {
  eraser: (
    <>
      <path d="M12 26l-6.5-6.5a2.5 2.5 0 0 1 0-3.5L17 4.5a2.5 2.5 0 0 1 3.5 0l7 7a2.5 2.5 0 0 1 0 3.5L16.5 26z" fill="#ffc9de" />
      <path d="M11 10.5l10.5 10.5M9 26h19" fill="none" />
    </>
  ),
  undo: <path d="M11 6l-6 6 6 6M5 12h13a8 8 0 0 1 0 16h-6" fill="none" />,
  trash: (
    <>
      <path d="M8 10l1.5 16a2 2 0 0 0 2 2h9a2 2 0 0 0 2-2L24 10z" fill="#cfe4ff" />
      <path d="M5 10h22M12 10V6.5A1.5 1.5 0 0 1 13.5 5h5A1.5 1.5 0 0 1 20 6.5V10M13 15v8M19 15v8" fill="none" />
    </>
  ),
  check: <path d="M6 17l7 7L27 9" fill="none" />,
  save: <path d="M16 4v16M9 14l7 7 7-7M5 27h22" fill="none" />,
};

export function Icon({ name }: { name: keyof typeof ICONS }) {
  return (
    <svg viewBox="0 0 32 32" className="vechung-icon" aria-hidden="true">
      {ICONS[name]}
    </svg>
  );
}

/** The countdown as a tube of paint being squeezed empty. */
export function Tube({ frac, secs, low }: { frac: number; secs: number; low: boolean }) {
  return (
    <div className={`vechung-tube ${low ? "is-low" : ""}`} role="timer" aria-label={`Còn ${secs} giây`}>
      <i className="vechung-tube-cap" />
      <span className="vechung-tube-body">
        <i style={{ width: `${Math.round(frac * 1000) / 10}%` }} />
      </span>
      <b>{secs}</b>
    </div>
  );
}

const CONFETTI = ["#ffc9de", "#ffd9c2", "#fff0b8", "#c9f5dc", "#cfe4ff", "#e0d8ff", "#ff9ec4", "#8cc2ff"];

export function Confetti({ n = 36 }: { n?: number }) {
  return (
    <div className="vechung-confetti" aria-hidden="true">
      {Array.from({ length: n }, (_, i) => (
        <i
          key={i}
          style={
            {
              left: `${(i * 37 + 11) % 100}%`,
              background: CONFETTI[i % CONFETTI.length],
              "--d": `${((i * 53) % 90) / 100}s`,
              "--r": `${(i * 67) % 360}deg`,
              "--x": `${((i * 29) % 80) - 40}px`,
              borderRadius: i % 3 === 0 ? "50%" : "3px",
            } as CSSProperties
          }
        />
      ))}
    </div>
  );
}

/** Hearts, stars or bubbles that float up once from where they are placed. */
export function Floaties({ kind, n = 7 }: { kind: "heart" | "star"; n?: number }) {
  return (
    <div className="vechung-floaties" aria-hidden="true">
      {Array.from({ length: n }, (_, i) => {
        const style = { left: `${8 + ((i * 41) % 84)}%`, "--d": `${(i * 90) % 500}ms`, "--x": `${((i * 31) % 50) - 25}px` } as CSSProperties;
        return (
          <span key={i} style={style}>
            {kind === "heart" ? <Heart /> : <Star />}
          </span>
        );
      })}
    </div>
  );
}
