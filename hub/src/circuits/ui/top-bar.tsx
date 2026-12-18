import { useEffect, useRef } from "preact/hooks";
import { stepsToApp, useBack } from "./back.js";
import { BackIcon, BoardsIcon, CameraIcon, CloseIcon, DownIcon, JoinedIcon, LessonIcon, ListIcon, MoreIcon, RedoIcon, UndoIcon } from "./icons.js";

export type SaveStatus = { kind: "saved" | "saving" | "waiting" | "new" | "failing" | "login"; words: string };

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
  onLessons: () => void;
  onPhoto?: (() => void) | undefined;
  onClearMarks?: (() => void) | undefined;
  onView: (id: string) => void;
};

export function menuMove(count: number, at: number, key: string): number | null {
  if (count === 0) return null;
  if (key === "ArrowDown") return at < 0 ? 0 : (at + 1) % count;
  if (key === "ArrowUp") return at < 0 ? count - 1 : (at - 1 + count) % count;
  if (key === "Home") return 0;
  if (key === "End") return count - 1;
  return null;
}

function goBack(event: MouseEvent): void {
  const steps = stepsToApp(history.state);
  if (steps === null || event.ctrlKey || event.metaKey || event.shiftKey) return;
  event.preventDefault();
  history.go(steps);
}

export function TopBar(props: TopBarProps) {
  const more = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const wasOpen = useRef(false);
  useBack(props.menuOpen, () => props.onMenu(false));
  useEffect(() => {
    if (props.menuOpen) menu.current?.querySelector<HTMLElement>("[role^=menuitem]")?.focus();
    else if (wasOpen.current && (document.activeElement === null || document.activeElement === document.body)) more.current?.focus();
    wasOpen.current = props.menuOpen;
  }, [props.menuOpen]);
  const menuKey = (event: KeyboardEvent) => {
    const items = [...(menu.current?.querySelectorAll<HTMLElement>("[role^=menuitem]") ?? [])];
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      props.onMenu(false);
      more.current?.focus();
      return;
    }
    if (event.key === "Tab") {
      props.onMenu(false);
      return;
    }
    const next = menuMove(items.length, items.indexOf(document.activeElement as HTMLElement), event.key);
    if (next === null) return;
    event.preventDefault();
    items[next]?.focus();
  };
  const short = props.status.kind === "failing" ? "Not saved" : props.status.kind === "login" ? "Not logged in" : props.status.words;
  return (
    <header class="cs-top">
      <a class="cs-round cs-back" href="/#more" aria-label="Back to the hub" onClick={goBack}>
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
            <button type="button" class="cs-menu-item" role="menuitem" onClick={props.onLessons}>
              <LessonIcon />
              <span>Lessons</span>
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
          </div>
        ) : null}
      </div>
    </header>
  );
}
