import { render } from "preact";
import type { CardView, ChartView, ImageView, NumberView, PartView, QuizView, StepsView, Tap } from "../canvas-card.js";

type Act = (tap: Tap) => void;

const drawn = new WeakSet<HTMLElement>();

function Lines({ lines }: { lines: string[] }) {
  return <>{lines.map((line, at) => (at === 0 ? line : [<br key={`b${at}`} />, line]))}</>;
}

export function HeadingPart({ part }: { part: { text: string } }) {
  return <h3 class="cv-heading">{part.text}</h3>;
}

export function TextPart({ part }: { part: { lines: string[] } }) {
  return (
    <p class="cv-text">
      <Lines lines={part.lines} />
    </p>
  );
}

export function NotePart({ part }: { part: { lines: string[] } }) {
  return (
    <p class="cv-note">
      <Lines lines={part.lines} />
    </p>
  );
}

export function NumberPart({ part }: { part: NumberView }) {
  return (
    <div class={`cv-number cv-${part.tone}`}>
      <div class="cv-number-row">
        <span class="cv-value">{part.value}</span>
        {part.unit === "" ? null : <span class="cv-unit">{part.unit}</span>}
        {part.arrow === "" && part.change === "" ? null : (
          <span class="cv-change">
            {part.arrow === "" ? null : <span class="cv-arrow" aria-hidden="true">{part.arrow}</span>}
            {part.change === "" ? null : <span class="cv-change-value">{part.change}</span>}
          </span>
        )}
      </div>
      <span class="cv-label">{part.label}</span>
      {part.changeLabel === "" ? null : <span class="cv-change-label">{part.changeLabel}</span>}
      {part.note === "" ? null : <span class="cv-number-note">{part.note}</span>}
    </div>
  );
}

export function ListPart({ part }: { part: { items: string[]; ordered: boolean; more: string } }) {
  const items = part.items.map((item, at) => (
    <li key={at} class="cv-item">
      {item}
    </li>
  ));
  return (
    <div class="cv-list-part">
      {part.ordered ? <ol class="cv-list cv-ordered">{items}</ol> : <ul class="cv-list">{items}</ul>}
      {part.more === "" ? null : <p class="cv-more">{part.more}</p>}
    </div>
  );
}

export function TablePart({ part }: { part: { columns: string[]; rows: string[][]; more: string } }) {
  return (
    <div class="cv-table-part">
      <table class="cv-table">
        <thead>
          <tr>
            {part.columns.map((column, at) => (
              <th key={at} class="cv-th">
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {part.rows.map((row, at) => (
            <tr key={at}>
              {row.map((cell, place) => (
                <td key={place} class={cell === "" ? "cv-td cv-empty" : "cv-td"}>
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {part.more === "" ? null : <p class="cv-more">{part.more}</p>}
    </div>
  );
}

export function ChartPart({ part }: { part: ChartView }) {
  return (
    <figure class={`cv-chart cv-${part.chart}`}>
      <svg class="cv-svg" width={part.width} height={part.height} viewBox={`0 0 ${part.width} ${part.height}`} role="img" aria-label={`A ${part.chart} chart`}>
        {part.grid.map((tick, at) => (
          <g key={`g${at}`}>
            <line class="cv-grid" x1={part.plot.left} x2={part.plot.right} y1={tick.y} y2={tick.y} />
            <text class="cv-axis" x={tick.x} y={tick.y} text-anchor="end" dominant-baseline="middle" font-size={part.font}>
              {tick.text}
            </text>
          </g>
        ))}
        {part.unit === "" ? null : (
          <text class="cv-axis cv-unit-mark" x={part.plot.left + 6} y={part.font * 0.8} font-size={part.font}>
            {part.unit}
          </text>
        )}
        {part.series.map((series, at) => (
          <g key={`s${at}`} class={`cv-series cv-${series.tone}`}>
            {series.bars.map((bar, place) => (
              <rect key={`r${place}`} class="cv-bar" x={bar.x} y={bar.y} width={bar.width} height={bar.height} rx={3} />
            ))}
            {series.paths.map((path, place) => (
              <path key={`p${place}`} class="cv-path" d={path} />
            ))}
            {series.dots.map((dot, place) => (
              <circle key={`d${place}`} class="cv-dot" cx={dot.x} cy={dot.y} r={5} />
            ))}
          </g>
        ))}
        {part.xLabels.map((label, at) => (
          <text key={`x${at}`} class="cv-axis" x={label.x} y={label.y} text-anchor="middle" font-size={part.font}>
            {label.text}
          </text>
        ))}
      </svg>
      {part.legend.length === 0 ? null : (
        <div class="cv-legend">
          {part.legend.map((entry, at) => (
            <span key={at} class={`cv-key cv-${entry.tone}`}>
              <span class="cv-swatch" aria-hidden="true"></span>
              {entry.name}
            </span>
          ))}
        </div>
      )}
      {part.note === "" ? null : <figcaption class="cv-chart-note">{part.note}</figcaption>}
    </figure>
  );
}

export function TimerPart({ part }: { part: { label: string; clock: string; done: boolean; doneText: string } }) {
  return (
    <div class={part.done ? "cv-timer cv-done" : "cv-timer"}>
      <span class="cv-timer-label">{part.label}</span>
      <span class="cv-clock">{part.done ? part.doneText : part.clock}</span>
    </div>
  );
}

export function ChecklistPart({ part, act }: { part: { items: { id: string; text: string; done: boolean }[]; more: string }; act: Act }) {
  return (
    <div class="cv-checklist-part">
      <ul class="cv-checklist">
        {part.items.map((item) => (
          <li key={item.id} class="cv-check-row">
            <button type="button" class={item.done ? "cv-check cv-ticked" : "cv-check"} data-cv-tap={`item:${item.id}`} aria-pressed={item.done ? "true" : "false"} onClick={() => act({ kind: "tick", item: item.id })}>
              <span class="cv-box" aria-hidden="true">
                {item.done ? "✓" : ""}
              </span>
              <span class="cv-check-text">{item.text}</span>
            </button>
          </li>
        ))}
      </ul>
      {part.more === "" ? null : <p class="cv-more">{part.more}</p>}
    </div>
  );
}

export function QuizPart({ part, act }: { part: QuizView; act: Act }) {
  return (
    <div class="cv-quiz">
      <div class="cv-quiz-top">
        <span class="cv-quiz-count">{part.count}</span>
        {part.summary === "" ? null : <span class="cv-summary">{part.summary}</span>}
        {part.next === "" ? null : (
          <button type="button" class="cv-action" data-cv-tap="next-question" onClick={() => act({ kind: "next-question" })}>
            {part.next}
          </button>
        )}
      </div>
      <p class="cv-question">
        <Lines lines={part.question} />
      </p>
      {part.answered ? (
        <div class={`cv-result cv-${part.tone}`}>
          <p class="cv-verdict">{part.verdict}</p>
          {part.feedback.length === 0 ? null : (
            <p class="cv-feedback">
              <Lines lines={part.feedback} />
            </p>
          )}
          <p class="cv-explain">
            <Lines lines={part.explain} />
          </p>
        </div>
      ) : (
        <div class="cv-options">
          {part.options.map((option, at) => (
            <button key={at} type="button" class="cv-option" data-cv-tap={`option:${at}`} onClick={() => act({ kind: "pick", choice: at })}>
              {option.text}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function ButtonsPart({ part, act }: { part: { prompt: string[]; buttons: { id: string; label: string; picked: boolean }[] }; act: Act }) {
  return (
    <div class="cv-buttons">
      <p class="cv-prompt">
        <Lines lines={part.prompt} />
      </p>
      <div class="cv-button-row">
        {part.buttons.map((button) => (
          <button key={button.id} type="button" class={button.picked ? "cv-action cv-picked" : "cv-action"} data-cv-tap={`button:${button.id}`} aria-pressed={button.picked ? "true" : "false"} onClick={() => act({ kind: "button", button: button.id })}>
            {button.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export function StepsPart({ part, act }: { part: StepsView; act: Act }) {
  return (
    <div class="cv-steps">
      <span class="cv-step-count">{part.count}</span>
      <h3 class="cv-step-heading">{part.heading}</h3>
      <p class="cv-step-text">
        <Lines lines={part.text} />
      </p>
      {part.extra === null ? null : <Part part={part.extra} act={act} />}
      <div class="cv-step-nav">
        {part.back ? (
          <button type="button" class="cv-action cv-back" data-cv-tap="step-back" onClick={() => act({ kind: "step", to: part.index - 1 })}>
            Back
          </button>
        ) : null}
        {part.next === "" ? null : (
          <button type="button" class="cv-action" data-cv-tap="step-next" onClick={() => act({ kind: "step", to: part.index + 1 })}>
            {part.next}
          </button>
        )}
        {part.finished ? <span class="cv-finished">Finished</span> : null}
      </div>
    </div>
  );
}

export function ImagePart({ part }: { part: ImageView }) {
  return (
    <figure class={`cv-picture cv-pic-${part.lines}`}>
      {part.src === "" ? <p class="cv-picture-box cv-picture-gone">{part.alt}</p> : <img class="cv-picture-box" src={part.src} alt={part.alt} width={part.width > 0 ? part.width : undefined} height={part.height > 0 ? part.height : undefined} decoding="async" draggable={false} />}
      <figcaption class="cv-picture-words">
        <span class="cv-caption">{part.caption}</span>
        {part.credit === "" ? null : <span class="cv-credit">{part.credit}</span>}
      </figcaption>
    </figure>
  );
}

export function Part({ part, act }: { part: PartView; act: Act }) {
  switch (part.type) {
    case "heading":
      return <HeadingPart part={part} />;
    case "text":
      return <TextPart part={part} />;
    case "note":
      return <NotePart part={part} />;
    case "number":
      return <NumberPart part={part} />;
    case "list":
      return <ListPart part={part} />;
    case "table":
      return <TablePart part={part} />;
    case "chart":
      return <ChartPart part={part} />;
    case "timer":
      return <TimerPart part={part} />;
    case "checklist":
      return <ChecklistPart part={part} act={act} />;
    case "quiz":
      return <QuizPart part={part} act={act} />;
    case "buttons":
      return <ButtonsPart part={part} act={act} />;
    case "steps":
      return <StepsPart part={part} act={act} />;
    case "image":
      return <ImagePart part={part} />;
  }
}

export function CanvasCard({ view, act }: { view: CardView; act: Act }) {
  const two = view.beside.length > 0;
  return (
    <div class="cv-frame">
      <header class="cv-head">
        <h2 class="cv-title">{view.title}</h2>
        <p class="cv-from">
          <span class="cv-by">{view.by}</span>
          {view.note === "" ? null : <span class="cv-sent">{view.note}</span>}
        </p>
      </header>
      <div class={two ? "cv-card cv-two" : "cv-card"}>
        <div class="cv-main">
          {view.main.map((part, at) => (
            <Part key={at} part={part} act={act} />
          ))}
        </div>
        {two ? (
          <div class="cv-beside">
            {view.beside.map((part, at) => (
              <Part key={at} part={part} act={act} />
            ))}
          </div>
        ) : null}
      </div>
    </div>
  );
}

export function drawCanvas(box: HTMLElement, view: CardView, act: Act): void {
  if (!drawn.has(box)) {
    box.replaceChildren();
    drawn.add(box);
  }
  render(<CanvasCard view={view} act={act} />, box);
}

export function forgetCanvas(box: HTMLElement): void {
  if (!drawn.has(box)) return;
  render(null, box);
  drawn.delete(box);
}
