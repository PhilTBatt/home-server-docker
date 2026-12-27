import { shortStatus, type SaveStatus } from "../../studio/autosave.js";
import { menuMove, useMenu } from "../../studio/menu.js";
import { stepsToApp, useBack } from "./back.js";
import { BackIcon, BoardsIcon, BuildIcon, CameraIcon, CloseIcon, DownIcon, JoinedIcon, LessonIcon, ListIcon, MoreIcon, ProjectIcon, RedoIcon, TickIcon, UndoIcon, WallIcon } from "./icons.js";

export { menuMove };
export type { SaveStatus };

export type TopBarProps = {
  name: string;
  status: SaveStatus;
  canUndo: boolean;
  canRedo: boolean;
  menuOpen: boolean;
  showJoined: boolean;
  views: readonly { id: string; name: string }[];
  view: string;
  onUndo: () => void;
  onRedo: () => void;
  onName: () => void;
  onMenu: (open: boolean) => void;
  onJoined: () => void;
  onNeeds: () => void;
  onBuild?: (() => void) | undefined;
  onLessons: () => void;
  onChecks: () => void;
  onPractice: () => void;
  onPhoto?: (() => void) | undefined;
  onClearMarks?: (() => void) | undefined;
  onProject?: (() => void) | undefined;
  onWall?: (() => void) | undefined;
  onView: (id: string) => void;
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
  const short = shortStatus(props.status);
  return (
    <header class="cs-top">
      <a class="cs-round cs-back" href="/#workshop" aria-label="Back to the hub" onClick={goBack}>
        <BackIcon />
      </a>
      <button type="button" class="cs-name" aria-label={`${props.name}: ${short}. Saved circuits`} onClick={props.onName}>
        <span class="cs-name-icon">
          <BoardsIcon />
          <span class={`cs-dot cs-dot-${props.status.kind}`}></span>
        </span>
        <span class="cs-name-words">
          <span class="cs-name-text">
            <span class="cs-name-only">{props.name}</span>
            <DownIcon />
          </span>
          <span class={`cs-status cs-status-${props.status.kind}`}>{short}</span>
        </span>
      </button>
      {props.views.length > 1 ? (
        <div class="cs-units cs-views" role="group" aria-label="View">
          {props.views.map((view) => (
            <button type="button" class="cs-unit" aria-pressed={view.id === props.view ? "true" : "false"} onClick={() => props.onView(view.id)}>
              {view.name}
            </button>
          ))}
        </div>
      ) : null}
      <button type="button" class="cs-round" aria-label="Undo" disabled={!props.canUndo} onClick={props.onUndo}>
        <UndoIcon />
      </button>
      <button type="button" class="cs-round" aria-label="Redo" disabled={!props.canRedo} onClick={props.onRedo}>
        <RedoIcon />
      </button>
      <div class="cs-more">
        <button type="button" ref={more} class="cs-round" aria-label="More" aria-haspopup="menu" aria-expanded={props.menuOpen ? "true" : "false"} onClick={() => props.onMenu(!props.menuOpen)}>
          <MoreIcon />
        </button>
        {props.menuOpen ? (
          <div ref={menu} class="cs-menu" role="menu" aria-label="More" onKeyDown={menuKey}>
            <button type="button" class="cs-menu-item" role="menuitemcheckbox" aria-checked={props.showJoined ? "true" : "false"} onClick={props.onJoined}>
              <JoinedIcon />
              <span>Show how it's joined</span>
              <span class="cs-switch" aria-hidden="true"></span>
            </button>
            <button type="button" class="cs-menu-item" role="menuitem" onClick={props.onNeeds}>
              <ListIcon />
              <span>What you'd need</span>
            </button>
            {props.onBuild !== undefined ? (
              <button type="button" class="cs-menu-item" role="menuitem" onClick={props.onBuild}>
                <BuildIcon />
                <span>Build it for real</span>
              </button>
            ) : null}
            <button type="button" class="cs-menu-item" role="menuitem" onClick={props.onLessons}>
              <LessonIcon />
              <span>Lessons</span>
            </button>
            <button type="button" class="cs-menu-item" role="menuitem" onClick={props.onChecks}>
              <TickIcon />
              <span>Kit checks</span>
            </button>
            <button type="button" class="cs-menu-item" role="menuitem" onClick={props.onPractice}>
              <BoardsIcon />
              <span>Practice board</span>
            </button>
            {props.onPhoto !== undefined ? (
              <button type="button" class="cs-menu-item" role="menuitem" onClick={props.onPhoto}>
                <CameraIcon />
                <span>Is my wiring right?</span>
              </button>
            ) : null}
            {props.onClearMarks !== undefined ? (
              <button type="button" class="cs-menu-item" role="menuitem" onClick={props.onClearMarks}>
                <CloseIcon />
                <span>Clear marks</span>
              </button>
            ) : null}
            {props.onProject !== undefined ? (
              <button type="button" class="cs-menu-item" role="menuitem" onClick={props.onProject}>
                <ProjectIcon />
                <span>Add to a project</span>
              </button>
            ) : null}
            {props.onWall !== undefined ? (
              <button type="button" class="cs-menu-item" role="menuitem" onClick={props.onWall}>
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
