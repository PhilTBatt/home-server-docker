import { hostOf, type SharedItem, type SharedView } from "./shared.js";

export const sharedLatestShown = 6;
export const sharedPrintShown = 10;

export type SharedRow = { title: string | null; text: string | null; host: string | null; print: boolean; at: string };
export type SharedPage = { kind: "shared"; total: number; printTotal: number; latest: SharedRow[]; print: SharedRow[] };

function rowOf(item: SharedItem): SharedRow {
  return { title: item.title, text: item.text, host: hostOf(item.link), print: item.print, at: item.at };
}

export function sharedPage(view: SharedView): SharedPage {
  const toPrint = view.items.filter((item) => item.print);
  return { kind: "shared", total: view.items.length, printTotal: toPrint.length, latest: view.items.slice(0, sharedLatestShown).map(rowOf), print: toPrint.slice(0, sharedPrintShown).map(rowOf) };
}
