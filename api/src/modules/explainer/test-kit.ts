import type { Caller } from "../../caller.js";
import { emptyDesign, type Design } from "../forge/model.js";
import type { Explanation, Moment } from "./format.js";

export const hubPage = "https://hub.home";
export const callers: readonly Caller[] = ["login", "hub", "jarvis", "wall", "deckbuilder", "location", "board", "gadget", "none"];

export function ids(): () => string {
  let n = 0;
  return () => (++n).toString(16).padStart(8, "0");
}

export function exampleDesign(): Design {
  return { ...emptyDesign(), parts: [{ id: "arm", name: "Example arm", colour: "blue", at: [0, 0, 0], turn: [0, 0, 0], shape: { kind: "box", size: [40, 12, 4] }, does: "" }] };
}

export function moment(id: string, say: string): Moment {
  return { id, title: "Example title", say, look: "real", view: { on: ["arm"], from: [20, 15] } };
}

export function example(name = "Example film", says: readonly string[] = ["Example words one.", "Example words two."]): Explanation {
  return { v: 1, name, about: "", scale: 1, stage: "bench", from: { design: exampleDesign() }, surfaces: {}, coils: [], marks: [], trails: [], faces: [], runs: [], moments: says.map((say, at) => moment(`m${at + 1}`, say)), notes: [], sources: [] };
}
