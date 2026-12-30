import type { ComponentChildren } from "preact";
import { useRef } from "preact/hooks";
import { p, type Piece } from "./shape.js";

export type StudioTab<Tab extends string = string> = Piece & { id: Tab; icon?: ComponentChildren };
export type StudioTabsProps<Tab extends string> = { label: string; tabs: readonly StudioTab<Tab>[]; on: Tab; onTab: (tab: Tab) => void };

export const panelId = `${p}-panel`;
export const tabId = (tab: string): string => `${p}-tab-${tab}`;

export function tabMove(count: number, at: number, key: string): number | null {
  if (count === 0) return null;
  if (key === "ArrowRight") return (at + 1) % count;
  if (key === "ArrowLeft") return at <= 0 ? count - 1 : at - 1;
  if (key === "Home") return 0;
  if (key === "End") return count - 1;
  return null;
}

export function StudioTabs<Tab extends string>({ label, tabs, on, onTab }: StudioTabsProps<Tab>) {
  const buttons = useRef(new Map<Tab, HTMLButtonElement>());
  const key = (event: KeyboardEvent) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const next = tabMove(tabs.length, tabs.findIndex((one) => one.id === on), event.key);
    const tab = next === null ? undefined : tabs[next];
    if (tab === undefined) return;
    event.preventDefault();
    onTab(tab.id);
    buttons.current.get(tab.id)?.focus();
  };
  return (
    <div class={`${p}-tabs`} role="tablist" aria-label={label} onKeyDown={key}>
      {tabs.map((one) => (
        <button
          key={one.id}
          type="button"
          ref={(button) => {
            if (button === null) buttons.current.delete(one.id);
            else buttons.current.set(one.id, button);
          }}
          role="tab"
          id={tabId(one.id)}
          class={`${p}-tab`}
          aria-selected={one.id === on ? "true" : "false"}
          aria-controls={panelId}
          tabIndex={one.id === on ? 0 : -1}
          onClick={() => onTab(one.id)}
        >
          {one.icon}
          <span>{one.name}</span>
        </button>
      ))}
    </div>
  );
}
