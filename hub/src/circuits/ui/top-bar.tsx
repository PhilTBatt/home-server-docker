import type { ComponentChildren } from "preact";
import { goBack } from "../../studio/back.js";
import { BackIcon } from "../../studio/icons.js";
import { p } from "../../studio/shape.js";
import { BoardsIcon, LessonIcon, ListIcon, PlusIcon, ProjectIcon, RedoIcon, TickIcon, UndoIcon, WallIcon } from "./icons.js";

export type MenuProps = {
  onOwn?: (() => void) | undefined;
  onNew: () => void;
  onReady: () => void;
  onLessons: () => void;
  onChecks: () => void;
  onSaved?: (() => void) | undefined;
  onProject?: (() => void) | undefined;
  onWall?: (() => void) | undefined;
};

export function HubLink() {
  return (
    <a class="stu-back" href="/#studios" aria-label="Back to the hub" onClick={goBack}>
      <BackIcon prefix={p} size={26} />
    </a>
  );
}

export function DoorButton({ onDoor }: { onDoor: () => void }) {
  return (
    <button type="button" class="stu-back" aria-label="Back to all your circuits" onClick={onDoor}>
      <BackIcon prefix={p} size={26} />
    </button>
  );
}

function Tool({ name, disabled, onClick, children }: { name: string; disabled: boolean; onClick: () => void; children: ComponentChildren }) {
  return (
    <button type="button" class="stu-tool" aria-label={name} disabled={disabled} onClick={onClick}>
      {children}
    </button>
  );
}

export function Tools({ canUndo, canRedo, onUndo, onRedo }: { canUndo: boolean; canRedo: boolean; onUndo: () => void; onRedo: () => void }) {
  return (
    <>
      <Tool name="Undo" disabled={!canUndo} onClick={onUndo}>
        <UndoIcon />
      </Tool>
      <Tool name="Redo" disabled={!canRedo} onClick={onRedo}>
        <RedoIcon />
      </Tool>
    </>
  );
}

export function MenuItems(props: MenuProps) {
  return (
    <div class="cs-menu">
      {props.onOwn !== undefined ? (
        <button type="button" class="cs-menu-item" onClick={props.onOwn}>
          <BoardsIcon />
          <span>Back to my circuit</span>
        </button>
      ) : null}
      <button type="button" class="cs-menu-item" onClick={props.onNew}>
        <PlusIcon />
        <span>New circuit</span>
      </button>
      <button type="button" class="cs-menu-item" onClick={props.onReady}>
        <BoardsIcon />
        <span>Ready-made</span>
      </button>
      <button type="button" class="cs-menu-item" onClick={props.onLessons}>
        <LessonIcon />
        <span>Lessons</span>
      </button>
      <button type="button" class="cs-menu-item" onClick={props.onChecks}>
        <TickIcon />
        <span>Kit checks</span>
      </button>
      {props.onSaved !== undefined ? (
        <button type="button" class="cs-menu-item" onClick={props.onSaved}>
          <ListIcon />
          <span>Saved circuits</span>
        </button>
      ) : null}
      {props.onProject !== undefined ? (
        <button type="button" class="cs-menu-item" onClick={props.onProject}>
          <ProjectIcon />
          <span>Add to a project</span>
        </button>
      ) : null}
      {props.onWall !== undefined ? (
        <button type="button" class="cs-menu-item" onClick={props.onWall}>
          <WallIcon />
          <span>On the wall</span>
        </button>
      ) : null}
    </div>
  );
}
