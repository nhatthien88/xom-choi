import { useEffect, useState } from "react";
import type { Action, EventId, Food, NuoiThuView, Pick, Species, Stat } from "../../../server/games/nuoithu.ts";
import { COLORS, type GameProps, nameOf, useSecondsLeft } from "../common.tsx";
import { net, useNet } from "../net.ts";
import { ActProps, ActionArt, Egg, EndingArt, Floaties, FoodArt, INK, Ico, type Mood, Pet, PetSvg, Place, Room } from "./NuoiThuArt.tsx";
import { CatchGame, MemoryGame } from "./NuoiThuMini.tsx";
import "./nuoithu.css";

const SLOT = ["Sáng", "Trưa", "Tối"];
const SPECIES: Species[] = ["meo", "tho", "khunglong"];
const SPECIES_NAME: Record<Species, string> = { meo: "Mèo con", tho: "Thỏ con", khunglong: "Khủng long con" };
const STAGE_NAME = ["Bé xíu", "Nhỡ nhỡ", "Lớn rồi"];
const ACTIONS: Action[] = ["feed", "bath", "play", "sleep", "pet"];
const ACTION_NAME: Record<Action, string> = { feed: "Cho ăn", bath: "Tắm", play: "Chơi cùng", sleep: "Ru ngủ", pet: "Vuốt ve" };
const ACTION_DID: Record<Action, string> = { feed: "cho bé ăn", bath: "tắm cho bé", play: "chơi cùng bé", sleep: "ru bé ngủ", pet: "vuốt ve bé" };
const FOODS: Food[] = ["ca", "carot", "banh"];
const FOOD_NAME: Record<Food, string> = { ca: "Cá", carot: "Cà rốt", banh: "Bánh ngọt" };
const STATS: Stat[] = ["no", "sach", "vui", "khoe"];
const STAT_NAME: Record<Stat, string> = { no: "No", sach: "Sạch", vui: "Vui", khoe: "Khỏe" };
const STAT_ACTION: Record<Stat, Action> = { no: "feed", sach: "bath", vui: "play", khoe: "sleep" };
const EVENT_NAME: Record<EventId, string> = { mua: "Trời mưa", om: "Bé bị ốm", nang: "Nắng đẹp", sinhnhat: "Sinh nhật bé" };
const EVENT_TEXT: Record<EventId, string> = {
  mua: "Trời mưa, bé chạy ra sân lấm lem bùn đất.",
  om: "Bé bị ốm rồi, cần được ngủ một giấc.",
  nang: "Nắng đẹp quá, bé muốn ra chơi.",
  sinhnhat: "Hôm nay là sinh nhật bé! Bé thèm bánh ngọt.",
};
const TAG_NAME = { hieube: "Hiểu bé!", chiaviec: "Chia việc khéo!", langphi: "Hơi lãng phí…" };
const ACT_MOOD: Record<Action, Mood> = { feed: "eat", bath: "happy", play: "happy", sleep: "sleep", pet: "love" };
const ACT_MOVE: Record<Action, string> = { feed: "munch", bath: "splash", play: "hop", sleep: "snooze", pet: "nuzzle" };

export function NuoiThuIcon() {
  return (
    <>
      <path d="M7 13l-1-8 7 3M25 13l1-8-7 3" />
      <path d="M16 7c6 0 10 4 10 9.5S22 27 16 27 6 22 6 16.5 10 7 16 7z" />
      <path d="M12 16v1M20 16v1M14 21c1 1.2 3 1.2 4 0" />
    </>
  );
}

/** Milliseconds into the running phase. */
function useElapsed(total: number): number {
  const { deadline } = useNet();
  const [, tick] = useState(0);
  useEffect(() => {
    const h = setInterval(() => tick((n) => n + 1), 100);
    return () => clearInterval(h);
  }, []);
  return total - Math.max(0, deadline - Date.now());
}

function wantText(name: string, w: Pick): string {
  if (w.a === "feed") return `${name} thèm ${FOOD_NAME[w.food ?? "ca"].toLowerCase()}.`;
  if (w.a === "bath") return `${name} muốn được tắm.`;
  if (w.a === "play") return `${name} muốn có người chơi cùng.`;
  return `${name} buồn ngủ rồi.`;
}

function idleMood(v: NuoiThuView): Mood {
  if (v.event === "om") return "sick";
  const low = Math.min(v.stats.no, v.stats.sach, v.stats.vui, v.stats.khoe);
  if (low < 25) return "sad";
  if (v.stats.vui >= 70 && low >= 45) return "happy";
  return "normal";
}

function SlotIco({ i }: { i: number }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke={INK} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
      {i === 0 && <path d="M3 18h18M7 18a5 5 0 0 1 10 0zM12 7v3M5 11l2 2M19 11l-2 2" fill="#ffc98a" />}
      {i === 1 && (
        <>
          <circle cx="12" cy="12" r="4.5" fill="#ffe27a" />
          <path d="M12 3v2.5M12 18.5V21M3 12h2.5M18.5 12H21M5.6 5.6l1.8 1.8M16.6 16.6l1.8 1.8M18.4 5.6l-1.8 1.8M7.4 16.6l-1.8 1.8" />
        </>
      )}
      {i === 2 && <path d="M15 4a8 8 0 1 0 5 12 6.5 6.5 0 0 1-5-12z" fill="#fff0b8" />}
    </svg>
  );
}

function NameForm({ current }: { current: string }) {
  const [text, setText] = useState(current);
  return (
    <form
      className="nuoithu-nameform"
      onSubmit={(e) => {
        e.preventDefault();
        if (text.trim()) net.act({ k: "name", name: text });
      }}
    >
      <input value={text} maxLength={12} placeholder="Tên của bé" aria-label="Tên của bé" onChange={(e) => setText(e.target.value)} />
      <button className="btn small">Đặt tên</button>
    </form>
  );
}

function Stage({ v, species, stage, mood, move, flags, children, front }: { v: NuoiThuView; species: Species; stage: number; mood: Mood; move?: string; flags?: boolean; children?: React.ReactNode; front?: React.ReactNode }) {
  return (
    <Room slot={v.slot} event={v.event} party={v.event === "sinhnhat"}>
      {children}
      <g className={`nuoithu-petwrap ${move ?? ""}`}>
        <svg x="120" y="62" width="160" height="179" viewBox="0 -34 200 224" overflow="visible">
          <Pet species={species} stage={stage} mood={mood} dirty={flags && v.stats.sach < 35} hungry={flags && v.stats.no < 35} tired={flags && v.stats.khoe < 35} />
        </svg>
      </g>
      {front}
    </Room>
  );
}

function Choose({ v, me }: { v: NuoiThuView; me: string }) {
  const [sel, setSel] = useState<Pick | null>(null);
  const locked = v.mine;
  const cur = locked ?? sel;
  const ready = !!cur && (cur.a !== "feed" || !!cur.food);
  return (
    <div className="nuoithu-controls">
      <div className="nuoithu-acts">
        {ACTIONS.map((a) => (
          <button key={a} className={`nuoithu-act ${cur?.a === a ? "on" : ""} ${v.needs.includes(a) ? "need" : ""}`} disabled={!!locked} aria-pressed={cur?.a === a} onClick={() => setSel(a === "feed" ? { a, food: sel?.food } : { a })}>
            <span className="nuoithu-disc"><Ico.Action a={a} /></span>
            <b>{ACTION_NAME[a]}</b>
          </button>
        ))}
      </div>
      {cur?.a === "feed" && (
        <div className="nuoithu-foods">
          {FOODS.map((f) => (
            <button key={f} className={`nuoithu-food ${cur.food === f ? "on" : ""}`} disabled={!!locked} aria-pressed={cur.food === f} onClick={() => setSel({ a: "feed", food: f })}>
              <Ico.Food food={f} />
              {FOOD_NAME[f]}
            </button>
          ))}
        </div>
      )}
      {cur && (
        <div className="nuoithu-lock">
          {locked ? (
            <p className="nuoithu-wait">Đã chốt: <b>{ACTION_NAME[locked.a]}{locked.food ? ` (${FOOD_NAME[locked.food].toLowerCase()})` : ""}</b>. Chờ cả nhà chốt nốt…</p>
          ) : (
            <button className="btn primary nuoithu-go" disabled={!ready} onClick={() => sel && net.act({ k: "pick", ...sel })}>
              {ready ? `Chốt: ${ACTION_NAME[cur.a]}${cur.food ? ` (${FOOD_NAME[cur.food].toLowerCase()})` : ""}` : "Chọn một món cho bé"}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

const CONFETTI = ["#ffc9de", "#ffd9c2", "#fff0b8", "#c9f5dc", "#cfe4ff", "#e0d8ff"];

function Album({ view: v, room, me }: GameProps<NuoiThuView>) {
  const e = v.ending!;
  const species = v.species ?? "meo";
  const isHost = room.host === me;
  const endMood: Mood = e.id === "hanhphuc" ? "love" : e.id === "canthuong" ? "sad" : e.id === "hangxom" ? "pout" : "happy";
  return (
    <div className={`nuoithu nuoithu-album e-${e.id}`}>
      {e.points >= 3 && (
        <div className="nuoithu-confetti" aria-hidden="true">
          {[...Array(28).keys()].map((i) => (
            <i key={i} style={{ left: `${(i * 37) % 100}%`, background: CONFETTI[i % 6], animationDelay: `${(i % 7) * 0.22}s`, animationDuration: `${2.4 + (i % 5) * 0.35}s` }} />
          ))}
        </div>
      )}
      <p className="nuoithu-kicker">Album của {v.name}</p>
      <h2 className="nuoithu-ribbon">{e.title}</h2>
      <figure className="nuoithu-photo big">
        <span className="nuoithu-tape" />
        <EndingArt id={e.id} species={species} stage={v.stage} />
        <figcaption>{e.text}</figcaption>
      </figure>
      <div className="nuoithu-photos">
        {[0, 1, 2].map((i) =>
          v.photos[i] !== undefined ? (
            <figure key={i} className={`nuoithu-photo p${i}`}>
              <span className="nuoithu-tape" />
              <div className="nuoithu-pic"><PetSvg species={species} stage={i} mood={i === v.stage ? endMood : i === 0 ? "normal" : "happy"} round={e.id === "mummim" && i === v.stage} /></div>
              <figcaption>Ngày {v.photos[i]} · {STAGE_NAME[i]}</figcaption>
            </figure>
          ) : (
            <figure key={i} className={`nuoithu-photo p${i} empty`}>
              <div className="nuoithu-pic" />
              <figcaption>Chưa kịp lớn</figcaption>
            </figure>
          ),
        )}
      </div>
      <div className="nuoithu-chips">
        <span>Chỉ số trung bình <b>{e.avg}</b></span>
        <span>Ăn ý <b>{e.bondPct}%</b></span>
        <span>Hiểu bé <b>{e.hieube}</b> lần</span>
        <span>Chia việc khéo <b>{e.chiaviec}</b> lần</span>
      </div>
      <p className="nuoithu-carers">
        Người nuôi: <b>{v.order.map((id) => nameOf(room, id)).join(" & ")}</b> · cả nhà cùng được <b>+{e.points}</b> điểm
      </p>
      {isHost ? (
        <div className="row center">
          <button className="btn primary" onClick={() => net.send({ t: "start" })}>Nuôi bé khác</button>
          <button className="btn" onClick={() => net.send({ t: "end" })}>Đổi trò</button>
        </div>
      ) : (
        <p className="muted center">Chờ chủ phòng mở ván mới.</p>
      )}
    </div>
  );
}

export function NuoiThu({ view: v, room, me }: GameProps<NuoiThuView>) {
  const secs = useSecondsLeft();
  const elapsed = useElapsed(v.total);
  const [renaming, setRenaming] = useState(false);
  const seated = v.order.includes(me);
  const isHost = room.host === me;
  const names = (ids: string[]) => ids.map((id) => (id === me ? "Bạn" : nameOf(room, id))).join(" và ");

  if (v.phase === "over" && v.ending) return <Album view={v} room={room} me={me} />;

  if (v.phase === "egg") {
    return (
      <div className="nuoithu">
        <div className="nuoithu-head">
          <strong>Chọn một quả trứng</strong>
          <span className={`secs ${secs <= 5 ? "low" : ""}`}>{secs}s</span>
        </div>
        <div className="nuoithu-eggs">
          {SPECIES.map((sp, i) => (
            <button key={sp} className={`nuoithu-egg ${v.votes[me] === i ? "on" : ""}`} disabled={!seated} aria-pressed={v.votes[me] === i} onClick={() => net.act({ k: "egg", i })}>
              <Egg species={sp} />
              <b>{SPECIES_NAME[sp]}</b>
              <span className="nuoithu-voters">
                {v.order.map((id, k) => (v.votes[id] === i ? <i key={id} style={{ background: COLORS[k % COLORS.length] }} title={nameOf(room, id)} /> : null))}
              </span>
            </button>
          ))}
        </div>
        {isHost && v.canRename ? <NameForm current={v.name} /> : v.name && <p className="center">Tên bé: <b>{v.name}</b></p>}
        <p className="muted center">Cả nhà cùng bỏ phiếu chọn trứng, hòa thì chọn ngẫu nhiên. Chủ phòng đặt tên cho bé (tối đa 12 ký tự).</p>
      </div>
    );
  }

  const species = v.species ?? "meo";
  const r = v.reveal;
  const step = r ? Math.floor(elapsed / r.stepMs) : 0;
  const acting = v.phase === "play" && r && step < r.shown.length ? r.shown[step] : null;
  const summing = v.phase === "play" && !!r && !acting;
  const stats = acting && r ? r.before : v.stats;
  const hatched = v.phase !== "hatch" || elapsed >= 2800;
  const grown = v.phase !== "grow" || elapsed >= 2200;
  const good = !!r && (r.tags.includes("hieube") || r.tags.includes("chiaviec"));

  let caption = "";
  if (v.phase === "hatch") caption = hatched ? `Chào ${v.name}! Một bé ${SPECIES_NAME[species].toLowerCase()} vừa chào đời.` : "Trứng đang nứt…";
  else if (v.phase === "choose") caption = v.event ? EVENT_TEXT[v.event] : v.want ? wantText(v.name, v.want) : "";
  else if (acting && r) {
    const who = v.order.filter((id) => r.picks[id]?.a === acting);
    const foods = [...new Set(who.map((id) => r.picks[id].food).filter((f): f is Food => !!f))];
    caption = `${names(who)} ${ACTION_DID[acting]}${foods.length ? ` ${foods.map((f) => FOOD_NAME[f].toLowerCase()).join(", ")}` : ""}.`;
  } else if (summing && r) caption = r.notes.join(" ");
  else if (v.phase === "grow") caption = grown ? `${v.name} lớn thêm rồi: ${STAGE_NAME[v.stage].toLowerCase()}!` : `${v.name} đang phát sáng…`;
  else if (v.phase === "mini" && v.mini?.kind === "catch") caption = "Hứng đồ ăn cho bé, tránh ớt cay! Rê chuột hoặc kéo ngón tay để đưa bát.";
  else if (v.phase === "mini" && v.mini?.kind === "memory") caption = v.mini.turn === me ? "Tới lượt bạn: lật hai thẻ tìm cặp đồ chơi giống nhau." : `Lượt của ${nameOf(room, v.mini.turn)}. Nhớ vị trí các thẻ nhé!`;
  else if (v.phase === "miniend" && v.mini) caption = `${v.name} chơi vui quá: Vui +${v.mini.gain}.`;

  let scene: React.ReactNode;
  if (v.phase === "hatch") {
    scene = hatched ? (
      <Stage v={v} species={species} stage={0} mood="happy" move="pop" front={<><circle className="nuoithu-flash" cx="200" cy="170" r="60" fill="#fff" stroke="none" /><Floaties kind="star" n={8} cy={120} spread={240} /></>} />
    ) : (
      <Room slot={0}>
        <g className={`nuoithu-hatching ${elapsed > 1300 ? "hard" : ""}`}>
          <svg x="140" y="112" width="120" height="144"><Egg species={species} crack={elapsed > 2000 ? 2 : elapsed > 1000 ? 1 : 0} /></svg>
        </g>
      </Room>
    );
  } else if (v.phase === "grow") {
    scene = grown ? (
      <Stage v={v} species={species} stage={v.stage} mood="love" move="pop" front={<><circle className="nuoithu-flash" cx="200" cy="160" r="70" fill="#fff" stroke="none" /><Floaties kind="star" n={9} cy={110} spread={260} /></>} />
    ) : (
      <Stage v={v} species={species} stage={v.stage - 1} mood="happy" move="glowing"><circle className="nuoithu-aura" cx="200" cy="170" r="90" fill="url(#nuoithu-glow)" stroke="none" /></Stage>
    );
  } else if ((v.phase === "mini" || v.phase === "miniend") && v.mini?.kind === "catch") {
    scene = <CatchGame mini={v.mini} order={v.order} room={room} me={me} species={species} stage={v.stage} />;
  } else if ((v.phase === "mini" || v.phase === "miniend") && v.mini?.kind === "memory") {
    scene = <MemoryGame mini={v.mini} order={v.order} me={me} canPlay={v.phase === "mini" && seated} />;
  } else if (acting && r) {
    const food = v.order.map((id) => r.picks[id]).find((p) => p?.a === "feed" && p.food === v.want?.food)?.food ?? v.order.map((id) => r.picks[id]).find((p) => p?.a === "feed")?.food;
    scene = <Stage key={acting} v={v} species={species} stage={v.stage} mood={v.event === "om" && acting === "play" ? "sick" : ACT_MOOD[acting]} move={ACT_MOVE[acting]} front={<ActProps key={acting} a={acting} food={food} />} />;
  } else if (summing && r) {
    const bad = r.tags.includes("langphi") && !good;
    scene = <Stage v={v} species={species} stage={v.stage} flags mood={bad ? "pout" : good ? "love" : idleMood(v)} move={bad ? "sulk" : good ? "hop" : ""} front={good ? <Floaties kind="heart" n={7} cy={110} spread={240} /> : null} />;
  } else {
    const mood = idleMood(v);
    scene = (
      <Stage
        v={v}
        species={species}
        stage={v.stage}
        flags
        mood={mood}
        move={mood === "happy" ? "hop" : mood === "sad" ? "sulk" : ""}
        front={
          v.want && (
            <g className="nuoithu-think" key={`${v.day}-${v.slot}`}>
              <circle cx="270" cy="124" r="5" fill="#fff" />
              <circle cx="283" cy="108" r="8" fill="#fff" />
              <ellipse cx="322" cy="66" rx="44" ry="38" fill="#fff" />
              <Place x={322} y={66} size={50}>{v.want.a === "feed" ? <FoodArt food={v.want.food ?? "ca"} /> : <ActionArt a={v.want.a} />}</Place>
            </g>
          )
        }
      />
    );
  }

  const inMini = v.phase === "mini" || v.phase === "miniend";
  return (
    <div className={`nuoithu s${v.slot}`}>
      <div className={`nuoithu-head ${v.phase === "choose" && seated && !v.mine ? "mine" : ""}`}>
        <span className="nuoithu-day">Ngày {v.day}/{v.days}</span>
        <span className="nuoithu-slots" aria-label={SLOT[v.slot]}>
          {SLOT.map((s, i) => (
            <i key={s} className={i === v.slot ? "on" : ""} title={s}><SlotIco i={i} /></i>
          ))}
        </span>
        <strong className="nuoithu-name">{v.name}</strong>
        <span className="nuoithu-stage">{STAGE_NAME[v.stage]}</span>
        {isHost && v.canRename && <button className="btn small nuoithu-rename" onClick={() => setRenaming(!renaming)}>Đổi tên</button>}
        {(v.phase === "choose" || v.phase === "mini") && <span className={`secs ${secs <= 5 ? "low" : ""}`}>{secs}s</span>}
      </div>
      {renaming && isHost && v.canRename && <NameForm current={v.name} />}

      <div className="nuoithu-stats">
        {STATS.map((s) => (
          <div key={s} className={`nuoithu-stat ${stats[s] < 30 ? "low" : v.needs.includes(STAT_ACTION[s]) && !acting ? "mid" : ""}`} title={STAT_NAME[s]}>
            <Ico.Stat s={s} />
            <span className="nuoithu-statname">{STAT_NAME[s]}</span>
            <span className="nuoithu-bar"><i style={{ width: `${stats[s]}%` }} /></span>
            <b>{stats[s]}</b>
          </div>
        ))}
      </div>

      <p className="nuoithu-caption" aria-live="polite">{caption}</p>

      <div className="nuoithu-scene">
        {scene}
        {v.event && !inMini && v.phase !== "grow" && (
          <span className="nuoithu-event" key={`${v.day}-${v.slot}`}><Ico.Event e={v.event} />{EVENT_NAME[v.event]}</span>
        )}
        {summing && r && r.tags.length > 0 && (
          <div className="nuoithu-tags">
            {r.tags.map((t) => <span key={t} className={`nuoithu-tag t-${t}`}>{TAG_NAME[t]}</span>)}
            {r.bond > 0 && <span className="nuoithu-tag t-bond">Ăn ý +{r.bond}</span>}
          </div>
        )}
        {inMini && v.mini && (
          <span className="nuoithu-miniscore">{v.mini.kind === "catch" ? `Hứng được ${v.mini.score}/${v.mini.goal}` : `Tìm được ${v.mini.pairs}/${v.mini.goal} cặp`}</span>
        )}
        {v.phase === "miniend" && v.mini && <div className="nuoithu-minidone"><b>Vui +{v.mini.gain}</b></div>}
      </div>

      {v.phase === "choose" && seated && <Choose key={`${v.day}-${v.slot}`} v={v} me={me} />}

      <div className="nuoithu-foot">
        <div className="nuoithu-team">
          {v.order.map((id, i) => {
            const p = r?.picks[id];
            return (
              <span key={id} className={v.phase === "choose" && v.picked.includes(id) ? "ok" : ""}>
                <i className="dot" style={{ background: COLORS[i % COLORS.length] }} /> {nameOf(room, id)}
                {v.phase === "choose" && <em>{v.picked.includes(id) ? "đã chốt" : "đang nghĩ"}</em>}
                {p && <em className="nuoithu-did">{p.food ? <Ico.Food food={p.food} /> : <Ico.Action a={p.a} />}{p.food ? FOOD_NAME[p.food] : ACTION_NAME[p.a]}</em>}
              </span>
            );
          })}
        </div>
        <div className="nuoithu-meta">
          <span title="Chăm càng tốt bé càng mau lớn">Lớn lên <span className="nuoithu-bar grow"><i style={{ width: `${Math.round(v.growth * 100)}%` }} /></span></span>
          <span title="Điểm ăn ý của cả nhà">Ăn ý <b>{v.bond}</b></span>
        </div>
      </div>
      {v.phase === "choose" && v.day === 1 && (
        <p className="muted center">Mỗi người bí mật chọn một việc. Chia nhau hai việc bé đều cần, hoặc cùng chiều đúng thứ bé đang đòi thì được thưởng; trùng nhau việc bé không cần là lãng phí. Bàn nhau qua chat nhé!</p>
      )}
    </div>
  );
}
