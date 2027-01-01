import { useCallback, useEffect, useState } from "preact/hooks";
import { backLink, useBack } from "./back.js";

export type Place<Tab extends string> = { inside: boolean; tab: Tab; moved: boolean };
export type Tabs<Tab extends string> = readonly [Tab, ...Tab[]];
export type Address = { search: string; hash: string };

export const secondTapMs = 500;

export function placeAt<Tab extends string>(tabs: Tabs<Tab>, { search, hash }: Address): Place<Tab> {
  const asked = hash.replace(/^#/, "");
  const open = new URLSearchParams(search).get("open") ?? "";
  return { inside: asked !== "" || open !== "", tab: tabs.find((one) => one === asked) ?? tabs[0], moved: false };
}

export const goneIn = <Tab extends string>(place: Place<Tab>, tab?: Tab): Place<Tab> => ({ inside: true, tab: tab ?? place.tab, moved: true });

export const goneOut = <Tab extends string>(place: Place<Tab>): Place<Tab> => (place.inside ? { ...place, inside: false, moved: true } : place);

export function usePlace<Tab extends string>(start: Place<Tab>) {
  const [place, setPlace] = useState(start);
  const enter = useCallback((tab?: Tab) => setPlace((now) => goneIn(now, tab)), []);
  const toDoor = useCallback(() => setPlace(goneOut), []);
  useBack(place.inside, toDoor);
  useEffect(() => {
    if (place.inside || !place.moved) return undefined;
    const hold = (event: MouseEvent) => {
      if ((event.target as Partial<Element> | null)?.closest?.(backLink) == null) return;
      event.preventDefault();
      event.stopPropagation();
    };
    const free = () => window.removeEventListener("click", hold, true);
    window.addEventListener("click", hold, true);
    const timer = window.setTimeout(free, secondTapMs);
    return () => {
      window.clearTimeout(timer);
      free();
    };
  }, [place.inside, place.moved]);
  return { ...place, enter, toDoor };
}
