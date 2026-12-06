import { useState } from "react";
import type { LogEntry, MaSoiView, Role } from "../../../server/games/masoi.ts";
import { Avatar, COLORS, type GameProps, nameOf, useSecondsLeft } from "../common.tsx";
import { net } from "../net.ts";
import "./masoi.css";

const WOLF = "M5 5l6 4h10l6-4-1 11-5 9-5 3-5-3-5-9zM11.5 16l2.5 1.2M20.5 16L18 17.2M16 23.5V25";

export function MaSoiIcon() {
  return <path d={WOLF} />;
}

const ROLES: Record<Role, { name: string; team: string; desc: string }> = {
  wolf: { name: "Sói", team: "Phe Sói", desc: "Mỗi đêm chọn một người để cắn. Ban ngày giả làm dân làng. Thắng khi số sói bằng số người còn lại." },
  seer: { name: "Tiên tri", team: "Phe Dân làng", desc: "Mỗi đêm soi một người để biết người đó có phải sói không." },
  guard: { name: "Bảo vệ", team: "Phe Dân làng", desc: "Mỗi đêm bảo vệ một người khỏi bị sói cắn, kể cả chính mình. Không bảo vệ một người hai đêm liền." },
  villager: { name: "Dân làng", team: "Phe Dân làng", desc: "Ban đêm bạn ngủ. Ban ngày tranh luận và bỏ phiếu để tìm ra sói." },
};

type IconName = Role | "moon" | "sun" | "ballot";
const ICONS: Record<IconName, React.ReactNode> = {
  wolf: <path d={WOLF} />,
  seer: (
    <>
      <path d="M3 16s5-8 13-8 13 8 13 8-5 8-13 8S3 16 3 16z" />
      <circle cx="16" cy="16" r="3.5" />
    </>
  ),
  guard: <path d="M16 4l10 4v7c0 7-4.5 11-10 13C10.5 26 6 22 6 15V8zM11.5 15.5l3.5 3.5 6-6.5" />,
  villager: (
    <>
      <circle cx="16" cy="11" r="5" />
      <path d="M6 27c1-6 5-9 10-9s9 3 10 9" />
    </>
  ),
  moon: <path d="M26 19.5A11 11 0 1 1 12.5 6a8.5 8.5 0 0 0 13.5 13.5z" />,
  sun: (
    <>
      <circle cx="16" cy="16" r="5.5" />
      <path d="M16 3v3M16 26v3M3 16h3M26 16h3M6.8 6.8l2.1 2.1M23.1 23.1l2.1 2.1M6.8 25.2l2.1-2.1M23.1 8.9l2.1-2.1" />
    </>
  ),
  ballot: <path d="M5 17h22v10H5zM9 17l2-11h10l2 11M13 11.5l2 2 4-4" />,
};

function Icon({ name }: { name: IconName }) {
  return (
    <svg className="masoi-icon" viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {ICONS[name]}
    </svg>
  );
}

export function MaSoi({ view, room, me }: GameProps<MaSoiView>) {
  const secs = useSecondsLeft();
  const [hidden, setHidden] = useState(false);
  const myRole: Role | undefined = view.order.includes(me) ? view.roles[me] : undefined;
  const alive = new Set(view.alive);
  const iLive = alive.has(me);
  const over = view.phase === "over";
  const night = view.phase === "night";
  const who = (id: string) => (id === me ? "Bạn" : nameOf(room, id));
  const colorOf = (id: string) => COLORS[Math.max(0, room.players.findIndex((p) => p.id === id)) % COLORS.length];

  // Who can be tapped right now, and what a tap sends.
  let targets: string[] = [];
  let chosen: string | null | undefined;
  let send = (_id: string) => {};
  if (night && view.night) {
    chosen = view.night.pick;
    targets = myRole === "seer" && chosen ? [] : view.night.targets;
    send = (id) => net.act({ k: "pick", id });
  } else if (view.phase === "vote" && iLive) {
    chosen = view.votes[me];
    targets = view.alive.filter((id) => id !== me);
    send = (id) => net.act({ k: "vote", id });
  }

  const votesFor = (id: string) => Object.keys(view.votes).filter((v) => view.votes[v] === id);
  const bitesFor = (id: string) => Object.entries(view.night?.pack ?? {}).filter(([w, t]) => t === id && w !== me).map(([w]) => w);
  const voted = Object.keys(view.votes).length;

  let prompt = "";
  if (over) prompt = "";
  else if (!myRole) prompt = "Bạn đang xem ván này.";
  else if (!iLive) prompt = "Bạn đã bị loại. Bạn vẫn xem được nhưng không được nói hay bỏ phiếu.";
  else if (night) {
    if (myRole === "wolf") prompt = chosen ? `Bạn chọn cắn ${who(chosen)}. Có thể đổi cho tới khi trời sáng.` : "Chọn một người để cắn.";
    else if (myRole === "seer") {
      const c = view.checks?.find((x) => x.id === chosen);
      prompt = c ? `${who(c.id)} ${c.wolf ? "LÀ SÓI." : "không phải sói."}` : targets.length ? "Chọn một người để soi." : "Bạn đã soi hết mọi người.";
    } else if (myRole === "guard") prompt = chosen ? `Đêm nay bạn bảo vệ ${chosen === me ? "chính mình" : who(chosen)}. Có thể đổi cho tới khi trời sáng.` : "Chọn một người để bảo vệ đêm nay.";
    else prompt = "Bạn đang ngủ. Chờ trời sáng nhé.";
  } else if (view.phase === "day") prompt = "Tranh luận trong khung chat: ai đáng nghi? Sẵn sàng thì bấm bỏ phiếu.";
  else prompt = chosen == null ? "Chọn người bạn muốn treo cổ." : chosen === "" ? "Bạn chọn không treo ai. Có thể đổi cho tới khi đủ phiếu." : `Bạn bỏ phiếu treo ${who(chosen)}. Có thể đổi cho tới khi đủ phiếu.`;

  const title = over ? (view.winner === "wolf" ? "Phe Sói thắng!" : "Phe Dân làng thắng!") : night ? `Đêm ${view.day}` : `Ngày ${view.day}`;
  const sub = over
    ? view.winner === "wolf" ? "Sói đã áp đảo dân làng." : "Không còn con sói nào."
    : night ? "Cả làng đi ngủ, các vai đặc biệt thức dậy" : view.phase === "day" ? "Tranh luận" : `Bỏ phiếu (${voted}/${view.alive.length})`;

  return (
    <div className={`masoi ${night ? "masoi-dark" : ""}`}>
      <div className={`masoi-bar masoi-bar-${view.phase}`}>
        <Icon name={over ? (view.winner === "wolf" ? "wolf" : "villager") : night ? "moon" : view.phase === "day" ? "sun" : "ballot"} />
        <div className="masoi-bar-text">
          <strong>{title}</strong>
          <span>{sub}</span>
        </div>
        {!over && <span className={`secs ${secs <= 5 ? "low" : ""}`}>{secs}s</span>}
      </div>

      {myRole && (
        <div className={`masoi-role masoi-role-${hidden ? "hidden" : myRole} ${view.day > 1 ? "masoi-role-brief" : ""}`}>
          <span className="masoi-role-icon"><Icon name={hidden ? "villager" : myRole} /></span>
          <div className="masoi-role-text">
            {hidden ? (
              <strong>Vai của bạn đang được che</strong>
            ) : (
              <>
                <strong>Bạn là {ROLES[myRole].name} <small>{ROLES[myRole].team}</small></strong>
                <span>{ROLES[myRole].desc}</span>
              </>
            )}
          </div>
          <button className="btn small" onClick={() => setHidden(!hidden)}>{hidden ? "Hiện" : "Che"}</button>
        </div>
      )}

      {prompt && <p className={`masoi-prompt ${targets.length && chosen == null ? "masoi-prompt-act" : ""}`} role="status">{prompt}</p>}

      {view.phase === "day" && (
        <div className="row center">
          {iLive && (
            <button className="btn primary" disabled={view.ready.includes(me)} onClick={() => net.act({ k: "ready" })}>
              {view.ready.includes(me) ? "Đang chờ người khác" : "Bỏ phiếu ngay"}
            </button>
          )}
          <span className="muted">{view.ready.length}/{view.alive.length} người sẵn sàng bỏ phiếu</span>
        </div>
      )}
      {view.phase === "vote" && (
        <div className="row center">
          {iLive && (
            <button className={`btn ${chosen === "" ? "masoi-skip-on" : ""}`} onClick={() => net.act({ k: "vote", id: "" })}>Không treo ai</button>
          )}
          {votesFor("").length > 0 && <span className="muted"><b>{votesFor("").length}</b> phiếu không treo ai: {votesFor("").map(who).join(", ")}</span>}
        </div>
      )}

      <div className="masoi-grid">
        {view.order.map((id) => {
          const dead = !alive.has(id);
          const role = hidden && id === me ? undefined : view.roles[id];
          const check = hidden ? undefined : view.checks?.find((c) => c.id === id);
          const can = targets.includes(id);
          const votes = votesFor(id);
          const bites = bitesFor(id);
          return (
            <button
              key={id}
              className={`masoi-player ${dead ? "masoi-dead" : ""} ${can ? "masoi-can" : ""} ${chosen === id ? "masoi-chosen" : ""}`}
              disabled={!can}
              onClick={() => send(id)}
            >
              <Avatar p={{ name: nameOf(room, id) }} color={colorOf(id)} />
              <span className="masoi-name">
                {nameOf(room, id)}
                {id === me && <i> (bạn)</i>}
              </span>
              <span className="masoi-tags">
                {dead && <span className="masoi-tag masoi-tag-dead">Đã chết</span>}
                {role && (id !== me || dead || over) && <span className={`masoi-tag masoi-tag-${role}`}>{ROLES[role].name}</span>}
                {check && !dead && !over && <span className={`masoi-tag ${check.wolf ? "masoi-tag-wolf" : "masoi-tag-clear"}`}>{check.wolf ? "Đã soi: sói" : "Đã soi: không phải sói"}</span>}
                {!hidden && view.lastGuard === id && night && <span className="masoi-tag masoi-tag-muted">Đêm trước đã bảo vệ</span>}
                {bites.map((w) => <span key={w} className="masoi-tag masoi-tag-wolf">{nameOf(room, w)} muốn cắn</span>)}
                {view.phase === "day" && view.ready.includes(id) && <span className="masoi-tag masoi-tag-clear">Sẵn sàng</span>}
                {view.phase === "vote" && !dead && view.votes[id] === undefined && <span className="masoi-tag masoi-tag-muted">Chưa bỏ phiếu</span>}
              </span>
              {votes.length > 0 && (
                <span className="masoi-votes">
                  <b>{votes.length}</b> phiếu: {votes.map(who).join(", ")}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {over && (
        <div className="row center">
          {room.host === me ? (
            <>
              <button className="btn primary" onClick={() => net.send({ t: "start" })}>Chơi ván nữa</button>
              <button className="btn" onClick={() => net.send({ t: "end" })}>Đổi trò</button>
            </>
          ) : (
            <p className="muted">Chờ chủ phòng mở ván mới.</p>
          )}
          <span className="muted">Phe thắng: mỗi người +2 điểm.</span>
        </div>
      )}

      {view.log.length > 0 && (
        <ol className="masoi-log">
          {[...view.log].reverse().map((e, i) => <li key={view.log.length - i}><LogLine e={e} who={who} roles={view.roles} /></li>)}
        </ol>
      )}

      <p className="muted center">
        Ván này có {(Object.keys(ROLES) as Role[]).filter((r) => view.deal[r]).map((r) => `${view.deal[r]} ${ROLES[r].name}`).join(", ")}.
        Hòa phiếu thì không ai bị treo.
      </p>
    </div>
  );
}

function LogLine({ e, who, roles }: { e: LogEntry; who: (id: string) => string; roles: Record<string, Role> }) {
  const role = e.dead && roles[e.dead] ? ` (${ROLES[roles[e.dead]].name})` : "";
  if (e.k === "night") {
    return (
      <>
        <b>Đêm {e.day}</b> {e.dead ? `${who(e.dead)}${role} bị sói cắn.` : "Không ai chết."}
      </>
    );
  }
  const cast = Object.entries(e.votes);
  return (
    <>
      <b>Ngày {e.day}</b> {e.dead ? `${who(e.dead)}${role} bị treo cổ.` : "Không ai bị treo."}
      {cast.length > 0 && <span className="masoi-log-votes"> {cast.map(([v, t]) => `${who(v)} → ${t ? who(t) : "không ai"}`).join(" · ")}</span>}
    </>
  );
}
