import type { ComponentChildren } from "preact";
import { Sheet as Shared } from "../../studio/sheet.js";

export function Sheet({ title, onClose, children, full = false }: { title: string; onClose: () => void; children: ComponentChildren; full?: boolean }) {
  return (
    <Shared prefix="rb" focusBack=".rb-name" title={title} onClose={onClose} full={full}>
      {children}
    </Shared>
  );
}
