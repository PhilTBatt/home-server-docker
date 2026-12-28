import { goBack, useBack } from "../../studio/back.js";
import { useMenu } from "../../studio/menu.js";
import { BackIcon, MoreIcon } from "./icons.js";

export type Item = { id: string; name: string };
export type TopBarProps = { title: string; under: string; tone: "plain" | "good" | "bad"; items: readonly Item[]; open: boolean; onOpen: (open: boolean) => void; onItem: (id: string) => void; onHome: (() => void) | null };

export function TopBar({ title, under, tone, items, open, onOpen, onItem, onHome }: TopBarProps) {
  useBack(open, () => onOpen(false));
  const { more, menu, menuKey } = useMenu(open, onOpen);
  return (
    <header class="gt-top">
      {onHome === null ? (
        <a class="gt-round gt-back" href="/#workshop" aria-label="Back to the hub" onClick={goBack}>
          <BackIcon />
        </a>
      ) : (
        <button type="button" class="gt-round gt-back" aria-label="Back to all your gadgets" onClick={onHome}>
          <BackIcon />
        </button>
      )}
      <div class="gt-name">
        <h1 class="gt-title">{title}</h1>
        {under === "" ? null : <p class={`gt-under gt-under-${tone}`}>{under}</p>}
      </div>
      {items.length === 0 ? null : (
        <div class="gt-more">
          <button ref={more} type="button" class="gt-round" aria-label="More" aria-haspopup="menu" aria-expanded={open} onClick={() => onOpen(!open)}>
            <MoreIcon />
          </button>
          {open ? (
            <>
              <button type="button" class="gt-menu-back" aria-hidden="true" tabIndex={-1} onClick={() => onOpen(false)}></button>
              <div ref={menu} class="gt-menu" role="menu" aria-label="More" onKeyDown={menuKey}>
                {items.map((item) => (
                  <button key={item.id} type="button" class="gt-menu-item" role="menuitem" tabIndex={-1} onClick={() => onItem(item.id)}>
                    {item.name}
                  </button>
                ))}
              </div>
            </>
          ) : null}
        </div>
      )}
    </header>
  );
}
