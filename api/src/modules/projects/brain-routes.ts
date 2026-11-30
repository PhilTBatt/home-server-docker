import type { FastifyPluginAsync } from "fastify";
import type { BrainSearch } from "./brain.js";
import { notListed, projectsOff } from "./routes.js";
import { projectKey } from "./settings.js";
import type { Projects } from "./types.js";

export const brainOff = { error: "Searching the brain for a project is switched off: set PROJECTS_BRAIN=on in api/.env" };
export const brainGuest = { error: "The brain isn't searched in guest mode" };
export const brainFailed = { error: "The brain couldn't be searched just now" };

type Params = { owner: string; repo: string };

export const projectBrain: FastifyPluginAsync<{ projects?: Projects; brain?: BrainSearch; guestNow?: () => boolean; log?: (facts: Record<string, number | string>) => void }> = async (app, options) => {
  app.get<{ Params: Params }>("/:owner/:repo/brain", { logLevel: "warn" }, async (request, reply) => {
    if (options.projects === undefined) return reply.code(404).send(projectsOff);
    const project = options.projects.read().projects.find((one) => projectKey(one.owner, one.name) === projectKey(request.params.owner, request.params.repo));
    if (project === undefined) return reply.code(404).send(notListed);
    if (options.brain === undefined) return reply.code(404).send(brainOff);
    if (options.guestNow?.() === true) return reply.code(403).send(brainGuest);
    const started = Date.now();
    try {
      const found = await options.brain.find(project.name);
      options.log?.({ state: found.state, files: found.files.length, ms: Date.now() - started });
      if (found.state === "failed") return reply.code(503).send(brainFailed);
      return reply.header("cache-control", "no-store").send(found);
    } catch {
      options.log?.({ state: "failed", files: 0, ms: Date.now() - started });
      return reply.code(503).send(brainFailed);
    }
  });
};
