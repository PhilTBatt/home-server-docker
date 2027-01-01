import { goBack } from "../../studio/back.js";
import { BackIcon } from "./icons.js";

export type Item = { id: string; name: string };

export const HubBack = () => (
  <a class="stu-back" href="/#studios" aria-label="Back to the hub" onClick={goBack}>
    <BackIcon />
  </a>
);

export const DoorBack = ({ onBack }: { onBack: () => void }) => (
  <button type="button" class="stu-back" aria-label="Back to all the films" onClick={onBack}>
    <BackIcon />
  </button>
);

export function FilmMenu({ items, onItem }: { items: readonly Item[]; onItem: (id: string) => void }) {
  return items.length === 0 ? null : (
    <div class="xp-menu">
      {items.map((item) => (
        <button key={item.id} type="button" class="xp-menu-item" onClick={() => onItem(item.id)}>
          {item.name}
        </button>
      ))}
    </div>
  );
}
