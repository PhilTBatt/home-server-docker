import { tidyText } from "../network/network.js";
import { londonTime } from "../notify/daily.js";
import { monthOf } from "../projects/read.js";
import { projectKey } from "../projects/settings.js";
import { projectsCaps, type NextSteps, type ProjectMonth, type ProjectRead, type ProjectsPage, type ProjectsPageProject, type ProjectsRead, type TestsState } from "../projects/types.js";
import { failingConclusions } from "./github.js";

export function testsState(run: ProjectRead["tests"]): TestsState {
  if (run === null) return "other";
  if (run.status !== "completed") return run.status === "other" ? "other" : "running";
  if (run.conclusion === "success") return "passing";
  return run.conclusion !== null && failingConclusions.includes(run.conclusion) ? "failing" : "other";
}

function monthNow(project: ProjectRead, now: Date): Pick<ProjectMonth, "days" | "commits"> | null {
  if (project.month === null || project.month.month === londonTime(now).day.slice(0, 7)) return project.month;
  return project.source.state === "ok" ? monthOf(project.commits, now, false) : null;
}

export function projectsPageProject(project: ProjectRead, next: string | null, guest: boolean, now: Date, twin = false): ProjectsPageProject {
  const hide = guest && project.private !== false;
  const todos = project.todos;
  const month = monthNow(project, now);
  return {
    name: hide ? null : twin ? tidyText(`${project.owner}/${project.name}`, projectsCaps.wallName) : project.name,
    private: project.private !== false,
    state: project.source.state,
    lastAt: project.lastCommit?.at ?? null,
    lastMessage: hide || project.lastCommit === null ? null : tidyText(project.lastCommit.message, projectsCaps.wallMessage),
    days: month?.days ?? null,
    monthCommits: month?.commits ?? null,
    todos: todos === null ? null : { from: todos.from, count: todos.count, more: todos.more, items: hide ? [] : todos.items.slice(0, projectsCaps.wallTodos).map((item) => item.text) },
    actions: project.actions,
    tests: project.tests === null ? null : { state: testsState(project.tests), at: project.tests.updatedAt },
    next: guest ? null : next,
  };
}

export function projectsPage(read: ProjectsRead, steps: NextSteps, guest: boolean, now: Date): ProjectsPage {
  const twin = (project: ProjectRead) => read.projects.some((one) => one !== project && one.name.toLowerCase() === project.name.toLowerCase());
  return {
    kind: "projects",
    source: read.source,
    at: read.at,
    guest,
    projects: read.projects.slice(0, projectsCaps.projects).map((project) => projectsPageProject(project, steps.steps[projectKey(project.owner, project.name)]?.text ?? null, guest, now, twin(project))),
  };
}
