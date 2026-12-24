import { wallPages } from "./pages.js";
import { retiredPages, wallTabs } from "./tabs.js";

type Listed = { id: string; title: string; say: string[]; private: boolean };

export function findListed(pages: (Listed & { tabs?: Listed[] })[], id: string): Listed | undefined {
  const found = pages.find((page) => page.id === id) ?? pages.flatMap((page) => page.tabs ?? []).find((tab) => tab.id === id);
  return found === undefined ? undefined : { id: found.id, title: found.title, say: found.say, private: found.private };
}

export function listing(id: string, isPrivate: boolean): Listed {
  const known = [...wallPages, ...wallTabs, ...retiredPages].find((one) => one.id === id && one.say !== undefined && one.title !== undefined);
  if (known === undefined) throw new Error(`${id} isn't on the wall's list`);
  return { id, title: known.title ?? "", say: [...(known.say ?? [])], private: isPrivate };
}
