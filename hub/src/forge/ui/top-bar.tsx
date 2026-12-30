import type { ComponentChildren } from "preact";
import { fresh, shortStatus, type SaveStatus } from "../../studio/autosave.js";
import { goBack } from "../../studio/back.js";
import type { DoorPiece } from "../../studio/front.js";
import type { Guests } from "../../studio/guests.js";
import { TitleMenu } from "../../studio/title.js";
import { BackIcon, RedoIcon, UndoIcon } from "./icons.js";

export type { SaveStatus };

export const HubBack = () => (
  <a class="stu-back" href="/#studios" aria-label="Back to the hub" onClick={goBack}>
    <BackIcon />
  </a>
);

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
  children: ComponentChildren;
  focused: boolean;
  onDoor: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onMenu: (open: boolean) => void;
  onPick: (id: string) => void;
};

export function TopBar(props: TopBarProps) {
  return (
    <TitleMenu
      name={props.name}
      back={
        <button type="button" class="stu-back" aria-label="Back to the front of the studio" onClick={props.onDoor}>
          <BackIcon />
        </button>
      }
      status={props.status.words === fresh.words ? "New" : shortStatus(props.status)}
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
      {props.children}
    </TitleMenu>
  );
}
