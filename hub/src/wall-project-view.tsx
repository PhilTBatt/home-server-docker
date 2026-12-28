import { render } from "preact";
import type { ProjectView } from "../wall-projects-r9.js";

const drawn = new WeakSet<HTMLElement>();

export function ProjectPage({ view }: { view: ProjectView }) {
  return (
    <>
      <div class="pjp-head">
        <span class="pj-by">{view.by}</span>
        <h1 class="pjp-name" style={{ fontSize: `${view.nameSize}px` }}>
          {view.name}
          {view.locked ? <span class="pjo-lock">Private</span> : null}
        </h1>
        <span class="pjp-last">
          {view.last}
          {view.message === "" ? null : <span class="pjp-message">{`: ${view.message}`}</span>}
        </span>
      </div>
      <section class="pjp-progress" aria-label="Progress">
        <span class="pjp-kicker">Progress</span>
        <div class="pjp-stats">
          {view.stats.map((stat) => (
            <span key={stat.label} class={`pjp-stat${stat.warm ? " pjo-warm" : ""}`}>
              <span class="pjp-stat-value">{stat.value}</span>
              <span class="pjp-stat-label">{stat.label}</span>
            </span>
          ))}
        </div>
        <div class="pjp-days" role="img" aria-label={view.daysLabel}>
          {view.days.map((day, i) => (
            <span key={i} class={`pjp-day d-${day.tone}${day.today ? " pjp-today" : ""}`}></span>
          ))}
        </div>
        <div class="pjp-days-words" aria-hidden="true">
          <span>4 weeks ago</span>
          <span class="pjp-days-label">{view.daysLabel}</span>
          <span>today</span>
        </div>
        <p class={`pjp-next${view.nextEmpty ? " pjp-next-empty" : ""}`}>
          <span class="pjp-next-label">Next step</span>
          <span class="pjp-next-text">{view.next}</span>
        </p>
      </section>
      <section class={`pjp-broken${view.broken.length === 0 ? " pjp-fine" : ""}`} aria-label="What's broken">
        <span class="pjp-kicker">What's broken</span>
        {view.broken.length === 0 ? (
          <span class="pjp-none">
            <span class="pjp-none-dot" aria-hidden="true"></span>
            {view.calm}
          </span>
        ) : null}
        {view.broken.length === 0 ? <span class="pjp-fine-detail">{view.fine}</span> : <span class="pjp-count">{view.broken.length === 1 ? "1 thing broken" : `${view.broken.length} things broken`}</span>}
        {view.broken.map((item) => (
          <div key={item.title} class="pjp-item">
            <span class="pjp-item-title">{item.title}</span>
            <span class="pjp-item-detail">{item.detail}</span>
            {item.when === "" ? null : <span class="pjp-item-when">{item.when}</span>}
          </div>
        ))}
      </section>
      <section class="pjp-commits" aria-label="Recent commits">
        <span class="pjp-kicker">Commits</span>
        {view.commits.length === 0 ? <span class="pjp-empty">{view.commitsEmpty}</span> : null}
        {view.commits.map((commit, i) => (
          <div key={i} class="pjp-commit">
            <span class="pjp-commit-when">{commit.when}</span>
            <span class="pjp-commit-message">{commit.message}</span>
          </div>
        ))}
      </section>
      <section class="pjp-todos" aria-label="Open to-dos">
        <span class="pjp-kicker">{view.todosHead}</span>
        {view.todosEmpty === "" ? null : <span class="pjp-empty">{view.todosEmpty}</span>}
        {view.todos.map((todo, i) => (
          <span key={i} class="pjp-todo">
            {todo}
          </span>
        ))}
        {view.todosMore === "" ? null : <span class="pjp-more">{view.todosMore}</span>}
      </section>
      <section class="pjp-brain" aria-label="What the brain knows">
        <span class="pjp-kicker">{view.brainHead}</span>
        {view.notes.length === 0 ? <span class="pjp-empty">{view.brainEmpty}</span> : null}
        {view.notes.map((note) => (
          <div key={note.path} class="pjp-note-one">
            <span class="pjp-note-text">{`\u201c${note.text}\u201d`}</span>
            <span class="pjp-note-path">{note.path}</span>
          </div>
        ))}
      </section>
      <p class="pjp-foot">{view.note}</p>
    </>
  );
}

export function drawProject(box: HTMLElement, view: ProjectView): void {
  if (!drawn.has(box)) {
    box.replaceChildren();
    drawn.add(box);
  }
  render(<ProjectPage view={view} />, box);
}

export function forgetProject(box: HTMLElement): void {
  if (!drawn.has(box)) return;
  render(null, box);
  drawn.delete(box);
}
