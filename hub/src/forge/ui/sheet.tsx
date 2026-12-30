import type { ComponentChildren } from "preact";
import { Sheet as Shared } from "../../studio/sheet.js";

export function Sheet({ title, onClose, children, full = false }: { title: string; onClose: () => void; children: ComponentChildren; full?: boolean }) {
  return (
    <Shared prefix="fg" focusBack=".stu-title-button, .stu-door h1" title={title} onClose={onClose} full={full}>
      {children}
    </Shared>
  );
}
