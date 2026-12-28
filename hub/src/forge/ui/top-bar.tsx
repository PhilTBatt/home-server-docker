import { fresh, shortStatus, type SaveStatus } from "../../studio/autosave.js";
import { stepsToApp, useBack } from "../../studio/back.js";
import { menuMove, useMenu } from "../../studio/menu.js";
import { BackIcon, ChecksIcon, CubeIcon, DownIcon, ListIcon, MoreIcon, RedoIcon, RulerIcon, UndoIcon } from "./icons.js";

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
  onSizes: () => void;
  onParts: () => void;
  extras?: readonly { id: string; name: string }[];
  onExtra?: (id: string) => void;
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
    <header class="fg-top">
      <a class="fg-round fg-back" href="/#workshop" aria-label="Back to the hub" onClick={goBack}>
        <BackIcon />
      </a>
      <button type="button" class={`fg-name${props.name.length > longName ? " fg-name-long" : ""}${props.name.length > wideName ? " fg-name-wide" : ""}`} aria-label={`${props.name}: ${short}. Saved designs`} onClick={props.onName}>
        <span class="fg-name-icon">
          <CubeIcon />
          <span class={`fg-dot fg-dot-${props.status.kind}`}></span>
        </span>
        <span class="fg-name-words">
          <span class="fg-name-text">
            <span class="fg-name-only">{props.name}</span>
            <DownIcon />
          </span>
          <span class={`fg-status fg-status-${props.status.kind}`}>{short}</span>
        </span>
      </button>
      <button type="button" class={`fg-chip-checks fg-tone-${props.chip.tone}`} aria-label={`Checks: ${props.chip.words}`} onClick={props.onChecks}>
        <ChecksIcon />
        <span class="fg-chip-words fg-chip-short" aria-hidden="true">
          {props.chip.short}
        </span>
        <span class="fg-chip-words fg-chip-long" aria-hidden="true">
          {props.chip.words}
        </span>
      </button>
      <button type="button" class="fg-round" aria-label="Undo" disabled={!props.canUndo} onClick={props.onUndo}>
        <UndoIcon />
      </button>
      <button type="button" class="fg-round" aria-label="Redo" disabled={!props.canRedo} onClick={props.onRedo}>
        <RedoIcon />
      </button>
      <div class="fg-more">
        <button type="button" ref={more} class="fg-round" aria-label="More" aria-haspopup="menu" aria-expanded={props.menuOpen ? "true" : "false"} onClick={() => props.onMenu(!props.menuOpen)}>
          <MoreIcon />
        </button>
        {props.menuOpen ? (
          <div ref={menu} class="fg-menu" role="menu" aria-label="More" onKeyDown={menuKey}>
            <button type="button" class="fg-menu-item" role="menuitem" onClick={props.onName}>
              <ListIcon />
              <span>Saved designs</span>
            </button>
            <button type="button" class="fg-menu-item" role="menuitem" onClick={props.onSizes}>
              <RulerIcon />
              <span>Sizes</span>
            </button>
            <button type="button" class="fg-menu-item" role="menuitem" onClick={props.onParts}>
              <CubeIcon />
              <span>Parts</span>
            </button>
            <button type="button" class="fg-menu-item" role="menuitem" onClick={props.onChecks}>
              <ChecksIcon />
              <span>Every check</span>
            </button>
            <button type="button" class="fg-menu-item" role="menuitem" onClick={props.onNew}>
              <CubeIcon />
              <span>New design</span>
            </button>
            {(props.extras ?? []).map((extra) => (
              <button type="button" class="fg-menu-item" role="menuitem" onClick={() => props.onExtra?.(extra.id)}>
                <ListIcon />
                <span>{extra.name}</span>
              </button>
            ))}
          </div>
        ) : null}
      </div>
    </header>
  );
}
