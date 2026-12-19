import { useEffect, useRef } from "preact/hooks";

export function menuMove(count: number, at: number, key: string): number | null {
  if (count === 0) return null;
  if (key === "ArrowDown") return at < 0 ? 0 : (at + 1) % count;
  if (key === "ArrowUp") return at < 0 ? count - 1 : (at - 1 + count) % count;
  if (key === "Home") return 0;
  if (key === "End") return count - 1;
  return null;
}

export function useMenu(open: boolean, onMenu: (open: boolean) => void) {
  const more = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const wasOpen = useRef(false);
  useEffect(() => {
    if (open) menu.current?.querySelector<HTMLElement>("[role^=menuitem]")?.focus();
    else if (wasOpen.current && (document.activeElement === null || document.activeElement === document.body)) more.current?.focus();
    wasOpen.current = open;
  }, [open]);
  const menuKey = (event: KeyboardEvent) => {
    const items = [...(menu.current?.querySelectorAll<HTMLElement>("[role^=menuitem]") ?? [])];
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      onMenu(false);
      more.current?.focus();
      return;
    }
    if (event.key === "Tab") {
      onMenu(false);
      return;
    }
    const next = menuMove(items.length, items.indexOf(document.activeElement as HTMLElement), event.key);
    if (next === null) return;
    event.preventDefault();
    items[next]?.focus();
  };
  return { more, menu, menuKey };
}
