import { createDesignDesk, type DesignDesk } from "./desk.js";
import { createRenderer, type Renderer } from "./render.js";
import { createDesignStore, type DesignStore } from "./store.js";

export type DesignParts = { desk: DesignDesk; store: DesignStore; renderer: Renderer };

export function createDesignParts(options: { dir: string; most?: number; renderer?: Renderer }): DesignParts {
  return { desk: createDesignDesk({ most: options.most }), store: createDesignStore({ dir: options.dir }), renderer: options.renderer ?? createRenderer() };
}
