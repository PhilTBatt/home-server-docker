import type { WallPageWords } from "./code-words.js";

type Tab = { page: string; id: string; say: string; own: string[][]; alone: string[][]; around: ReadonlySet<string> };

const small = new Set("show see me us the my your our a an what which who how where i you we it is are am do does can of for to at on in and from up thing this that there here get let have look go be been being with about please just only page tab screen wall one 1 bit part view side".split(" "));
const asking = new Set("what which who how where i you we it that is are am do does can been being again with about".split(" "));
const tooPlain = new Set("after again that last first every other another next now back time day name all list".split(" "));
const filler = new Set("whole entire full once glance figure number stat detail info plan thing list bit part stuff side version section today coming date diary".split(" "));
const likeWords: Readonly<Record<string, string>> = { weekly: "week", monthly: "month", daily: "day", evening: "tonight", forecast: "weather", github: "code" };

export function wordsIn(words: string, keep: ReadonlySet<string> = new Set()): string[] {
  return words
    .replace(/\bnot (?:just |only |all )?(?:the |my |this )?[a-z]+/g, " ")
    .replace(/\bwi fi\b/g, "wifi")
    .replace(/\b(?:7|seven) days?\b/g, "week")
    .replace(/\bthis evening\b/g, "tonight")
    .split(" ")
    .map((word) => likeWords[word] ?? word.replace(/'s$/, "").replace(/([a-z]{3,})ing$/, "$1").replace(/([a-z]{3,})s$/, "$1"))
    .filter((word) => word !== "" && (keep.has(word) || !small.has(word)));
}

const tabs = new WeakMap<readonly WallPageWords[], Tab[]>();

function tabsOf(pages: readonly WallPageWords[], plain: (say: string) => string): Tab[] {
  const held = tabs.get(pages);
  if (held !== undefined) return held;
  const read = pages.flatMap((page) => {
    const around = new Set([page.title, ...page.say].flatMap((say) => wordsIn(plain(say))));
    const main = new Set(wordsIn(plain(page.title)));
    return (page.tabs ?? []).flatMap((tab): Tab[] => {
      if (tab.id === page.id || tab.say.length === 0) return [];
      const own = [tab.title, ...tab.say].map((say) => [...new Set(wordsIn(plain(say)).filter((word) => !main.has(word)))]).filter((words) => words.some((word) => !tooPlain.has(word)));
      const alone = tab.say.map((say) => [...new Set(wordsIn(plain(say), asking).filter((word) => !main.has(word)))]).filter((words) => words.length > 0 && !words.some((word) => asking.has(word)) && words.some((word) => !tooPlain.has(word)));
      return [{ page: page.id, id: tab.id, say: tab.say.find((say) => say.startsWith("show ")) ?? tab.say[0], own, alone, around }];
    });
  });
  tabs.set(pages, read);
  return read;
}

const only = (found: readonly Tab[]): string | null => (new Set(found.map((tab) => tab.id)).size === 1 ? found[0].say : null);

export function onlyThePage(page: WallPageWords, phrase: string, plain: (say: string) => string): boolean {
  const main = new Set(wordsIn(plain(page.title)));
  return wordsIn(plain(phrase)).every((word) => main.has(word));
}

export function tabInPage(pages: readonly WallPageWords[], page: string, words: string, plain: (say: string) => string): string | null {
  const said = new Set(wordsIn(words));
  return only(tabsOf(pages, plain).filter((tab) => tab.page === page && tab.own.some((own) => own.every((word) => said.has(word)))));
}

export function tabNamed(pages: readonly WallPageWords[], thing: string, plain: (say: string) => string): string | null {
  const said = new Set(wordsIn(thing, asking));
  if (said.size === 0) return null;
  return only(tabsOf(pages, plain).filter((tab) => tab.alone.some((own) => own.every((word) => said.has(word)) && [...said].every((word) => own.includes(word) || tab.around.has(word) || filler.has(word)))));
}
