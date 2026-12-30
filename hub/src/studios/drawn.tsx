import { useCallback } from "preact/hooks";
import { drawPictures, pictureIn } from "../../app-picture.js";
import { pictures, shortNames } from "../../place-map.js";
import { inside } from "../../sections.js";
import type { StripStudio } from "../studio/strip.js";

export function StudioPicture({ id }: { id: string }) {
  const put = useCallback(
    (box: HTMLSpanElement | null) => {
      if (box === null) return;
      box.appendChild(pictureIn(pictures[id] ?? "folder"));
      drawPictures(box);
    },
    [id],
  );
  return <span key={id} class="stu-drawing" ref={put} />;
}

export const studios: readonly StripStudio[] = inside("studios").flatMap((page) => (page.file === undefined ? [] : [{ id: page.id, name: shortNames[page.id] ?? page.name, file: page.file, picture: <StudioPicture id={page.id} /> }]));
