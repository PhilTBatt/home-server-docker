import { readRepos } from "../catchup/github.js";
import { projectsCaps } from "./types.js";

export type { ProjectsSettings } from "./types.js";

export const projectsEveryMs = 30 * 60_000;

export function readProjects(text: string): string[] | null {
  if (text === "") return [];
  const repos = readRepos(text);
  return repos === null || repos.length > projectsCaps.projects ? null : repos;
}

export function projectKey(owner: string, name: string): string {
  return `${owner}/${name}`.toLowerCase();
}
