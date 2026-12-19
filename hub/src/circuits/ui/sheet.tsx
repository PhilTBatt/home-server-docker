import type { ComponentChildren } from "preact";
import { focusablesIn, SheetFrame, trapTab, useFocusReturn as useFocusReturnTo } from "../../studio/sheet.js";
import { useBack } from "./back.js";

export { focusablesIn, trapTab };

export function useFocusReturn(): void {
  useFocusReturnTo(".cs-name");
}

export function Sheet({ title, onClose, children, full = false }: { title: string; onClose: () => void; children: ComponentChildren; full?: boolean }) {
  useBack(true, onClose);
  return (
    <SheetFrame prefix="cs" focusBack=".cs-name" title={title} onClose={onClose} full={full}>
      {children}
    </SheetFrame>
  );
}
