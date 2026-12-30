import type { ComponentChildren } from "preact";
import { useContext } from "preact/hooks";
import { Sheet as Shared } from "../../studio/sheet.js";
import { TroubleContext, TroubleLine } from "./bits.js";

export function Sheet({ title, onClose, children, full = false }: { title: string; onClose: () => void; children: ComponentChildren; full?: boolean }) {
  const trouble = useContext(TroubleContext);
  return (
    <Shared prefix="rb" focusBack=".stu-title-button" title={title} onClose={onClose} full={full}>
      {trouble === null ? null : <TroubleLine {...trouble} />}
      {children}
    </Shared>
  );
}
