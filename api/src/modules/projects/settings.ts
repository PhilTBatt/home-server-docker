import { readRepos } from "../catchup/github.js";
import { projectsCaps, type ProjectsSettings } from "./types.js";

export type { ProjectsSettings } from "./types.js";

export const projectsEveryMs = 30 * 60_000;
export const projectsListEveryMs = 60 * 60_000;

export function projectsOn(settings: ProjectsSettings): boolean {
  return settings.token !== "";
}

export function projectsListed(settings: ProjectsSettings): boolean {
  return settings.repos.length > 0;
}

export function readProjects(text: string): string[] | null {
  if (text === "") return [];
  const repos = text.split(",");
  if (repos.length > projectsCaps.projects || repos.some((repo) => readRepos(repo) === null)) return null;
  return new Set(repos.map((repo) => repo.toLowerCase())).size === repos.length ? repos : null;
}

export function projectKey(owner: string, name: string): string {
  return `${owner}/${name}`.toLowerCase();
}
