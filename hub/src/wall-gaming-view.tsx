import { render } from "preact";
import { starCentre, starOrbit } from "../wall-gaming.js";
import type { CornerView, FriendStarView, FriendsView, GamingView, PlayRowView, PlayTimeR9View, PlayWeekView, SparkR9View } from "../wall-gaming.js";

const drawn = new WeakSet<HTMLElement>();

function take(box: HTMLElement): void {
  if (drawn.has(box)) return;
  box.replaceChildren();
  drawn.add(box);
}

function release(box: HTMLElement): void {
  if (!drawn.has(box)) return;
  render(null, box);
  drawn.delete(box);
}

export function Corner({ corner }: { corner: CornerView }) {
  return (
    <section class={`g9-card g9-${corner.tone}`} aria-label="Playing now">
      <span class="g9-kicker">{corner.kicker}</span>
      <span class="g9-name">{corner.name}</span>
      <span class="g9-platform">
        <span class="g9-ring" aria-hidden="true"></span>
        {corner.platform}
      </span>
      <div class="g9-session">
        <span class="g9-small">This session</span>
        <span class="g9-length">{corner.length}</span>
      </div>
      <div class="g9-music">
        <span class="g9-small">Music</span>
        <span class="g9-song">{corner.song}</span>
      </div>
    </section>
  );
}

function Star({ star }: { star: FriendStarView }) {
  return (
    <div class={`g9-star g9-${star.tone} g9-side-${star.side}${star.same ? " g9-same" : ""}`} style={{ left: `${star.x}px`, top: `${star.y}px` }}>
      <span class="g9-dot" style={{ animationDelay: star.delay }} aria-hidden="true"></span>
      <span class="g9-label">
        <span class="g9-who">{star.name}</span>
        <span class="g9-what">{star.line}</span>
        {star.same ? <span class="g9-also">same game as you</span> : null}
      </span>
    </div>
  );
}

export function Friends({ friends }: { friends: FriendsView }) {
  const same = friends.stars.filter((star) => star.same);
  return (
    <>
      <div class="g9-online">
        <span class="g9-kicker">Online now</span>
        <span class="g9-count">{friends.count}</span>
      </div>
      <svg class="g9-links" width="1280" height="720" viewBox="0 0 1280 720" aria-hidden="true">
        <ellipse class="g9-orbit" cx={String(starCentre.x)} cy={String(starCentre.y)} rx={String(starOrbit.rx)} ry={String(starOrbit.ry)}></ellipse>
        {same.map((star) => (
          <line key={`${star.tone}:${star.name}`} class="g9-link" x1={String(starCentre.x)} y1={String(starCentre.y)} x2={String(star.x)} y2={String(star.y)}></line>
        ))}
      </svg>
      {friends.stars.map((star) => (
        <Star key={`${star.tone}:${star.name}`} star={star} />
      ))}
    </>
  );
}

export function Gaming({ view }: { view: GamingView }) {
  return (
    <div class={`g9-wall${view.still ? " g9-still" : ""}`}>
      {view.friends === null ? null : <Friends friends={view.friends} />}
      <Corner corner={view.corner} />
    </div>
  );
}

function Row({ row }: { row: PlayRowView }) {
  return (
    <div class={`g9-row g9-c${row.colour}`}>
      <div class="g9-row-head">
        <span class="g9-game">{row.name}</span>
        <span class="g9-chip">
          <span class="g9-ring" aria-hidden="true"></span>
          {row.platform}
        </span>
      </div>
      <div class="g9-track">
        <span class="g9-last-bar" style={{ width: `${row.lastPct}%` }}></span>
        <span class="g9-now-bar" style={{ width: `${row.nowPct}%` }}></span>
        <span class="g9-mark" style={{ left: `${row.lastPct}%` }}></span>
      </div>
      <div class="g9-row-time">
        <span class="g9-now">{row.now}</span>
        <span class="g9-was">{row.last}</span>
      </div>
    </div>
  );
}

function Week({ week }: { week: PlayWeekView }) {
  return (
    <div class={`g9-week${week.now ? " g9-this" : ""}`}>
      <span class="g9-column">
        <span class="g9-fill" style={{ height: `${Math.max(week.pct, week.minutes === "" ? 0 : 4)}%` }}></span>
      </span>
      <span class="g9-week-label">{week.label}</span>
    </div>
  );
}

export function PlayTime({ view }: { view: PlayTimeR9View }) {
  return (
    <>
      <div class="g9-head">
        <span class="g9-by">{view.by}</span>
        <span class="g9-title">“How long did I play this week?”</span>
        <span class="g9-private">Private · not for guests</span>
      </div>
      <section class="g9-panel g9-total" aria-label="This week">
        <span class="g9-kicker">This week</span>
        <span class="g9-big">
          {view.hours === "" ? null : (
            <>
              {view.hours}
              <small>h</small>{" "}
            </>
          )}
          {view.minutes}
          <small>min</small>
        </span>
        <span class={`g9-versus g9-${view.versusTone}`}>{view.versus}</span>
        <span class="g9-compare">
          <span class="g9-this-bar" style={{ width: `${view.nowPct}%` }}></span>
          <span class="g9-that-bar" style={{ width: `${view.lastPct}%` }}></span>
        </span>
        <span class="g9-small">{view.lastLine}</span>
      </section>
      <section class="g9-panel g9-weeks" aria-label="Eight weeks">
        <span class="g9-kicker">Eight weeks</span>
        <div class="g9-bars">
          {view.weeks.map((week) => (
            <Week key={week.label} week={week} />
          ))}
        </div>
      </section>
      <section class="g9-panel g9-games" aria-label="Each game">
        <div class="g9-games-head">
          <span class="g9-kicker">Each game</span>
          <span class="g9-small">Bright: this week · faint behind: last week</span>
        </div>
        {view.empty ? <span class="g9-empty">Nothing played this week or last.</span> : null}
        {view.rows.map((row) => (
          <Row key={`${row.platform}:${row.name}`} row={row} />
        ))}
        {view.more === "" ? null : <span class="g9-more">{view.more}</span>}
      </section>
      <p class="g9-note">{[view.playing, view.check].filter((one) => one !== "").join(" · ")}</p>
    </>
  );
}

export function Spark({ view }: { view: SparkR9View }) {
  return (
    <div class={`g9-spark g9-${view.tone}`}>
      <span class="g9-cup" aria-hidden="true">
        <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <path d="M8 4h8v5a4 4 0 0 1-8 0z"></path>
          <path d="M8 6H5a3 3 0 0 0 3 4"></path>
          <path d="M16 6h3a3 3 0 0 1-3 4"></path>
          <path d="M12 13v4"></path>
          <path d="M8 20h8"></path>
        </svg>
      </span>
      <span class="g9-spark-words">
        <span class="g9-spark-kicker">{view.kicker}</span>
        <span class="g9-spark-name">{view.name}</span>
      </span>
    </div>
  );
}

export function drawGaming(box: HTMLElement, view: GamingView): void {
  take(box);
  render(<Gaming view={view} />, box);
}

export function forgetGaming(box: HTMLElement): void {
  release(box);
}

export function drawPlayTime(box: HTMLElement, view: PlayTimeR9View): void {
  take(box);
  render(<PlayTime view={view} />, box);
}

export function forgetPlayTime(box: HTMLElement): void {
  release(box);
}

export function drawSpark(box: HTMLElement, view: SparkR9View): void {
  take(box);
  render(<Spark view={view} />, box);
}

export function forgetSpark(box: HTMLElement): void {
  release(box);
}
