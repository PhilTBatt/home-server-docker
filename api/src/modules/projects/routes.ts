import type { FastifyPluginAsync } from "fastify";
import { isObject } from "../network/ask.js";
import { NextNotSaved, readNextText } from "./next.js";
import { projectKey } from "./settings.js";
import type { NextStore, NextSteps, ProjectAnswer, ProjectRead, Projects, ProjectsAnswer } from "./types.js";

export const projectsOff = { error: "The projects page is switched off: set PROJECTS_GITHUB_TOKEN in api/.env (and PROJECTS, if you want to pick the repos)" };
export const notListed = { error: "That repo isn't one of the projects" };
export const badNext = { error: "The next step must be text of up to 200 characters, or null to clear it" };
export const nextUnreadable = { error: "The next steps file can't be read, so it isn't written over: check api/data/projects/next.json" };
export const projectGuest = { error: "Private projects aren't shown in guest mode" };
export const nextGuest = { error: "The hub's in guest mode, so next steps are hidden and stay as they are until that's off" };
export const nextNotSaved = { error: "The next step couldn't be saved" };

export function withNext(project: ProjectRead, steps: NextSteps): ProjectAnswer {
  return { ...project, next: steps.steps[projectKey(project.owner, project.name)] ?? null };
}

export function projectsAnswer(read: ReturnType<Projects["read"]>, steps: NextSteps): ProjectsAnswer {
  return { source: read.source, at: read.at, nextState: steps.state, projects: read.projects.map((project) => withNext(project, steps)) };
}

type Params = { owner: string; repo: string };

export const projects: FastifyPluginAsync<{ projects?: Projects; next?: NextStore; guestNow?: () => boolean; log?: (facts: Record<string, number | string>) => void }> = async (app, options) => {
  const find = (params: Params): ProjectRead | undefined => options.projects?.read().projects.find((project) => projectKey(project.owner, project.name) === projectKey(params.owner, params.repo));

  app.get("/", async (_request, reply) => {
    if (options.projects === undefined || options.next === undefined) return reply.code(404).send(projectsOff);
    const read = options.projects.read();
    const steps = await options.next.read();
    if (options.guestNow?.() !== true) return reply.header("cache-control", "no-store").send(projectsAnswer(read, steps));
    return reply.header("cache-control", "no-store").send(projectsAnswer({ ...read, projects: read.projects.filter((project) => project.private === false) }, { state: steps.state, steps: {} }));
  });

  app.get<{ Params: Params }>("/:owner/:repo", { logLevel: "warn" }, async (request, reply) => {
    if (options.projects === undefined || options.next === undefined) return reply.code(404).send(projectsOff);
    const project = find(request.params);
    if (project === undefined) return reply.code(404).send(notListed);
    if (options.guestNow?.() === true) return project.private === false ? reply.header("cache-control", "no-store").send({ ...project, next: null }) : reply.code(403).send(projectGuest);
    return reply.header("cache-control", "no-store").send(withNext(project, await options.next.read()));
  });

  app.put<{ Params: Params }>("/:owner/:repo/next", { logLevel: "warn", bodyLimit: 4096 }, async (request, reply) => {
    if (options.projects === undefined || options.next === undefined) return reply.code(404).send(projectsOff);
    const project = find(request.params);
    if (project === undefined) return reply.code(404).send(notListed);
    if (options.guestNow?.() === true) return reply.code(409).send(nextGuest);
    const body = request.body;
    if (!isObject(body) || Object.keys(body).length !== 1 || !("text" in body)) return reply.code(400).send(badNext);
    const text = readNextText(body.text);
    if (text === undefined) return reply.code(400).send(badNext);
    const listed = options.projects.read().projects.map((one) => projectKey(one.owner, one.name));
    try {
      const next = await options.next.set(projectKey(project.owner, project.name), text, listed);
      options.log?.({ event: next === null ? "cleared" : "set", length: next === null ? 0 : [...next.text].length });
      return reply.header("cache-control", "no-store").send({ next });
    } catch (error) {
      if (error instanceof NextNotSaved) return reply.code(409).send(nextUnreadable);
      return reply.code(500).send(nextNotSaved);
    }
  });
};
