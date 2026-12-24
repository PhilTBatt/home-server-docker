import { existsSync } from "node:fs";
import { registerHooks } from "node:module";

registerHooks({
  resolve(specifier, context, next) {
    if (/^\.\.?\/.*\.js$/.test(specifier) && context.parentURL?.includes("/api/src/") === true) {
      const source = new URL(specifier.replace(/\.js$/, ".ts"), context.parentURL);
      if (existsSync(source)) return next(source.href, context);
    }
    return next(specifier, context);
  },
});

export async function hubSource<Exports>(path: string): Promise<Exports> {
  return (await import(new URL(`../../api/src/${path}`, import.meta.url).href)) as Exports;
}
