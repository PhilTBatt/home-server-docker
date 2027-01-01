import type { ComponentChildren } from "preact";
import { shortStatus, fresh, type SaveStatus } from "../../studio/autosave.js";
import { goBack } from "../../studio/back.js";
import type { DoorPiece } from "../../studio/front.js";
import type { Guests } from "../../studio/guests.js";
import { TitleMenu } from "../../studio/title.js";
import { BackIcon, RedoIcon, UndoIcon } from "./icons.js";

export type { SaveStatus };
export type MenuItem = { id: string; name: string; icon: ComponentChildren; onPick: () => void };

export function BackToHub() {
  return (
    <a class="stu-back" href="/#studios" aria-label="Back to the hub" onClick={goBack}>
      <BackIcon />
    </a>
  );
}

export type TopBarProps = {
  name: string;
  status: SaveStatus;
  canUndo: boolean;
  canRedo: boolean;
  menuOpen: boolean;
  guests: Guests;
  yours: readonly DoorPiece[];
  on: string | null;
  strip: ComponentChildren;
  items: readonly MenuItem[];
  focused: boolean;
  onBack: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onMenu: (open: boolean) => void;
  onPick: (id: string) => void;
};

export function TopBar(props: TopBarProps) {
  return (
    <TitleMenu
      name={props.name}
      status={props.status.words === fresh.words ? "New" : shortStatus(props.status)}
      back={
        <button type="button" class="stu-back" aria-label="Back to the front page" onClick={props.onBack}>
          <BackIcon />
        </button>
      }
      tools={
        <>
          <button type="button" class="stu-tool" aria-label="Undo" disabled={!props.canUndo} onClick={props.onUndo}>
            <UndoIcon />
          </button>
          <button type="button" class="stu-tool" aria-label="Redo" disabled={!props.canRedo} onClick={props.onRedo}>
            <RedoIcon />
          </button>
        </>
      }
      open={props.menuOpen}
      onOpen={props.onMenu}
      guests={props.guests}
      yours={props.yours}
      on={props.on}
      onPick={props.onPick}
      strip={props.strip}
      focused={props.focused}
    >
      <div class="pc-title-items">
        {props.items.map((item) => (
          <button
            key={item.id}
            type="button"
            class="pc-title-item"
            onClick={() => {
              props.onMenu(false);
              item.onPick();
            }}
          >
            {item.icon}
            <span>{item.name}</span>
          </button>
        ))}
      </div>
    </TitleMenu>
  );
}
