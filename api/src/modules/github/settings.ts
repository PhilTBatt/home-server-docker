import { validToken } from "../catchup/github.js";

export type { GithubSettings } from "./types.js";

export const githubEveryMs = 30 * 60_000;

export function validGithubToken(text: string): boolean {
  return validToken(text);
}
