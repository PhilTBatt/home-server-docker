import { guestTitle, type Library } from "./library.js";
import type { LibraryShelves, LibraryTitle } from "./types.js";

export type LibraryWallPage = { kind: "library"; look: "shelves"; shelves: LibraryShelves } | { kind: "library"; look: "title"; title: LibraryTitle; counts: LibraryShelves["counts"] };

export async function libraryWallPage(library: Library, guest: boolean): Promise<LibraryWallPage> {
  const shelves = await library.shelves(guest);
  const shown = library.shown();
  if (shown !== null) {
    const title = await library.title(shown, guest).catch(() => null);
    if (title !== null) return { kind: "library", look: "title", title: guest ? guestTitle(title) : title, counts: shelves.counts };
  }
  return { kind: "library", look: "shelves", shelves };
}
