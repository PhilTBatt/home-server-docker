import { fresh, shortStatus, type SaveStatus } from "../../studio/autosave.js";
import { stepsToApp, useBack } from "../../studio/back.js";
import { menuMove, useMenu } from "../../studio/menu.js";
import { BackIcon, CaseIcon, ChecksIcon, DownIcon, LessonsIcon, ListIcon, MoreIcon, RedoIcon, UndoIcon, WallIcon } from "./icons.js";

export { menuMove };
export type { SaveStatus };

export type Chip = { words: string; short: string; tone: "fits" | "no" | "unknown" | "none" };

export const longName = 10;
export const wideName = 24;

export type TopBarProps = {
  name: string;
  status: SaveStatus;
  chip: Chip;
  canUndo: boolean;
  canRedo: boolean;
  menuOpen: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onName: () => void;
  onChecks: () => void;
  onMenu: (open: boolean) => void;
  onNew: () => void;
  onSaved?: () => void;
  onLessons?: () => void;
  extras?: readonly { id: string; name: string }[];
  onExtra?: (id: string) => void;
  onWall?: (() => void) | undefined;
};

function goBack(event: MouseEvent): void {
  const steps = stepsToApp(history.state);
  if (steps === null || event.ctrlKey || event.metaKey || event.shiftKey) return;
  event.preventDefault();
  history.go(steps);
}

export function TopBar(props: TopBarProps) {
  useBack(props.menuOpen, () => props.onMenu(false));
  const { more, menu, menuKey } = useMenu(props.menuOpen, props.onMenu);
  const short = props.status.words === fresh.words ? "New" : shortStatus(props.status);
  return (
    <header class="pc-top">
      <a class="pc-round pc-back" href="/#workshop" aria-label="Back to the hub" onClick={goBack}>
        <BackIcon />
      </a>
      <button type="button" class={`pc-name${props.name.length > longName ? " pc-name-long" : ""}${props.name.length > wideName ? " pc-name-wide" : ""}`} aria-label={`${props.name}: ${short}. Saved builds`} onClick={props.onName}>
        <span class="pc-name-icon">
          <CaseIcon />
          <span class={`pc-dot pc-dot-${props.status.kind}`}></span>
        </span>
        <span class="pc-name-words">
          <span class="pc-name-text">
            <span class="pc-name-only">{props.name}</span>
            <DownIcon />
          </span>
          <span class={`pc-status pc-status-${props.status.kind}`}>{short}</span>
        </span>
      </button>
      <button type="button" class={`pc-chip-checks pc-tone-${props.chip.tone}`} aria-label={`Checks: ${props.chip.words}`} onClick={props.onChecks}>
        <ChecksIcon />
        <span class="pc-chip-words pc-chip-short" aria-hidden="true">
          {props.chip.short}
        </span>
        <span class="pc-chip-words pc-chip-long" aria-hidden="true">
          {props.chip.words}
        </span>
      </button>
      <button type="button" class="pc-round" aria-label="Undo" disabled={!props.canUndo} onClick={props.onUndo}>
        <UndoIcon />
      </button>
      <button type="button" class="pc-round" aria-label="Redo" disabled={!props.canRedo} onClick={props.onRedo}>
        <RedoIcon />
      </button>
      <div class="pc-more">
        <button type="button" ref={more} class="pc-round" aria-label="More" aria-haspopup="menu" aria-expanded={props.menuOpen ? "true" : "false"} onClick={() => props.onMenu(!props.menuOpen)}>
          <MoreIcon />
        </button>
        {props.menuOpen ? (
          <div ref={menu} class="pc-menu" role="menu" aria-label="More" onKeyDown={menuKey}>
            <button type="button" class="pc-menu-item" role="menuitem" onClick={props.onSaved ?? props.onName}>
              <ListIcon />
              <span>Saved builds</span>
            </button>
            {props.onLessons !== undefined ? (
              <button type="button" class="pc-menu-item" role="menuitem" onClick={props.onLessons}>
                <LessonsIcon />
                <span>Lessons</span>
              </button>
            ) : null}
            <button type="button" class="pc-menu-item" role="menuitem" onClick={props.onChecks}>
              <ChecksIcon />
              <span>Every check</span>
            </button>
            <button type="button" class="pc-menu-item" role="menuitem" onClick={props.onNew}>
              <CaseIcon />
              <span>New build</span>
            </button>
            {(props.extras ?? []).map((extra) => (
              <button type="button" class="pc-menu-item" role="menuitem" onClick={() => props.onExtra?.(extra.id)}>
                <ListIcon />
                <span>{extra.name}</span>
              </button>
            ))}
            {props.onWall !== undefined ? (
              <button type="button" class="pc-menu-item" role="menuitem" onClick={props.onWall}>
                <WallIcon />
                <span>On the wall</span>
              </button>
            ) : null}
          </div>
        ) : null}
      </div>
    </header>
  );
}
