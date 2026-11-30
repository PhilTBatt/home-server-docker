import { render } from "preact";
import type { MorningCalendarModule, MorningModule, MorningPageView, MorningRemindersModule, MorningTrainModule, MorningWeatherModule } from "../wall-morning.js";

const drawn = new WeakSet<HTMLElement>();

function Weather({ module }: { module: MorningWeatherModule }) {
  return (
    <section class="mr-card mr-k-weather" aria-label="Outside">
      <span class="mr-label">Outside</span>
      <div class="mr-weather-now">
        {module.temp !== "" && <span class="mr-temp">{module.temp}</span>}
        <span class="mr-sky">{module.sky}</span>
        {module.rain.length > 0 && (
        <div class="mr-rain" role="img" aria-label={`Chance of rain by the hour: ${module.rain.map((one) => `${one.hour}:00 ${one.chance}`).join(", ")}`}>
          {module.rain.map((one) => (
            <div key={one.hour} class="mr-rain-hour">
              <span class="mr-rain-bar" aria-hidden="true" style={{ transform: `scaleY(${Math.max(0.04, one.level)})` }}></span>
              <span class="mr-rain-time">{one.hour}</span>
            </div>
          ))}
          </div>
        )}
      </div>
      <span class="mr-summary">{module.summary}</span>
      <span class="mr-credit">{module.credit}</span>
    </section>
  );
}

function Reminders({ module }: { module: MorningRemindersModule }) {
  return (
    <section class="mr-card mr-k-reminders" aria-label="For today">
      <span class="mr-label">{module.title}</span>
      <ul class="mr-list">
        {module.rows.map((row, i) => (
          <li key={`${row.at}-${i}`} class="mr-row">
            <span class="mr-at">{row.at}</span>
            <span class="mr-what">{row.text}</span>
          </li>
        ))}
      </ul>
      {module.quiet !== "" && <span class="mr-quiet">{module.quiet}</span>}
    </section>
  );
}

function Calendar({ module }: { module: MorningCalendarModule }) {
  return (
    <section class="mr-card mr-k-calendar" aria-label="Calendar">
      <span class="mr-label">{module.title}</span>
      {module.head !== null && (
        <div class={`mr-head${module.head.tentative ? " mr-maybe" : ""}`}>
          <span class="mr-head-main">
            <span class="mr-head-when">{module.head.when}</span> {module.head.title}
          </span>
          {module.head.sub !== "" && <span class="mr-head-sub">{module.head.sub}</span>}
        </div>
      )}
      {module.rest.length > 0 && (
        <ul class="mr-list">
          {module.rest.map((line, i) => (
            <li key={`${line.when}-${i}`} class={`mr-row${line.now ? " mr-now" : ""}${line.tentative ? " mr-maybe" : ""}`}>
              <span class="mr-at">{line.when}</span>
              <span class="mr-what">{line.title}</span>
            </li>
          ))}
        </ul>
      )}
      {module.note !== "" && <span class="mr-quiet">{module.note}</span>}
    </section>
  );
}

function Train({ module }: { module: MorningTrainModule }) {
  return (
    <section class="mr-card mr-k-train" aria-label="Your train">
      <div class="mr-train-top">
        <span class="mr-label">Your train</span>
        <span class={`mr-status t-${module.tone}`}>{module.status}</span>
      </div>
      <div class="mr-train-title">
        <span class="mr-train-main">{module.title}</span>
        {module.arrive !== "" && <span class="mr-train-arrive">{module.arrive}</span>}
      </div>
      {module.stops.length > 0 && (
        <div class="mr-line" role="img" aria-label={module.stops.map((stop) => `${stop.name} ${stop.time}`).join(", ")}>
          <span class="mr-track" aria-hidden="true"></span>
          <span class="mr-ride" aria-hidden="true"></span>
          {module.stops.map((stop, i) => (
            <div key={`${stop.name}-${i}`} class={`mr-stop${stop.change ? " mr-change" : ""}`}>
              <span class="mr-stop-dot" aria-hidden="true"></span>
              <span class="mr-stop-name">{stop.name}</span>
              <span class="mr-stop-time">{stop.time}</span>
            </div>
          ))}
        </div>
      )}
      {module.change !== "" && <span class="mr-train-change">{module.change}</span>}
      {module.others.map((one, i) => (
        <span key={`${one.leaves}-${i}`} class={`mr-train-other t-${one.tone}`}>
          {i === 0 ? "If you miss it: " : "Then: "}
          {one.leaves}
          {one.arrives === "" ? "" : `, in at ${one.arrives}`}
          {one.status === "On time" ? "" : ` (${one.status.toLowerCase()})`}
          {one.change === "" ? "" : ` · ${one.change}`}
        </span>
      ))}
    </section>
  );
}

function Module({ module }: { module: MorningModule }) {
  if (module.kind === "weather") return <Weather module={module} />;
  if (module.kind === "reminders") return <Reminders module={module} />;
  if (module.kind === "calendar") return <Calendar module={module} />;
  return <Train module={module} />;
}

export function MorningPage({ view }: { view: MorningPageView }) {
  return (
    <div class={`mr-page ${view.office ? "mr-office" : "mr-home"}`}>
      <div class="mr-top">
        <span class="mr-kicker">{view.kicker}</span>
        <span class="mr-wake">{view.wake}</span>
      </div>
      <div class="mr-hints">
        {view.hints.map((hint, i) => (
          <span key={i} class={`mr-hint t-${hint.tone}`}>
            {hint.text}
          </span>
        ))}
      </div>
      <span class="mr-badge">{view.badge}</span>
      <p class="mr-clock" aria-hidden="true">
        <span>{view.hours}</span>
        <span class="mr-colon">:</span>
        <span>{view.minutes}</span>
      </p>
      <div class="mr-lead">
        {view.lead !== null && <span class={`mr-lead-chip t-${view.lead.tone}${view.lead.pulse ? " mr-pulse" : ""}`}>{view.lead.text}</span>}
        {view.leadNote !== "" && <span class="mr-lead-note">{view.leadNote}</span>}
      </div>
      <div class={`mr-left mr-n${view.left.length}${view.wide ? " mr-wide" : ""}`}>
        {view.left.map((module) => (
          <Module key={module.kind} module={module} />
        ))}
      </div>
      <div class={`mr-right mr-n${view.right.length}`}>
        {view.gap && <div class="mr-gap" aria-hidden="true"></div>}
        {view.right.map((module) => (
          <Module key={module.kind} module={module} />
        ))}
      </div>
    </div>
  );
}

export function drawMorning(box: HTMLElement, view: MorningPageView): void {
  if (!drawn.has(box)) {
    box.replaceChildren();
    drawn.add(box);
  }
  render(<MorningPage view={view} />, box);
}

export function forgetMorning(box: HTMLElement): void {
  if (!drawn.has(box)) return;
  render(null, box);
  drawn.delete(box);
}
