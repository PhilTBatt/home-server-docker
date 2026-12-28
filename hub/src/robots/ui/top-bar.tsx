import { shortStatus, type SaveStatus } from "../../studio/autosave.js";
import { stepsToApp, useBack } from "../../studio/back.js";
import { BackIcon, DownIcon, MoreIcon, RedoIcon, UndoIcon } from "../../studio/icons.js";
import { useMenu } from "../../studio/menu.js";

export type TopBarProps = { name: string; status: SaveStatus; canUndo: boolean; canRedo: boolean; menuOpen: boolean; onUndo: () => void; onRedo: () => void; onName: () => void; onMenu: (open: boolean) => void; onNew: () => void; onWall: () => void; onDrive: () => void; onProject?: () => void };

function goBack(event: MouseEvent): void {
  const steps = stepsToApp(history.state);
  if (steps === null || event.ctrlKey || event.metaKey || event.shiftKey) return;
  event.preventDefault();
  history.go(steps);
}

export function TopBar(props: TopBarProps) {
  useBack(props.menuOpen, () => props.onMenu(false));
  const { more, menu, menuKey } = useMenu(props.menuOpen, props.onMenu);
  const short = shortStatus(props.status);
  return (
    <header class="rb-top">
      <a class="rb-round rb-back" href="/#workshop" aria-label="Back to the hub" onClick={goBack}>
        <BackIcon prefix="rb" />
      </a>
      <button type="button" class="rb-name" aria-label={`${props.name}: ${short}. Saved robots`} onClick={props.onName}>
        <span class="rb-name-text">
          <span class="rb-name-only">{props.name}</span>
          <DownIcon prefix="rb" />
        </span>
        <span class={`rb-status rb-status-${props.status.kind}`}>{short}</span>
      </button>
      <button type="button" class="rb-round" aria-label="Undo" disabled={!props.canUndo} onClick={props.onUndo}>
        <UndoIcon prefix="rb" />
      </button>
      <button type="button" class="rb-round" aria-label="Redo" disabled={!props.canRedo} onClick={props.onRedo}>
        <RedoIcon prefix="rb" />
      </button>
      <div class="rb-more">
        <button type="button" ref={more} class="rb-round" aria-label="More" aria-haspopup="menu" aria-expanded={props.menuOpen ? "true" : "false"} onClick={() => props.onMenu(!props.menuOpen)}>
          <MoreIcon prefix="rb" />
        </button>
        {props.menuOpen ? <button type="button" class="rb-menu-back" aria-label="Close the menu" tabIndex={-1} onClick={() => props.onMenu(false)}></button> : null}
        {props.menuOpen ? (
          <div ref={menu} class="rb-menu" role="menu" aria-label="More" onKeyDown={menuKey}>
            <button type="button" class="rb-menu-item" role="menuitem" onClick={props.onName}>
              Saved robots
            </button>
            <button type="button" class="rb-menu-item" role="menuitem" onClick={props.onNew}>
              New robot
            </button>
            <button type="button" class="rb-menu-item" role="menuitem" onClick={props.onDrive}>
              Drive it on the TV
            </button>
            <button type="button" class="rb-menu-item" role="menuitem" onClick={props.onWall}>
              Watch runs on the TV
            </button>
            {props.onProject === undefined ? null : (
              <button type="button" class="rb-menu-item" role="menuitem" onClick={props.onProject}>
                Add to a project
              </button>
            )}
          </div>
        ) : null}
      </div>
    </header>
  );
}
