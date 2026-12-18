import { londonNow } from "../trains/alerts.js";
import type { NotebookEntry } from "./book.js";
import { cutWhole } from "../../unseen.js";

export const kindWords: Record<NotebookEntry["kind"], string> = { board: "Board", print: "Print", simulation: "Simulation", experiment: "Experiment" };

export function londonClock(at: Date): string {
  const when = londonNow(at);
  return `${when.day} ${String(Math.floor(when.minutes / 60)).padStart(2, "0")}:${String(when.minutes % 60).padStart(2, "0")}`;
}

export function notebookNote(entry: NotebookEntry): { title: string; text: string } {
  const photos = entry.photos.length === 0 ? "none" : `${entry.photos.length}, kept on the hub (lab notebook entry ${entry.id})`;
  const lines = [`# Lab notebook: ${entry.title}`, "", `- Kind: ${kindWords[entry.kind]}`, `- Logged: ${londonClock(new Date(entry.at))} (London)`, `- Photos: ${photos}`, ""];
  if (entry.notes !== "") lines.push(entry.notes, "");
  return { title: cutWhole(`Lab notebook ${entry.title}`, 80), text: lines.join("\n") };
}
