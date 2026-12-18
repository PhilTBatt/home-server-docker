import type { ComponentChildren } from "preact";
import { useEffect, useRef } from "preact/hooks";
import { useBack } from "./back.js";
import { CloseIcon } from "./icons.js";

const focusable = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function focusablesIn(root: HTMLElement): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>(focusable)].filter((one) => !one.hidden && one.getClientRects().length > 0);
}

export function trapTab(root: HTMLElement, event: KeyboardEvent): void {
  if (event.key !== "Tab") return;
  const all = focusablesIn(root);
  const first = all[0];
  const last = all[all.length - 1];
  if (first === undefined || last === undefined) {
    event.preventDefault();
    root.focus();
    return;
  }
  const active = document.activeElement;
  if (event.shiftKey && (active === first || active === root || !root.contains(active))) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && (active === last || !root.contains(active))) {
    event.preventDefault();
    first.focus();
  }
}

export function useFocusReturn(): void {
  useEffect(() => {
    const before = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    return () => {
      const back = before !== null && before.isConnected && before.getClientRects().length > 0 ? before : document.querySelector<HTMLElement>(".cs-name");
      window.setTimeout(() => {
        if (document.activeElement === null || document.activeElement === document.body) back?.focus();
      }, 0);
    };
  }, []);
}

export function Sheet({ title, onClose, children, full = false }: { title: string; onClose: () => void; children: ComponentChildren; full?: boolean }) {
  const panel = useRef<HTMLElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useFocusReturn();
  useBack(true, onClose);
  useEffect(() => {
    if (!panel.current?.contains(document.activeElement)) panel.current?.focus();
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        close.current();
      } else if (panel.current !== null) trapTab(panel.current, event);
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, []);
  return (
    <div class="cs-sheet-layer">
      <button type="button" class="cs-sheet-back" aria-label={`Close ${title.toLowerCase()}`} tabIndex={-1} onClick={onClose}></button>
      <section ref={panel} class={`cs-sheet${full ? " cs-sheet-full" : ""}`} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1}>
        <header class="cs-sheet-top">
          <h2>{title}</h2>
          <button type="button" class="cs-round" aria-label="Close" onClick={onClose}>
            <CloseIcon />
          </button>
        </header>
        <div class="cs-sheet-body">{children}</div>
      </section>
    </div>
  );
}
