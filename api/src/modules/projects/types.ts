import type { SourceState } from "../beszel/types.js";
import type { GithubRun } from "../github/types.js";

export type { SourceState };
export type ProjectsSettings = { repos: string[]; token: string };
export type ProjectsSource = { state: "ok" | "reading" | "failed"; why: string | null };

export type ProjectCommit = { sha: string; at: string; message: string };
export type ProjectMonth = { month: string; days: number; commits: number; more: boolean };
export type TodoSource = "file" | "issues" | "none";
export type ProjectTodo = { text: string; number: number | null };
export type ProjectTodos = { from: TodoSource; count: number; more: boolean; items: ProjectTodo[] };
export type ProjectRead = {
  owner: string;
  name: string;
  source: ProjectsSource;
  at: string | null;
  private: boolean | null;
  pushedAt: string | null;
  defaultBranch: string;
  lastCommit: ProjectCommit | null;
  commits: ProjectCommit[];
  month: ProjectMonth | null;
  todos: ProjectTodos | null;
  actions: boolean | null;
  tests: GithubRun | null;
};
export type ProjectsRead = { source: ProjectsSource; at: string | null; projects: ProjectRead[] };
export type Projects = { read(): ProjectsRead; refresh(): Promise<ProjectsRead>; start(): void; stop(): void };

export type ProjectNext = { text: string; at: string };
export type NextSteps = { state: "ok" | "failed"; steps: Record<string, ProjectNext> };
export type NextStore = { read(): Promise<NextSteps>; set(key: string, text: string | null, listed: readonly string[]): Promise<ProjectNext | null> };

export type ProjectAnswer = ProjectRead & { next: ProjectNext | null };
export type ProjectsAnswer = { source: ProjectsSource; at: string | null; nextState: "ok" | "failed"; projects: ProjectAnswer[] };

export type TestsState = "passing" | "failing" | "running" | "other";
export type ProjectsPageProject = {
  name: string | null;
  private: boolean;
  state: "ok" | "reading" | "failed";
  lastAt: string | null;
  lastMessage: string | null;
  days: number | null;
  monthCommits: number | null;
  todos: { from: TodoSource; count: number; more: boolean; items: string[] } | null;
  actions: boolean | null;
  tests: { state: TestsState; at: string | null } | null;
  next: string | null;
};
export type ProjectsPage = { kind: "projects"; source: ProjectsSource; at: string | null; guest: boolean; projects: ProjectsPageProject[] };

export const projectsCaps = { projects: 12, listed: 100, commits: 30, monthPages: 2, perPage: 100, message: 120, todos: 20, todo: 100, todoFileBytes: 64 * 1024, todoLines: 2000, issues: 50, next: 200, wallTodos: 3, wallMessage: 80, wallName: 100 } as const;
export const projectsLimits = { commits: 1_000_000, count: 1_000_000_000 } as const;
