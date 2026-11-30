import type { FootballView } from "../football/types.js";

export type FootballPage = { kind: "football" } & FootballView;

export function footballPage(view: FootballView): FootballPage {
  return { kind: "football", ...view };
}
